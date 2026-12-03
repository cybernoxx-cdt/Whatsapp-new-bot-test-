// XNXX search + download-link extractor for GOD VOIP MD.
// API contract confirmed from the user's screenshots:
// GET /api/adult/xnxx/search?q=<query>
// GET /api/adult/xnxx/download?url=<XNXX page URL>
// Configure SASA_DEV_API_KEY as a GitHub Actions secret; never hardcode it.
import { getPluginSessionKey } from '../lib/plugin-session.js';

const API_BASE = 'https://sasa-dev-api.xyz';
const API_KEY = process.env.SASA_DEV_API_KEY || '';
const SESSION_TTL = 15 * 60 * 1000;
const sessions = new Map();
const ageAccepted = new Map();

const clean = (value, max = 180) => String(value ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

function pickArray(payload) {
  const candidates = [
    payload, payload?.results, payload?.videos, payload?.items,
    payload?.data, payload?.data?.results, payload?.data?.videos,
    payload?.data?.items, payload?.result?.videos, payload?.result?.items
  ];
  return candidates.find(Array.isArray) || [];
}

function safeHttps(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.toString() : '';
  } catch { return ''; }
}

function resultUrl(item) {
  return safeHttps(item?.url || item?.link || item?.pageUrl || item?.videoUrl || item?.video_url || item?.href);
}

function resultTitle(item, index) {
  return clean(typeof item === 'string' ? item : item?.title || item?.name || item?.videoTitle || item?.video_title, 140)
    || 'XNXX result ' + (index + 1);
}

function remember(map, key, value) {
  map.set(key, { ...value, at: Date.now() });
  if (map.size > 400) {
    for (const [k, v] of map) if (Date.now() - v.at > SESSION_TTL) map.delete(k);
    while (map.size > 400) map.delete(map.keys().next().value);
  }
}

function getFresh(map, key) {
  const value = map.get(key);
  if (!value || Date.now() - value.at > SESSION_TTL) {
    map.delete(key);
    return null;
  }
  value.at = Date.now();
  return value;
}

async function api(endpoint, params) {
  if (!API_KEY) throw new Error('SASA_DEV_API_KEY GitHub Secret එක configure කරලා නැහැ.');
  const url = new URL(endpoint, API_BASE);
  url.searchParams.set('apikey', API_KEY);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));

  const response = await fetch(url, {
    method: 'GET',
    headers: { accept: 'application/json', 'user-agent': 'GOD-VOIP-MD/1.0' },
    signal: AbortSignal.timeout(35000),
    redirect: 'follow'
  });
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); }
  catch { throw new Error('API එක JSON response එකක් ලබාදුන්නේ නැහැ (HTTP ' + response.status + ').'); }

  if (!response.ok || payload?.success === false || payload?.status === false || payload?.error) {
    throw new Error(clean(payload?.message || payload?.error || 'API HTTP ' + response.status, 200));
  }
  return payload;
}

function extractDownloadLinks(payload) {
  const candidates = [
    payload?.downloadUrl, payload?.download_url, payload?.url, payload?.link,
    payload?.download, payload?.data?.downloadUrl, payload?.data?.download_url,
    payload?.data?.url, payload?.data?.link, payload?.data?.download,
    payload?.result?.downloadUrl, payload?.result?.url, payload?.result?.link
  ];
  const links = candidates.map(safeHttps).filter(Boolean);
  const arrays = [payload?.downloads, payload?.files, payload?.links,
    payload?.data?.downloads, payload?.data?.files, payload?.data?.links,
    payload?.result?.downloads, payload?.result?.files];
  for (const arr of arrays) {
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      const link = safeHttps(typeof item === 'string' ? item : item?.url || item?.link || item?.downloadUrl);
      if (link) links.push(link);
    }
  }
  return [...new Set(links)];
}

export default {
  name: 'xnxx',
  aliases: ['xnxxsearch', 'xsearch'],
  desc: '18+ XNXX search and download-link extractor',
  category: 'download',
  ownerOnly: false,
  hidden: false,

  async run(ctx) {
    const key = getPluginSessionKey(ctx);
    const query = clean(ctx.text, 120);
    if (/^(18\+|yes|confirm|accept)$/i.test(query)) {
      remember(ageAccepted, key, { accepted: true });
      return ctx.reply('🔞 *18+ access confirmed for this chat session.*\n\nSearch with: ' + ctx.prefix + 'xnxx <query>\nExample: ' + ctx.prefix + 'xnxx sample query');
    }
    if (!getFresh(ageAccepted, key)) {
      return ctx.reply('🔞 *18+ CONTENT GATE*\n\nමෙම command එක වැඩිහිටියන් (18+) සඳහා පමණයි. ඔබ වයස අවුරුදු 18 හෝ ඊට වැඩි නම් පමණක් පහත command එක යවන්න:\n\n' + ctx.prefix + 'xnxx 18+\n\nAccess confirmation එක මෙම chat එකට පමණක් විනාඩි 15ක් වලංගුයි.');
    }
    if (!query) {
      return ctx.reply('🔎 *XNXX SEARCH*\n\nUsage: ' + ctx.prefix + 'xnxx <search query>\nExample: ' + ctx.prefix + 'xnxx search term\n\nReply with a result number to extract its download links.\n\n> 🔞 18+ only • GOD VOIP MD');
    }

    const status = await ctx.reply('🔎 *XNXX Search*\nSearching: ' + query);
    try {
      const payload = await api('/api/adult/xnxx/search', { q: query });
      const results = pickArray(payload).slice(0, 10);
      const usable = results.map((item, index) => ({ item, title: resultTitle(item, index), url: resultUrl(item) }))
        .filter(entry => entry.url);
      if (!usable.length) {
        const msg = results.length
          ? 'Search results were returned, but no supported HTTPS video page URL was found in the response.'
          : 'No results found. Try another search phrase.';
        return ctx.reply('😕 *XNXX Search*\n\n' + msg);
      }
      remember(sessions, key, { results: usable, query });
      await ctx.reply('╭━━〔 🔞 XNXX SEARCH 〕━━╮\n\n🔎 *Query:* ' + query
        + '\n📂 *Results:* ' + usable.length + '\n\n'
        + usable.map((entry, index) => '*' + (index + 1) + '.* ' + entry.title).join('\n')
        + '\n\n↪️ Reply with a result number to extract download links.\n⏳ Selection expires in 15 minutes\n\n> ✦ GOD VOIP MD');
      if (status?.key) await ctx.sock.sendMessage(ctx.jid, { react: { text: '✅', key: status.key } }).catch(() => {});
    } catch (error) {
      console.error('[XNXX] Search failed:', error?.message || error);
      await ctx.reply('❌ *XNXX Search Failed*\n\n' + clean(error?.message || 'Unknown API error', 220));
    }
  },

  async onMessage(ctx) {
    const key = getPluginSessionKey(ctx);
    if (!getFresh(ageAccepted, key)) return false;
    const session = getFresh(sessions, key);
    if (!session) return false;
    const text = String(ctx.text || '').trim();
    if (!/^\d{1,2}$/.test(text)) return false;
    const index = Number(text) - 1;
    const selected = session.results[index];
    if (!selected) {
      await ctx.reply('❌ Invalid result number. Reply with a number from the latest XNXX search.');
      return true;
    }

    try {
      await ctx.reply('⬇️ *Extracting download links...*\n' + selected.title);
      const payload = await api('/api/adult/xnxx/download', { url: selected.url });
      const links = extractDownloadLinks(payload);
      if (!links.length) {
        const detail = clean(payload?.message || payload?.data?.message || 'No download links were returned.', 200);
        await ctx.reply('⚠️ *No download links found*\n\n' + detail + '\n\nThe API response did not contain a recognized HTTPS download URL.');
        return true;
      }
      const lines = links.slice(0, 10).map((link, i) => '*' + (i + 1) + '.* ' + link);
      await ctx.reply('╭━━〔 ✦ XNXX DOWNLOAD 〕━━╮\n\n🎬 *' + selected.title + '*\n\n'
        + lines.join('\n\n') + '\n\n'
        + '✅ *Download links extracted:* ' + links.length
        + '\n⚠️ Open links only if you are legally permitted to access the content and it is safe.\n\n> ✦ GOD VOIP MD');
      remember(sessions, key, { ...session, at: Date.now() });
    } catch (error) {
      console.error('[XNXX] Download extraction failed:', error?.message || error);
      await ctx.reply('❌ *Download Extraction Failed*\n\n' + clean(error?.message || 'Unknown API error', 220));
    }
    return true;
  }
};
