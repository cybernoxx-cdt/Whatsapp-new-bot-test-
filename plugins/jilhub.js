// Zero MD — Jilhub search + direct stream delivery (no quality menu).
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
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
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
        // Row ids are self-describing so a tap on an older menu still resolves.
        id: 'jil:' + session.id + ':' + (row.id || (i + 1)),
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

function parseSearch(body) {
  // Nested: body.result.results[]
  const block = body?.result && typeof body.result === 'object' ? body.result : {};
  const list = Array.isArray(block.results) ? block.results : [];
  return list.slice(0, 24).map((item, i) => ({
    title: clean(item?.title, 150) || 'Jilhub result ' + (i + 1),
    url: safeHttps(item?.url),
    thumb: safeHttps(item?.thumb),
    duration: clean(item?.duration, 20),
    meta: clean(item?.duration ? item.duration + ' · select' : 'Select this result', 72)
  }));
}

function parseDownload(body) {
  const result = body?.result;
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const download = safeHttps(result.download);
  if (!download) return null;
  return {
    title: clean(result.title, 150) || 'Jilhub video',
    image: safeHttps(result.image),
    duration: clean(result.duration, 20),
    quality: clean(result.quality, 20) || 'best',
    url: download,
    note: clean(result.note, 200)
  };
}

function safeJilPage(value) {
  const url = safeHttps(value);
  if (!url) return '';
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'jilhub.org' || host.endsWith('.jilhub.org') ? url : '';
  } catch { return ''; }
}

async function downloadMedia(url) {
  const safe = safeHttps(url);
  if (!safe) throw new Error('The download URL is not a valid HTTPS link.');
  const response = await fetch(safe, {
    headers: {
      accept: 'video/mp4, application/octet-stream, */*',
      'user-agent': 'GOD-VOIP-MD/1.0',
      referer: 'https://jilhub.org/'
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error('Media server HTTP ' + response.status);
  const finalUrl = new URL(response.url || safe);
  if (finalUrl.protocol !== 'https:') throw new Error('Unsafe media redirect rejected.');
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/json')) {
    throw new Error('The stream URL returned a webpage/API response instead of a video file.');
  }
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_MEDIA_BYTES) {
    throw new Error('The file exceeds the 180 MB limit.');
  }
  if (!response.body) throw new Error('The media response body is empty.');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const part = Buffer.from(chunk);
    total += part.length;
    if (total > MAX_MEDIA_BYTES) throw new Error('The file exceeds the 180 MB limit.');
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

async function deliver(c, session, dl) {
  await say(c, '⏳ *' + clean(dl.title || session.title, 140) + '*\n🎞️ ' + (dl.quality || 'best') +
    (dl.duration ? ' · ' + dl.duration : '') + '\nPreparing media…');
  const file = await downloadMedia(dl.url);
  const safeName = clean(dl.title || session.title, 90).replace(/[\\/:*?"<>|]/g, '_') || 'jilhub-video';
  const caption = '🎬 *' + clean(dl.title || session.title, 140) + '*\n🎥 *Quality:* ' +
    (dl.quality || 'best') + (dl.duration ? '\n⏱ *Duration:* ' + dl.duration : '') +
    '\n💾 *Size:* ' + (file.size / 1048576).toFixed(1) + ' MB\n✦ Zero MD';
  // Default: send as playable video. If you want document-only, change to document.
  await c.sock.sendMessage(c.jid, {
    video: file.buffer,
    mimetype: 'video/mp4',
    fileName: safeName + '.mp4',
    caption
  }, { quoted: c.m });
  await react(c, '✅');
}

export default {
  name: 'jilhub',
  aliases: ['jil', 'jilsearch', 'jh'],
  desc: 'Jilhub search with native result menu and direct stream delivery',
  category: 'download',
  ownerOnly: false,
  hidden: false,

  async run(c) {
    const key = keyOf(c);
    // Support: .jilhub query   or   .jilhub query | page
    const raw = clean(c.text, 140);
    if (!raw) {
      return say(c, '🔎 *JILHUB SEARCH*\n\nUsage:\n' +
        c.prefix + 'jilhub <query>\n' +
        c.prefix + 'jilhub <query> | <page>\n\nDefault page = 1\n\n> Zero MD');
    }

    let query = raw;
    let page = 1;
    if (raw.includes('|')) {
      const parts = raw.split('|').map(s => s.trim());
      query = parts[0] || '';
      const p = parseInt(parts[1], 10);
      if (Number.isFinite(p) && p >= 1) page = p;
    }
    if (!query) {
      return say(c, '🔎 *JILHUB SEARCH*\n\nUsage: ' + c.prefix + 'jilhub <query>\n\n> Zero MD');
    }

    try {
      await say(c, '🔎 *Jilhub Search*\nQuery: ' + query + '\nPage: ' + page);
      const body = await api('/api/media/jilhub/search', { q: query, page });
      const results = parseSearch(body);
      if (!results.length) return say(c, '😕 No search results found on page ' + page + '.');

      const block = body?.result || {};
      const hasMore = !!block.hasMore;
      const total = Number(block.total) || results.length;

      save(sessions, key, { mode: 'results', results, query, page, hasMore, total });
      const session = get(sessions, key);

      const rows = results.slice(0, 10).map((item, i) => ({
        id: 'result:' + (i + 1),
        title: (i + 1) + '. ' + item.title,
        description: item.meta || (item.duration ? item.duration : 'Select')
      }));

      const text = '╭━━〔 JILHUB SEARCH 〕━━╮\n\n🔎 *Query:* ' + query +
        '\n📄 *Page:* ' + page + (hasMore ? ' (more available)' : '') +
        '\n📦 *Showing:* ' + Math.min(10, results.length) + ' / ' + total +
        '\n\nSelect a video — downloads as best quality stream.\n⏳ Expires in 15 minutes\n\n> ✦ Zero MD';

      await sendNative(c, text, session, rows, 'SEARCH RESULTS', 'Select Video');
    } catch (error) {
      console.error('[JILHUB] Search:', error?.message || error);
      await say(c, '❌ *Jilhub Search Failed*\n' + clean(error?.message || 'Unknown error', 220));
    }
  },

  async onMessage(c) {
    const key = keyOf(c);
    const session = get(sessions, key);
    if (!session) return false;
    const value = String(c.text || '').trim();
    const context = getContextInfo(c.m?.message);

    // Button taps carry their own routing id (jil:<id>:result:) — do not
    // reject a tap on an older menu. Only plain-text replies are pinned
    // to the latest prompt.
    if (!/^jil:\d+:/.test(value) && context.stanzaId && session.promptId && context.stanzaId !== session.promptId) {
      return false;
    }

    if (session.mode === 'await_url') {
      const page = safeJilPage(value);
      if (!page) {
        if (/^https?:\/\//i.test(value)) {
          await say(c, '❌ Give a jilhub.org page URL only.');
          return true;
        }
        return false;
      }
      session.sourceUrl = page;
      session.mode = 'resolving';
      session.at = Date.now();
      try {
        // raw=1 keeps the stream endpoint style the API documented
        const body = await api('/api/media/jilhub/dl', { url: page, raw: 1 });
        const dl = parseDownload(body);
        if (!dl) return say(c, '❌ The API did not return a download/stream link.');
        await deliver(c, session, dl);
        return true;
      } catch (error) {
        console.error('[JILHUB] Resolve:', error?.message || error);
        await say(c, '❌ Download resolve failed: ' + clean(error?.message || 'Unknown error', 220));
        return true;
      }
    }

    const match = value.match(/^jil:(\d+):(?:(result):)?(\d{1,2})$/);
    if (!match && !/^\d{1,2}$/.test(value)) return false;
    if (match && Number(match[1]) !== session.id) return false;

    const kind = match?.[2];
    const index = Number(match ? match[3] : value) - 1;
    if (session.busy) return true;
    sessions.set(key, { ...session, busy: true, at: Date.now() });

    try {
      const mode = kind === 'result' ? 'results' : session.mode;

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
            '*\n\nReply with the public jilhub.org page URL of this video.'
          );
          return true;
        }
        const page = safeJilPage(item.url);
        if (!page) {
          await say(c, '❌ The search result has no valid jilhub.org page URL.');
          return true;
        }

        const body = await api('/api/media/jilhub/dl', { url: page, raw: 1 });
        const dl = parseDownload(body);
        if (!dl) {
          await say(c, '❌ The API did not return a download/stream link.');
          return true;
        }
        // Single stream — no quality menu, deliver immediately
        await deliver(c, { ...session, title: item.title }, dl);
        return true;
      }

      return false;
    } catch (error) {
      console.error('[JILHUB] Selection:', error?.stack || error);
      await say(c, '❌ *Jilhub Error*\n' + clean(error?.message || 'Unknown error', 220));
      return true;
    } finally {
      const current = get(sessions, key);
      if (current?.busy) sessions.set(key, { ...current, busy: false, at: Date.now() });
    }
  }
};