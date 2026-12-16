// Zero MD — XVideos search + native quality and media-format selector.
// API response parser follows the user's supplied SASA DEV JSON contract.
// Requires SASA_DEV_API_KEY in the runtime environment.
import { getPluginSessionKey } from '../lib/plugin-session.js';

const API_BASE = 'https://sasa-dev-api.xyz';
const API_KEY = process.env.SASA_DEV_API_KEY || '';
const TTL = 15 * 60 * 1000;
const MAX_MEDIA_BYTES = 180 * 1024 * 1024;
const sessions = new Map();
let sequence = 0;

const clean = (v, max = 180) => String(v ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

const keyOf = c => getPluginSessionKey(c);

const safeHttps = value => {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : '';
  } catch { return ''; }
};

function save(map, key, value) {
  // Keep the current menu's id on stage transitions — minting a new id on
  // every save was the second-tap bug (menu rows carry the old id).
  // A new id is generated only when no id is passed (new search).
  const id = Number.isInteger(value?.id) ? value.id : ++sequence;
  map.set(key, { ...value, id, at: Date.now() });
  if (map.size > 400) {
    for (const [k, v] of map) if (Date.now() - v.at > TTL) map.delete(k);
    while (map.size > 400) map.delete(map.keys().next().value);
  }
}

function get(map, key) {
  const v = map.get(key);
  if (!v || Date.now() - v.at > TTL) { map.delete(key); return null; }
  v.at = Date.now();
  return v;
}

const say = (c, text) => c.reply(text);

async function react(c, emoji) {
  try { await c.sock.sendMessage(c.jid, { react: { text: emoji, key: c.m.key } }); } catch {}
}

async function api(endpoint, params) {
  if (!API_KEY) throw new Error('The SASA_DEV_API_KEY runtime secret is not configured.');
  const url = new URL(endpoint, API_BASE);
  url.searchParams.set('apikey', API_KEY);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'GOD-VOIP-MD/1.0' },
    signal: AbortSignal.timeout(45000),
    redirect: 'follow'
  });
  const raw = await response.text();
  let body;
  try { body = JSON.parse(raw); }
  catch { throw new Error('The API did not return a JSON response (HTTP ' + response.status + ').'); }
  if (!response.ok || body?.status === false || body?.success === false || body?.error) {
    throw new Error(clean(body?.message || body?.error || 'API HTTP ' + response.status, 220));
  }
  if (body?.status !== true && body?.success !== true) {
    throw new Error('The API response status is not true.');
  }
  return body;
}

function nativeRows(session, rows, title, buttonText = 'Choose Option') {
  return [{
    text: buttonText,
    sections: [{
      title,
      rows: rows.slice(0, 10).map((row, i) => ({
        // Row ids are self-describing (result:/fmt:) so a tap on an older
        // menu resolves its own item even after the session moved on.
        id: 'xv:' + session.id + ':' + (row.id || (i + 1)),
        title: clean(row.title, 24),
        description: clean(row.description || '', 72)
      }))
    }]
  }];
}

async function sendNative(c, text, session, rows, title, buttonText) {
  const payload = {
    text,
    footer: '✦ Zero MD',
    nativeFlow: nativeRows(session, rows, title, buttonText)
  };
  const sent = await c.sock.sendMessage(c.jid, payload, { quoted: c.m });
  const current = get(sessions, keyOf(c));
  if (current?.id === session.id && sent?.key?.id) {
    sessions.set(keyOf(c), { ...current, promptId: sent.key.id, at: Date.now() });
  }
  return sent;
}

function getContextInfo(message) {
  let current = message || {};
  for (let i = 0; i < 8 && current; i++) {
    const context = current.extendedTextMessage?.contextInfo ||
      current.imageMessage?.contextInfo || current.videoMessage?.contextInfo ||
      current.documentMessage?.contextInfo || current.buttonsResponseMessage?.contextInfo ||
      current.templateButtonReplyMessage?.contextInfo || current.listResponseMessage?.contextInfo ||
      current.interactiveResponseMessage?.contextInfo || {};
    if (context.stanzaId) return context;
    current = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message || current.documentWithCaptionMessage?.message ||
      current.editedMessage?.message;
  }
  return {};
}

/** Derive a readable title from an XVideos URL slug when API title is empty. */
function titleFromUrl(url) {
  try {
    const path = new URL(url).pathname;
    // /video.xxxxx/slug_here or /video12345/slug
    const parts = path.split('/').filter(Boolean);
    const slug = parts[parts.length - 1] || parts[parts.length - 2] || '';
    return slug
      .replace(/[_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120) || 'XVideos video';
  } catch {
    return 'XVideos video';
  }
}

/** Pull quality label from CDN path (video_360p.mp4 → 360p). */
function qualityLabel(url, index) {
  try {
    const path = new URL(url).pathname.toLowerCase();
    const m = path.match(/video[_-]?(\d+p)/i) || path.match(/(\d+p)\.mp4/i);
    if (m) return m[1].toUpperCase();
  } catch {}
  return 'MP4 Q' + (index + 1);
}

function parseSearch(body) {
  const list = Array.isArray(body?.result) ? body.result : [];
  return list.slice(0, 10).map((item, i) => {
    const url = safeHttps(item?.url);
    const apiTitle = clean(item?.title, 150);
    const title = apiTitle || (url ? titleFromUrl(url) : 'XVideos result ' + (i + 1));
    return {
      title,
      url,
      thumb: safeHttps(item?.thumb),
      meta: 'Select this result'
    };
  });
}

function parseDownloads(body) {
  const result = body?.result;
  if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
  const mp4 = Array.isArray(result.mp4) ? result.mp4 : [];
  const options = [];
  mp4.forEach((link, i) => {
    const url = safeHttps(link);
    if (!url) return;
    options.push({
      quality: qualityLabel(url, i).toLowerCase(),
      url,
      source: 'direct',
      label: qualityLabel(url, i)
    });
  });
  // Prefer higher numbers first if detectable
  options.sort((a, b) => {
    const na = parseInt(a.label, 10) || 0;
    const nb = parseInt(b.label, 10) || 0;
    return nb - na;
  });
  return options.slice(0, 6);
}

function safeXvPage(value) {
  const url = safeHttps(value);
  if (!url) return '';
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'xvideos.com' || host === 'www.xvideos.com' || host.endsWith('.xvideos.com')
      ? url
      : '';
  } catch { return ''; }
}

async function downloadMedia(url) {
  const safe = safeHttps(url);
  if (!safe) throw new Error('The download URL is not a valid HTTPS link.');
  const response = await fetch(safe, {
    headers: {
      accept: 'video/mp4, application/octet-stream, */*',
      'user-agent': 'GOD-VOIP-MD/1.0',
      referer: 'https://www.xvideos.com/'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error('Media server HTTP ' + response.status);
  const finalUrl = new URL(response.url || safe);
  if (finalUrl.protocol !== 'https:') throw new Error('Unsafe media redirect rejected.');
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/json')) {
    throw new Error('The URL returned a webpage/API response instead of a video file.');
  }
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_MEDIA_BYTES) {
    throw new Error('The file exceeds the 180 MB limit. Pick a lower quality.');
  }
  if (!response.body) throw new Error('The media response body is empty.');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const part = Buffer.from(chunk);
    total += part.length;
    if (total > MAX_MEDIA_BYTES) throw new Error('The file exceeds the 180 MB limit. Pick a lower quality.');
    chunks.push(part);
  }
  if (!total) throw new Error('The downloaded media file is empty.');
  const buffer = Buffer.concat(chunks, total);
  const isMp4 = buffer.length >= 8 && buffer.toString('ascii', 4, 8) === 'ftyp';
  if (!isMp4 && !type.includes('video/')) {
    throw new Error('The server did not return valid video media.');
  }
  return { buffer, size: total };
}

async function deliver(c, session, option, format) {
  await say(c, '⏳ *' + clean(session.title, 140) + '*\n🎞️ ' + option.label + '\nPreparing media…');
  const file = await downloadMedia(option.url);
  const safeName = clean(session.title, 90).replace(/[\\/:*?"<>|]/g, '_') || 'xvideos-video';
  const caption = '🎬 *' + clean(session.title, 140) + '*\n🎥 *Quality:* ' + option.label +
    '\n💾 *Size:* ' + (file.size / 1048576).toFixed(1) + ' MB\n✦ Zero MD';
  if (format === 'video') {
    await c.sock.sendMessage(c.jid, {
      video: file.buffer,
      mimetype: 'video/mp4',
      fileName: safeName + '.mp4',
      caption
    }, { quoted: c.m });
  } else {
    await c.sock.sendMessage(c.jid, {
      document: file.buffer,
      mimetype: 'video/mp4',
      fileName: safeName + '.mp4',
      caption
    }, { quoted: c.m });
  }
  await react(c, '✅');
}

export default {
  name: 'xv',
  aliases: ['xvideos', 'xvsearch', 'xvid'],
  desc: 'XVideos search with native quality and media-format selection',
  category: 'download',
  ownerOnly: false,
  hidden: false,

  async run(c) {
    const key = keyOf(c);
    const query = clean(c.text, 120);
    if (!query) {
      return say(c, '🔎 *XVIDEOS SEARCH*\n\nUsage: ' + c.prefix + 'xv <query>\n\n> Zero MD');
    }

    try {
      await say(c, '🔎 *XVideos Search*\nSearching: ' + query);
      const body = await api('/api/media/xv/search', { q: query });
      const results = parseSearch(body);
      if (!results.length) return say(c, '😕 No search results found.');
      save(sessions, key, { mode: 'results', results, query });
      const session = get(sessions, key);
      const rows = results.map((item, i) => ({
        id: 'result:' + (i + 1),
        title: (i + 1) + '. ' + item.title,
        description: item.meta || 'Select this result'
      }));
      const text = '╭━━〔 XVIDEOS SEARCH 〕━━╮\n\n🔎 *Query:* ' + query +
        '\n📦 *Results:* ' + results.length + '\n\nSelect a video from the native menu.\n⏳ Expires in 15 minutes\n\n> ✦ Zero MD';
      await sendNative(c, text, session, rows, 'SEARCH RESULTS', 'Select Video');
    } catch (error) {
      console.error('[XV] Search:', error?.message || error);
      await say(c, '❌ *XVideos Search Failed*\n' + clean(error?.message || 'Unknown error', 220));
    }
  },

  async onMessage(c) {
    const key = keyOf(c);
    const session = get(sessions, key);
    if (!session) return false;
    const value = String(c.text || '').trim();
    const context = getContextInfo(c.m?.message);

    // Button taps carry their own routing id (xv:<id>:result:/fmt:) — do
    // not reject a tap on an older menu. Only plain-text replies are pinned
    // to the latest prompt.
    if (!/^xv:\d+:/.test(value) && context.stanzaId && session.promptId && context.stanzaId !== session.promptId) {
      return false;
    }

    if (session.mode === 'await_url') {
      const page = safeXvPage(value);
      if (!page) {
        if (/^https?:\/\//i.test(value)) {
          await say(c, '❌ Give an XVideos page URL only.');
          return true;
        }
        return false;
      }
      session.sourceUrl = page;
      session.mode = 'resolving';
      session.at = Date.now();
      try {
        const body = await api('/api/media/xv/download', { url: page });
        const options = parseDownloads(body);
        if (!options.length) {
          return say(c, '❌ The API did not return any mp4 links.');
        }
        const title = clean(body?.result?.title, 150) || session.title || titleFromUrl(page);
        save(sessions, key, {
          id: session.id,
          mode: 'formats',
          title,
          options,
          results: session.results
        });
        const current = get(sessions, key);
        const rows = [];
        for (const option of options) {
          rows.push({
            id: 'fmt:' + (rows.length + 1),
            title: option.label + ' • Video',
            description: 'Send as playable WhatsApp video'
          });
          rows.push({
            id: 'fmt:' + (rows.length + 1),
            title: option.label + ' • Document',
            description: 'Send as MP4 file attachment'
          });
        }
        return sendNative(
          c,
          '╭━━〔 🎬 XVIDEOS DOWNLOAD 〕━━╮\n\n*' + clean(title, 140) +
            '*\n\nChoose the quality and delivery format.',
          current,
          rows,
          'QUALITY & FORMAT',
          'Choose Format'
        );
      } catch (error) {
        console.error('[XV] Resolve:', error?.message || error);
        await say(c, '❌ Download resolve failed: ' + clean(error?.message || 'Unknown error', 220));
        return true;
      }
    }

    const match = value.match(/^xv:(\d+):(?:(result|fmt):)?(\d{1,2})$/);
    if (!match && !/^\d{1,2}$/.test(value)) return false;
    if (match && Number(match[1]) !== session.id) return false;

    const kind = match?.[2];
    const index = Number(match ? match[3] : value) - 1;
    if (session.busy) return true;
    sessions.set(key, { ...session, busy: true, at: Date.now() });

    try {
      const mode = kind === 'result' ? 'results' : kind === 'fmt' ? 'formats' : session.mode;

      if (mode === 'results') {
        const item = session.results[index];
        if (!item) {
          await say(c, '❌ Invalid result selection.');
          return true;
        }
        if (!item.url) {
          save(sessions, key, {
            id: session.id,
            mode: 'await_url',
            title: item.title,
            query: session.query,
            results: session.results
          });
          await say(c,
            '⚠️ The search API did not return a URL for this result.\n\n*' +
            clean(item.title, 140) +
            '*\n\nReply with the public XVideos page URL of this video.'
          );
          return true;
        }
        const page = safeXvPage(item.url);
        if (!page) {
          await say(c, '❌ The search result has no valid XVideos page URL.');
          return true;
        }
        const body = await api('/api/media/xv/download', { url: page });
        const options = parseDownloads(body);
        if (!options.length) {
          await say(c, '❌ The API did not return download options.');
          return true;
        }
        const title = clean(body?.result?.title, 150) || item.title;
        save(sessions, key, {
          id: session.id,
          mode: 'formats',
          title,
          options,
          results: session.results
        });
        const current = get(sessions, key);
        const rows = [];
        for (const option of options) {
          rows.push({
            id: 'fmt:' + (rows.length + 1),
            title: option.label + ' • Video',
            description: 'Send as playable WhatsApp video'
          });
          rows.push({
            id: 'fmt:' + (rows.length + 1),
            title: option.label + ' • Document',
            description: 'Send as MP4 file attachment'
          });
        }
        await sendNative(
          c,
          '╭━━〔 🎬 XVIDEOS DOWNLOAD 〕━━╮\n\n*' + clean(title, 140) +
            '*\n\nChoose the quality and delivery format.',
          current,
          rows,
          'QUALITY & FORMAT',
          'Choose Format'
        );
        return true;
      }

      if (mode === 'formats') {
        const optionIndex = Math.floor(index / 2);
        const option = session.options?.[optionIndex];
        if (!option) {
          await say(c, '❌ Invalid quality selection.');
          return true;
        }
        const format = index % 2 === 0 ? 'video' : 'document';
        await deliver(c, session, option, format);
        return true;
      }

      return false;
    } catch (error) {
      console.error('[XV] Selection:', error?.stack || error);
      await say(c, '❌ *XVideos Error*\n' + clean(error?.message || 'Unknown error', 220));
      return true;
    } finally {
      const current = get(sessions, key);
      if (current?.busy) sessions.set(key, { ...current, busy: false, at: Date.now() });
    }
  }
};