// Zero MD — PupilVideo Sinhala dubbed movies: search carousel, details
// card with quality buttons, URL-based MP4 document delivery.
//
// `.pupil <movie name>` searches the PupilVideo catalogue (ShaggyTech
// pupilvideo API), shows every result in a carousel, then a details
// card with the download options as quality buttons. Tapping an option
// delivers the movie exactly the way `.cz` delivers one: the file is
// NEVER downloaded into the bot — the Drive Worker download URL is
// passed straight to Baileys as `document: { url }` with
// `mimetype: 'video/mp4'`, the movie poster as `jpegThumbnail`, and a
// caption, so WhatsApp renders it as a playable video with the poster
// as its thumbnail. The size limit is WhatsApp's own 2 GB document
// limit, not the bot's 120 MB in-memory limit, so a 700 MB movie is
// fine. The dl API is called at delivery time so the signed token in
// the download URL is fresh.
//
// APIs (base https://free.shaggytech.online/api/proxy/v1/pupilvideo,
// key from SHAGGY_API_KEY / SHAGGYTECH_API_KEY, same secret as .tdl):
//   GET /search?query=<q>&api_key=<key>
//     → { status, total, results: [{ title, url, thumbnail, categories,
//         published, updated, summary, has_downloads }] }
//   GET /info?url=<encoded blogspot URL>&api_key=<key>
//     → { status, result: { title, url, thumbnail, description,
//         published, year, duration, imdb, categories,
//         downloads: [{ label, host, type, quality, size, url }] } }
//   GET /dl?url=<encoded blogspot URL>&api_key=<key>
//     → { status, title, url, thumbnail, filename, size,
//         download_url, stream_url,
//         downloads: [{ label, host, type, quality, size, url,
//                       filename, stream_url, download_url }] }
//
// Multi-selection safety (same pattern as .cz): every menu is stored
// as a snapshot under its flowId (`menuFlows`), and a tap resolves
// against the flowId embedded in its button id — never against the
// rotated current session. A busy flag on the flow makes a second tap
// on the same button a no-op instead of a double delivery. A tap on
// an unknown/expired flowId gets a short "search again" reply, not a
// crash. Quality buttons carry a `q` in their id (`pupil:<flowId>:q<n>`)
// so a tap on an old search carousel can never be mistaken for a
// quality pick on the details card (and vice versa).

import { getPluginSessionKey } from '../lib/plugin-session.js';
import { sendCineSubzVideo, parseCineSubzSize } from '../lib/cinesubz-delivery.js';
import { sendCarousel, carouselCard } from '../lib/carousel.js';

const BASE = 'https://free.shaggytech.online/api/proxy/v1/pupilvideo';
const KEY = process.env.SHAGGY_API_KEY || process.env.SHAGGYTECH_API_KEY || '';
const MAX_WHATSAPP_FILE_BYTES = 2 * 1024 * 1024 * 1024;
const sessions = new Map();
// Keep recent menu snapshots independently from the currently displayed flow.
const menuFlows = new Map();
let flowSequence = 0;
const TTL = 30 * 60 * 1000;

const clean = (v, n = 180) => String(v ?? '')
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
  .replace(/&#8217;|&#039;/g, "'")
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, n);
const bold = v => '*' + clean(v, 450) + '*';
// Credit line used under the short download messages.
const POWERED_BY = 'ᴩᴏᴡᴇʀᴅ ʙy ꜱᴀᴠᴇᴍᴅʀᴀ ᴅᴀᴍᴩʀɪyᴀ';

function isPrivateOrReservedHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '[::1]') return true;
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false; // non-IP hostnames are checked by protocol + allowlist elsewhere
  if (m.slice(1).some(n => Number(n) > 255)) return true;
  const [a, b] = m.slice(1).map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
const validPupilUrl = value => {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' && (u.hostname === 'pupilvideo.blogspot.com' || u.hostname.endsWith('.pupilvideo.blogspot.com'));
  } catch { return false; }
};
function validImage(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' && !isPrivateOrReservedHost(u.hostname) &&
      !/\.(?:mp4|mkv|mp3|zip|pdf)(?:$|[?#])/i.test(u.pathname + u.search);
  } catch { return false; }
}

const sessionKey = c => getPluginSessionKey(c);
export function getSession(c) {
  const key = sessionKey(c), session = sessions.get(key);
  if (!session || Date.now() - session.at > TTL) { sessions.delete(key); return null; }
  session.at = Date.now();
  return session;
}
export function setSession(c, value) {
  // Keep the current menu's flow ID while toggling busy/state flags.
  // A new ID is generated only when a genuinely new menu session is created.
  const flowId = Number.isInteger(value?.flowId) ? value.flowId : ++flowSequence;
  sessions.set(sessionKey(c), { ...value, flowId, at: Date.now() });
  if (sessions.size > 1000) {
    const oldest = [...sessions].sort((a, b) => a[1].at - b[1].at).slice(0, 200);
    for (const [key] of oldest) sessions.delete(key);
  }
}
export function rememberMenuFlow(c, session, promptId) {
  if (!session || !Number.isInteger(session.flowId) || !promptId) return;
  const key = sessionKey(c);
  let flows = menuFlows.get(key);
  if (!flows) menuFlows.set(key, flows = new Map());
  flows.set(session.flowId, { ...session, promptId, busy: false, at: Date.now() });
  for (const [id, flow] of flows) if (Date.now() - flow.at > TTL) flows.delete(id);
  while (flows.size > 30) flows.delete(flows.keys().next().value);
}
export function getMenuFlow(c, flowId) {
  const flows = menuFlows.get(sessionKey(c));
  const flow = flows?.get(Number(flowId));
  if (!flow || Date.now() - flow.at > TTL) {
    flows?.delete(Number(flowId));
    return null;
  }
  return flow;
}
export function updateMenuFlow(c, flowId, patch) {
  const flow = getMenuFlow(c, flowId);
  if (flow) menuFlows.get(sessionKey(c)).set(Number(flowId), { ...flow, ...patch, at: Date.now() });
}

async function react(c, emoji) {
  try { await c.sock.sendMessage(c.jid, { react: { text: emoji, key: c.m.key } }); } catch {}
}
const say = (c, text) => c.reply(text);

// --- API ---------------------------------------------------------------
async function api(endpoint, params = {}) {
  if (!KEY) throw new Error('The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
  const url = new URL(BASE + '/' + endpoint);
  for (const [key, value] of Object.entries(params)) if (value != null && value !== '') url.searchParams.set(key, String(value));
  url.searchParams.set('api_key', KEY);
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Zero-MD/1.0' },
    signal: AbortSignal.timeout(90000)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.status === false) {
    throw new Error(clean(body?.message || body?.error || 'API HTTP ' + response.status));
  }
  return body;
}

// --- response parsing (pure; mock-tested) -------------------------------
export function parseSearchResponse(body) {
  const list = Array.isArray(body?.results) ? body.results : [];
  return list
    .filter(r => r && typeof r === 'object' && typeof r.title === 'string' && r.title.trim() && typeof r.url === 'string' && validPupilUrl(r.url))
    .map(r => ({
      title: clean(r.title, 200),
      url: r.url,
      thumbnail: typeof r.thumbnail === 'string' ? r.thumbnail : '',
      categories: Array.isArray(r.categories) ? r.categories.filter(x => typeof x === 'string') : [],
      published: r.published || '',
      updated: r.updated || '',
      summary: clean(r.summary || '', 400),
      has_downloads: r.has_downloads !== false
    }));
}
export function parseInfoResponse(body) {
  const r = body?.result;
  if (!r || typeof r !== 'object' || typeof r.title !== 'string') return null;
  return {
    title: clean(r.title, 200),
    url: typeof r.url === 'string' ? r.url : '',
    thumbnail: typeof r.thumbnail === 'string' ? r.thumbnail : '',
    description: clean(r.description || '', 500),
    published: r.published || '',
    year: r.year != null ? clean(String(r.year), 20) : '',
    duration: r.duration != null ? clean(String(r.duration), 40) : '',
    imdb: r.imdb != null ? clean(String(r.imdb), 20) : '',
    categories: Array.isArray(r.categories) ? r.categories.filter(x => typeof x === 'string') : [],
    downloads: (Array.isArray(r.downloads) ? r.downloads : [])
      .filter(d => d && typeof d === 'object')
      .map(d => ({
        label: clean(d.label || '', 160),
        host: clean(d.host || '', 40),
        type: clean(d.type || '', 20),
        quality: d.quality != null ? clean(String(d.quality), 20) : '',
        size: clean(d.size || '', 20),
        url: typeof d.url === 'string' ? d.url : ''
      }))
  };
}
export function parseDlResponse(body) {
  if (!body || typeof body !== 'object') return null;
  const downloads = (Array.isArray(body.downloads) ? body.downloads : [])
    .filter(d => d && typeof d === 'object')
    .map(d => ({
      label: clean(d.label || '', 160),
      host: clean(d.host || '', 40),
      type: clean(d.type || '', 20),
      quality: d.quality != null ? clean(String(d.quality), 20) : '',
      size: clean(d.size || '', 20),
      url: typeof d.url === 'string' ? d.url : '',
      filename: clean(d.filename || '', 200),
      stream_url: typeof d.stream_url === 'string' ? d.stream_url : '',
      download_url: typeof d.download_url === 'string' ? d.download_url : ''
    }));
  return {
    title: clean(body.title || '', 200),
    url: typeof body.url === 'string' ? body.url : '',
    thumbnail: typeof body.thumbnail === 'string' ? body.thumbnail : '',
    filename: clean(body.filename || '', 200),
    size: clean(body.size || '', 20),
    download_url: typeof body.download_url === 'string' ? body.download_url : '',
    stream_url: typeof body.stream_url === 'string' ? body.stream_url : '',
    downloads
  };
}
// Find the dl entry for the option the user picked on the details card:
// same file URL first, then same label, then same host + type.
export function matchDlOption(dl, option) {
  if (!dl || !option) return null;
  const list = dl.downloads || [];
  return list.find(d => option.url && d.url && d.url === option.url)
    || list.find(d => option.label && d.label && d.label === option.label)
    || list.find(d => option.host && d.host && d.host === option.host && option.type && d.type && d.type === option.type)
    || null;
}
// A direct file URL Baileys can fetch as media. Telegram post links
// (t.me) are not files — they need the Telegram app, not an upload.
export function isDirectFileUrl(value) {
  try {
    const u = new URL(String(value || ''));
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 't.me' || host === 'telegram.me' || host.endsWith('.t.me')) return false;
    if (isPrivateOrReservedHost(host)) return false;
    return true;
  } catch { return false; }
}
// Button ids: `pupil:<flowId>:<n>` (search result) and
// `pupil:<flowId>:q<n>` (quality option on the details card).
export function parseButtonId(value) {
  const m = String(value || '').trim().match(/^pupil:(\d+):(?:q(\d{1,3})|(\d{1,3}))$/);
  if (!m) return null;
  return { flowId: Number(m[1]), kind: m[2] ? 'quality' : 'result', index: Number(m[2] || m[3]) };
}
export function optionTitle(opt) {
  const base = String(opt?.quality || opt?.host || 'Download');
  const size = String(opt?.size || '');
  return clean([base, size].filter(Boolean).join(' • '), 24) || 'Download';
}
export function optionDescription(opt) {
  return clean(opt?.label || [opt?.host, opt?.type, opt?.size].filter(Boolean).join(' • '), 72) || 'Download option';
}
export function detailCaption(info) {
  const lines = ['*🎬 PUPILVIDEO*', '', '*' + clean(info.title || 'Movie', 160) + '*'];
  if (info.year) lines.push('📅 *Year:* ' + clean(info.year, 20));
  if (info.categories?.length) lines.push('🎭 *Categories:* ' + clean(info.categories.join(', '), 160));
  if (info.duration) lines.push('⏱️ *Duration:* ' + clean(info.duration, 40));
  if (info.imdb) lines.push('⭐ *IMDb:* ' + clean(info.imdb, 20));
  const summary = clean(info.description || '', 600);
  if (summary) lines.push('', '📝 *About:*', summary.slice(0, 500));
  lines.push('', '⬇️ *Choose a download option below.*', '⏳ Expires in 30 minutes', '*✦ Zero MD*');
  return lines.join('\n');
}
export function formatSearch(query, results) {
  return ['*╭━━〔 🎬 PUPILVIDEO SEARCH 〕━━╮*', '', '🔎 *Search:* ' + bold(query), '📦 *Results:* ' + bold(results.length), '', 'Choose a title from the carousel below.', '⏳ Expires in 30 minutes', '*✦ Zero MD*'].join('\n');
}
export function buildSearchCards(results, flowId) {
  const cards = [];
  for (let i = 0; i < results.length; i++) {
    const thumb = results[i].thumbnail;
    if (!thumb || !validImage(thumb)) continue;
    cards.push(carouselCard({
      image: { url: thumb },
      caption: '🎬 ' + clean(results[i].title, 70) +
        (results[i].categories?.length ? '\n🎭 ' + clean(results[i].categories.slice(0, 3).join(', '), 60) : ''),
      buttonText: '▶ Select',
      buttonId: 'pupil:' + flowId + ':' + (i + 1)
    }));
  }
  return cards;
}

// --- poster fetch (search-list fallback only) ----------------------------
async function fetchImage(imageUrl) {
  try {
    const u = new URL(imageUrl);
    if (u.protocol !== 'https:') return null;
    const response = await fetch(u, {
      headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0 (compatible; Zero-MD/1.0)' },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('image/')) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > 8 * 1024 * 1024) return null;
    return { buffer, mime: contentType.split(';')[0] || 'image/jpeg' };
  } catch { return null; }
}

// --- search --------------------------------------------------------------
async function search(c, query) {
  if (!query) return say(c, '*Usage: .pupil Movie Name*');
  const body = await api('search', { query });
  const results = parseSearchResponse(body);
  if (!results.length) return say(c, '*😕 No results found. Try another title.*');
  setSession(c, { mode: 'search', items: results, query });
  const flowId = getSession(c).flowId;
  // Carousel attempt: one card per result with its poster. A card tap
  // sends id `pupil:<flowId>:<n>`. Fewer than 2 posters, or a failed
  // carousel send, falls back to the native list below — same results,
  // same ids, same next steps.
  const cards = buildSearchCards(results, flowId);
  if (cards.length >= 2) {
    const sent = await sendCarousel(c.sock, c.jid,
      { body: formatSearch(query, results), footer: '✦ Zero MD', cards }, c.m);
    if (sent) {
      const current = getSession(c);
      if (current) {
        current.promptId = sent?.key?.id || null;
        current.busy = false;
        rememberMenuFlow(c, current, sent.key.id);
      }
      return sent;
    }
  }
  return sendSearchList(c, query, results, flowId);
}

async function sendSearchList(c, query, results, flowId) {
  const sections = [];
  for (let start = 0; start < results.length; start += 10) {
    const chunk = results.slice(start, start + 10);
    sections.push({
      title: 'Results ' + (start + 1) + '–' + (start + chunk.length),
      rows: chunk.map((item, j) => ({
        id: 'pupil:' + flowId + ':' + (start + j + 1),
        title: clean((start + j + 1) + '. ' + item.title, 24),
        description: clean(item.categories.slice(0, 3).join(', ') || item.summary, 72)
      }))
    });
  }
  const text = formatSearch(query, results);
  const nativeFlow = [{ text: 'Select Title', sections }];
  const firstThumb = results.find(r => validImage(r.thumbnail))?.thumbnail || '';
  let sent = null;
  const poster = firstThumb ? await fetchImage(firstThumb) : null;
  if (poster) {
    try {
      sent = await c.sock.sendMessage(c.jid, {
        image: poster.buffer, mimetype: poster.mime, caption: text,
        footer: '✦ Zero MD', nativeFlow
      }, { quoted: c.m });
    } catch (error) {
      console.warn('[PUPIL MENU] Poster+list failed; sending list only:', clean(error.message, 140));
      sent = null;
    }
  }
  if (!sent) {
    sent = await c.sock.sendMessage(c.jid, { text, footer: '✦ Zero MD', nativeFlow }, { quoted: c.m });
  }
  const current = getSession(c);
  if (current && sent?.key?.id) {
    current.promptId = sent.key.id;
    current.busy = false;
    rememberMenuFlow(c, current, sent.key.id);
  }
  return sent;
}

// --- details card ----------------------------------------------------------
async function openMovie(c, item) {
  const body = await api('info', { url: item.url });
  const info = parseInfoResponse(body);
  if (!info) throw new Error('Could not read the movie details.');
  const previous = getSession(c) || {};
  setSession(c, { ...previous, mode: 'movie', title: info.title || item.title, url: item.url, thumbnail: info.thumbnail, info, downloads: info.downloads });
  if (!info.downloads.length) {
    await sendDetailsCard(c, info, []);
    return say(c, '*❌ No download options found for this movie.*');
  }
  return sendDetailsCard(c, info, info.downloads.slice(0, 10));
}

async function sendDetailsCard(c, info, options) {
  const flowId = getSession(c)?.flowId;
  const rows = options.map((opt, i) => ({ id: 'pupil:' + flowId + ':q' + (i + 1), title: optionTitle(opt), description: optionDescription(opt) }));
  const nativeFlow = rows.length ? [{ text: 'Select Download', sections: [{ title: 'Download Options', rows }] }] : [];
  const caption = detailCaption(info);
  const imageUrl = validImage(info.thumbnail) ? info.thumbnail : '';
  let sent = null;
  // Combined single message: poster as the interactive header, caption
  // as the body, quality list as nativeFlow (same shape .cz uses).
  if (imageUrl) {
    try {
      sent = await c.sock.sendMessage(c.jid, {
        image: { url: imageUrl }, caption, footer: '✦ Zero MD',
        ...(nativeFlow.length ? { nativeFlow } : {})
      }, { quoted: c.m });
    } catch (error) {
      console.warn('[PUPIL DETAILS] Poster card failed; sending text card:', clean(error.message, 140));
      sent = null;
    }
  }
  if (!sent) {
    sent = await c.sock.sendMessage(c.jid, {
      text: caption + (imageUrl ? '' : '\n\n🖼️ *Poster image is not available from the source.*'),
      footer: '✦ Zero MD', ...(nativeFlow.length ? { nativeFlow } : {})
    }, { quoted: c.m });
  }
  const current = getSession(c);
  if (current && sent?.key?.id) {
    current.promptId = sent.key.id;
    current.busy = false;
    rememberMenuFlow(c, current, sent.key.id);
  }
  return sent;
}

// --- delivery --------------------------------------------------------------
function cleanFileName(name, fallback = 'PupilVideo Movie.mp4') {
  const base = String(name || '').split('/').pop().replace(/[\u0000-\u001f\u007f]/g, '').trim() || fallback;
  return clean(base, 150).replace(/[\\/:*?"<>|]/g, '_');
}

async function deliverOption(c, session, option) {
  await react(c, '⬇️');
  // Short status message only: movie name in a quote, the upload line in
  // backticks, and the credit line below — no long PREPARING block.
  await say(c, '> 🎞️ *' + clean(session.title || 'Movie', 120) + '*\n> `🍿 Uploading to WhatsApp…`\n\n' + POWERED_BY);
  // Call dl at delivery time so the signed token in the download URL is fresh.
  const body = await api('dl', { url: session.url });
  const dl = parseDlResponse(body);
  if (!dl) throw new Error('Could not resolve the download.');
  const chosen = matchDlOption(dl, option);
  const downloadUrl = chosen?.download_url || dl.download_url || '';
  if (!downloadUrl) throw new Error('No direct download link for this option.');
  // Telegram options are posts, not files — Baileys cannot fetch a t.me
  // link as media. Tell the user where to get it instead of failing the
  // upload.
  if (!isDirectFileUrl(downloadUrl)) {
    return say(c, '*📺 Telegram option*\n\nThis option is a Telegram post, not a direct file. Open it in Telegram to download the movie:\n' + downloadUrl + '\n\n*✦ Zero MD*');
  }
  const sizeText = option.size || chosen?.size || dl.size || '';
  const sizeBytes = parseCineSubzSize(sizeText);
  if (sizeBytes > MAX_WHATSAPP_FILE_BYTES) {
    return say(c, '⚠️ File size too large. This video is over WhatsApp’s 2 GB upload limit.\n\nPlease select a smaller quality or a file under 2 GB.');
  }
  const fileName = cleanFileName(chosen?.filename || dl.filename || (session.title || 'PupilVideo Movie') + '.mp4');
  // Short caption in the same style as the status message: movie name in
  // a quote, option + size in backticks, credit line below.
  const caption = '> 🎞️ *' + clean(session.title || dl.title || 'Movie', 120) + '*\n' +
    '> `🍿 ' + clean(option.label || option.host || 'Download', 80) + (sizeText ? ' • ' + clean(sizeText, 20) : '') + '`\n\n' +
    POWERED_BY;
  // URL-based delivery, exactly like .cz: the file is never downloaded
  // into the bot — Baileys fetches the remote URL and uploads it, with
  // the movie poster as the video thumbnail.
  const result = await sendCineSubzVideo(c.sock, c.jid, c.m,
    { url: downloadUrl, size: sizeText },
    fileName, caption, session.thumbnail || dl.thumbnail || '');
  if (result?.sent) await react(c, '✅');
  return result;
}

// --- selection ---------------------------------------------------------------
async function choose(c, number, kind) {
  const session = getSession(c);
  if (!session) return false;
  if (session.mode === 'search') {
    if (kind !== 'result') {
      await say(c, '*❌ This menu is old. Run `.pupil <movie name>` again to search.*');
      return true;
    }
    const item = session.items[number - 1];
    if (!item) { await say(c, '*❌ Invalid result number.*'); return true; }
    await react(c, '🎬');
    await openMovie(c, item);
    return true;
  }
  if (session.mode === 'movie') {
    if (kind !== 'quality') {
      await say(c, '*❌ This menu is old — pick a download option on the details card, or run `.pupil <movie name>` again.*');
      return true;
    }
    const option = session.downloads[number - 1];
    if (!option) { await say(c, '*❌ Invalid option number.*'); return true; }
    await deliverOption(c, session, option);
    return true;
  }
  return false;
}

async function plainReply(c, text) {
  let value = String(text || '').trim();
  let message = c.m?.message || {};
  // Handle ephemeral / view-once wrappers before reading interactive replies.
  for (let i = 0; i < 8; i++) {
    const wrapped = message.ephemeralMessage?.message
      || message.viewOnceMessage?.message
      || message.viewOnceMessageV2?.message
      || message.documentWithCaptionMessage?.message
      || message.editedMessage?.message;
    if (!wrapped) break;
    message = wrapped;
  }
  const interactive = message?.interactiveResponseMessage?.nativeFlowResponseMessage;
  // Prefer the actual WhatsApp row/button ID over any parser-generated text.
  let nativeSelection = message?.listResponseMessage?.singleSelectReply?.selectedRowId
    || message?.buttonsResponseMessage?.selectedButtonId
    || message?.templateButtonReplyMessage?.selectedId
    || '';
  if (!nativeSelection && interactive?.paramsJson) {
    try {
      const params = JSON.parse(interactive.paramsJson);
      nativeSelection = params.id || params.selectedId || params.row_id || params.rowId || params.selected_row_id || params.selectedRowId || params.button_id || params.buttonId || params.selection_id || params.selectionId || '';
    } catch {}
  }
  if (nativeSelection) value = String(nativeSelection).trim();
  value = String(value || '').trim();
  // Not a PupilVideo button — let the next plugin (or the router) handle it.
  const parsed = parseButtonId(value);
  if (!parsed) return false;
  const { flowId, kind, index } = parsed;
  // Resolve against the flowId embedded in the button id, never against
  // the rotated current session. An unknown/expired flow gets a short
  // "search again" reply, not a crash and not a wrong-menu action.
  const flow = getMenuFlow(c, flowId);
  if (!flow) {
    await say(c, '*⏳ This menu expired. Run `.pupil <movie name>` again to search.*');
    return true;
  }
  // Second tap on the same button while the first is still working: no-op.
  if (flow.busy) return true;
  updateMenuFlow(c, flowId, { busy: true });
  setSession(c, { ...flow, busy: true });
  try {
    return await choose(c, index, kind);
  } catch (error) {
    console.error('[PUPIL REPLY]', error?.stack || error);
    await react(c, '⚠️');
    await say(c, '*❌ PupilVideo error:* ' + bold(error.message || 'Unknown error'));
    return true;
  } finally {
    updateMenuFlow(c, flowId, { busy: false });
    const current = getSession(c);
    if (current?.flowId === flowId && current.busy) setSession(c, { ...current, busy: false });
  }
}

export default {
  name: 'pupil',
  aliases: ['pupilvideo', 'pv'],
  category: 'download',
  ownerOnly: false,
  desc: 'PupilVideo Sinhala dubbed movies: search carousel, quality picker, video document delivery',
  async onMessage(context) { return plainReply(context, context.text); },
  async run(c) {
    const raw = String(c.text || '').trim();
    // Defensive: strip a leading command word if the router ever passes it.
    const query = raw.replace(/^(pupilvideo|pupil|pv)\s+/i, '').trim();
    try {
      await react(c, '🔎');
      if (!KEY) throw new Error('The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
      if (!query || query.toLowerCase() === 'help') {
        return say(c, '*🎬 PUPILVIDEO*\n\n*.pupil Movie Name* — Search Sinhala dubbed movies\n\n🎬 Pick a title from the carousel\n⬇️ Pick a download option from the details card\n📥 Movies are sent as video documents with the poster thumbnail\n\n*✦ Zero MD*');
      }
      return search(c, query);
    } catch (error) {
      console.error('[PUPIL]', error?.stack || error);
      await react(c, '⚠️');
      return say(c, '*❌ PupilVideo error:* ' + bold(error.message || 'Unknown error'));
    }
  }
};
