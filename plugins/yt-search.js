import { getPluginSessionKey } from '../lib/plugin-session.js';

const searches = new Map();
const TTL = 10 * 60 * 1000;
const clean = (value, max = 160) => String(value || '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

function extractInitialData(html) {
  const patterns = [/(?:var\s+)?ytInitialData\s*=\s*/, /window\["ytInitialData"\]\s*=\s*/];
  let start = -1;
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match) { start = match.index + match[0].length; break; }
  }
  if (start < 0) throw new Error('YouTube search data unavailable. Try again later.');
  while (/\s/.test(html[start] || '')) start++;
  if (html[start] !== '{') throw new Error('Invalid YouTube search response.');
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error('YouTube search response was incomplete.');
}

function getContextInfo(message) {
  let current = message || {};
  for (let i = 0; i < 8 && current; i++) {
    const info = current.extendedTextMessage?.contextInfo ||
      current.listResponseMessage?.contextInfo ||
      current.buttonsResponseMessage?.contextInfo ||
      current.interactiveResponseMessage?.contextInfo || {};
    if (info.stanzaId) return info;
    current = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message || current.documentWithCaptionMessage?.message;
  }
  return {};
}

function collectVideos(data) {
  const found = [], visited = new Set();
  const walk = value => {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    const video = value.videoRenderer;
    if (video?.videoId && /^[a-zA-Z0-9_-]{11}$/.test(video.videoId)) {
      found.push({
        id: video.videoId,
        title: clean((video.title?.runs || []).map(part => part.text).join('') ||
          video.title?.accessibility?.accessibilityData?.label || 'Untitled video', 180),
        channel: clean((video.ownerText?.runs || video.shortBylineText?.runs || [])
          .map(part => part.text).join('') || 'Unknown channel', 90)
      });
    }
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) child.forEach(walk);
      else if (child && typeof child === 'object') walk(child);
    }
  };
  walk(data);
  return [...new Map(found.map(video => [video.id, video])).values()].slice(0, 8);
}

export default {
  name: 'yts',
  aliases: ['ytsearch', 'yt-search'],
  desc: 'Search YouTube and select a result by replying with its number',
  category: 'search',
  ownerOnly: false,

  async run(ctx) {
    const query = clean(ctx.text, 180);
    if (!query) return ctx.reply('🔎 YOUTUBE SEARCH\nUsage: ' + ctx.prefix + 'yts <search query>');
    try {
      const url = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
      const response = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
          'accept-language': 'en-US,en;q=0.9'
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(25000)
      });
      if (!response.ok) throw new Error('YouTube HTTP ' + response.status);
      const results = collectVideos(extractInitialData(await response.text()));
      if (!results.length) return ctx.reply('No YouTube videos found for: ' + query);

      const key = getPluginSessionKey(ctx);
      const record = { results, at: Date.now(), promptId: null };
      searches.set(key, record);
      for (const [session, value] of searches) {
        if (Date.now() - value.at > TTL) searches.delete(session);
      }

      const body = '🔎 YOUTUBE SEARCH RESULTS\nQuery: ' + query + '\n\n' +
        results.map((video, index) =>
          (index + 1) + '. ' + video.title + '\n   👤 ' + video.channel +
          '\n   https://youtu.be/' + video.id
        ).join('\n\n') +
        '\n\nReply with a number (1-' + results.length + ') to select a video.';
      const sent = await ctx.reply(body);
      record.promptId = sent?.key?.id || sent?.message?.key?.id || null;
      return sent;
    } catch (error) {
      console.error('[YOUTUBE SEARCH]', error?.stack || error);
      return ctx.reply('YouTube search failed: ' + clean(error?.message || 'Unknown error', 220));
    }
  },

  async onMessage(ctx) {
    const reply = typeof ctx.reply === 'function'
      ? ctx.reply
      : (message) => ctx.sock.sendMessage(ctx.jid, { text: message }, { quoted: ctx.m });
    const key = getPluginSessionKey(ctx);
    const record = searches.get(key);
    if (!record) return false;
    if (Date.now() - record.at > TTL) { searches.delete(key); return false; }

    const value = String(ctx.text || '').trim();
    const match = value.match(/^(?:#\s*)?([1-8])$/);
    if (!match) return false;

    const quoted = getContextInfo(ctx.m?.message);
    if (quoted.stanzaId && record.promptId && quoted.stanzaId !== record.promptId) return false;

    const selected = record.results[Number(match[1]) - 1];
    if (!selected) {
      await reply('Invalid selection. Reply with a number from 1 to ' + record.results.length + '.');
      return true;
    }

    searches.delete(key);
    await reply(
      '🎬 SELECTED VIDEO\n' + selected.title +
      '\n👤 ' + selected.channel +
      '\n\nhttps://youtu.be/' + selected.id +
      '\n\nTo download: ' + ctx.prefix + 'video https://youtu.be/' + selected.id
    );
    return true;
  }
};
