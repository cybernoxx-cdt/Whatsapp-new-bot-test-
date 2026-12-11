import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { getPluginSessionKey } from '../lib/plugin-session.js';

const API_BASE = 'https://free.shaggytech.online/api/proxy/v1/yt';
const API_KEY = process.env.SHAGGY_API_KEY || process.env.SHAGGYTECH_API_KEY || '';
const TTL = 12 * 60 * 1000;
const MAX_BYTES = 120 * 1024 * 1024;
const sessions = new Map();
let sequence = 0;

const clean = (v, max = 180) => String(v ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

function youtubeUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return /^[\w-]{11}$/.test(id || '') ? 'https://www.youtube.com/watch?v=' + id : null;
    }
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) return null;
    const id = u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed)\/([\w-]{11})/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? 'https://www.youtube.com/watch?v=' + id : null;
  } catch { return null; }
}

function walk(value, visit, seen = new Set()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  visit(value);
  if (Array.isArray(value)) value.forEach(v => walk(v, visit, seen));
  else Object.values(value).forEach(v => walk(v, visit, seen));
}

function parseResults(payload) {
  const found = [];
  walk(payload, item => {
    if (Array.isArray(item)) return;
    const title = item.title || item.name || item.videoTitle;
    const id = item.videoId || item.video_id || item.id;
    const rawThumb = item.thumbnail || item.thumbnail_url || item.thumbnailUrl || item.image || item.cover || item.thumbnails;
    const thumbnail = Array.isArray(rawThumb) ? (rawThumb.at(-1)?.url || rawThumb.at(-1)) : (typeof rawThumb === 'object' && rawThumb ? rawThumb.url || rawThumb.src : rawThumb);
    const raw = item.url || item.link || item.video_url || item.videoUrl || item.watchUrl;
    let url = youtubeUrl(raw);
    if (!url && typeof id === 'string' && /^[\w-]{11}$/.test(id)) {
      url = 'https://www.youtube.com/watch?v=' + id;
    }
    if (title && url) found.push({
      title: clean(title, 160),
      channel: clean(item.channel || item.author || item.uploader || item.artist || 'YouTube', 70),
      thumbnail: typeof thumbnail === 'string' && /^https:\/\//i.test(thumbnail) ? thumbnail : '',
      url
    });
  });
  return [...new Map(found.map(v => [v.url, v])).values()].slice(0, 10);
}

function findMediaUrl(payload) {
  const preferred = /^(download_?url|download|direct_?url|file_?url|media_?url|url|link)$/i;
  const urls = [];
  walk(payload, item => {
    if (Array.isArray(item)) return;
    for (const [key, value] of Object.entries(item)) {
      if (typeof value !== 'string' || !/^https:\/\//i.test(value) || youtubeUrl(value)) continue;
      urls.push({ key, value, score: preferred.test(key) ? 2 : 1 });
    }
  });
  urls.sort((a, b) => b.score - a.score);
  for (const item of urls) {
    try { const u = new URL(item.value); if (u.protocol === 'https:') return u.toString(); } catch {}
  }
  return null;
}

async function api(endpoint, params) {
  if (!API_KEY) throw new Error('SHAGGY_API_KEY GitHub Actions Secret එක configure කරලා නැහැ.');
  const url = new URL(API_BASE + '/' + endpoint);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('api_key', API_KEY);
  const response = await fetch(url, {
    headers: { accept: 'application/json, audio/*, video/*, application/octet-stream', 'user-agent': 'Zero-MD/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(endpoint === 'search' ? 35000 : 90000)
  });
  if (!response.ok) throw new Error('ShaggyTech API HTTP ' + response.status);
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('json') || type.includes('text/plain')) {
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error('API එකෙන් valid JSON response එකක් ලැබුණේ නැහැ.'); }
    if (data?.success === false || data?.result?.success === false || data?.status === false) {
      throw new Error(clean(data.message || data.error || data.result?.message || 'API request failed', 220));
    }
    return { data, buffer: null, type };
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_BYTES) throw new Error('API media size limit එක ඉක්මවා ඇත.');
  return { data: null, buffer, type };
}

async function downloadMedia(source, kind) {
  const result = await api(kind === 'audio' ? 'mp3' : 'mp4', { url: source });
  if (result.buffer) return result;
  const link = findMediaUrl(result.data);
  if (!link) throw new Error('API response එකේ media download URL එක හමු වුණේ නැහැ.');
  const response = await fetch(link, {
    headers: { accept: kind === 'audio' ? 'audio/*,application/octet-stream,*/*' : 'video/mp4,application/octet-stream,*/*',
      'user-agent': 'Mozilla/5.0 ZeroMD/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error('Media host HTTP ' + response.status);
  if (new URL(response.url || link).protocol !== 'https:') throw new Error('Unsafe media redirect blocked.');
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('json')) throw new Error('Media host returned a webpage instead of a media file.');
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) throw new Error('Media file exceeds the 120 MB limit.');
  if (!response.body) throw new Error('Empty media response.');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const b = Buffer.from(chunk);
    total += b.length;
    if (total > MAX_BYTES) throw new Error('Media file exceeds the 120 MB limit.');
    chunks.push(b);
  }
  const buffer = Buffer.concat(chunks, total);
  if (buffer.length < 128) throw new Error('Downloaded media file is invalid.');
  return { buffer, type };
}

async function makeVoice(buffer) {
  const mod = await import('ffmpeg-static');
  const ffmpeg = mod.default || mod.path;
  if (!ffmpeg) throw new Error('FFmpeg binary unavailable.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zero-yt-'));
  const input = path.join(dir, 'audio.mp3');
  const output = path.join(dir, 'voice.ogg');
  try {
    await fs.writeFile(input, buffer);
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg, ['-y', '-v', 'error', '-i', input, '-vn',
        '-c:a', 'libopus', '-b:a', '64k', '-ar', '48000', '-ac', '1',
        '-application', 'voip', output], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', d => { err = (err + d.toString()).slice(-1800); });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(new Error('Audio conversion failed: ' + clean(err, 250))));
    });
    return await fs.readFile(output);
  } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

async function fetchThumbnail(url) {
  if (!url) return null;
  try {
    const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { accept: 'image/*', 'user-agent': 'Mozilla/5.0 ZeroMD/1.0' } });
    if (!response.ok || !(response.headers.get('content-type') || '').toLowerCase().startsWith('image/')) return null;
    const size = Number(response.headers.get('content-length') || 0);
    if (size > 6 * 1024 * 1024) return null;
    const buffer = Buffer.from(await response.arrayBuffer());
    return buffer.length && buffer.length <= 6 * 1024 * 1024 ? buffer : null;
  } catch { return null; }
}
function youtubeThumbnail(url) {
  const normalized = youtubeUrl(url);
  if (!normalized) return '';
  const id = new URL(normalized).searchParams.get('v');
  return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
}
async function transcodeVideo(buffer, quality) {
  const mod = await import('ffmpeg-static');
  const ffmpeg = mod.default || mod.path;
  if (!ffmpeg) throw new Error('FFmpeg binary unavailable.');
  const heights = { '360p': 360, '480p': 480, '720p': 720, '1080p': 1080 };
  const height = heights[quality] || 720;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zero-yt-'));
  const input = path.join(dir, 'input.media');
  const output = path.join(dir, 'output.mp4');
  try {
    await fs.writeFile(input, buffer);
    await new Promise((resolve, reject) => {
      const args = ['-y', '-v', 'error', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=-2:min(ih\\,' + height + ')', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', output];
      const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '';
      child.stderr.on('data', d => { err = (err + d.toString()).slice(-1500); });
      child.once('error', reject);
      child.once('close', code => code === 0 ? resolve() : reject(new Error('MP4 conversion failed: ' + clean(err, 220))));
    });
    const converted = await fs.readFile(output);
    if (!converted.length || converted.length > MAX_BYTES) throw new Error('Converted MP4 is empty or exceeds 120 MB.');
    return converted;
  } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

function setSession(ctx, data) {
  const key = getPluginSessionKey(ctx);
  const s = { ...data, id: ++sequence, at: Date.now(), promptId: null, busy: false };
  sessions.set(key, s);
  for (const [k, v] of sessions) if (Date.now() - v.at > TTL) sessions.delete(k);
  return s;
}
function getSession(ctx) {
  const key = getPluginSessionKey(ctx);
  const s = sessions.get(key);
  if (!s || Date.now() - s.at > TTL) { sessions.delete(key); return null; }
  return s;
}
function nativeFlow(s, rows, title, button) {
  return [{ text: button, sections: [{ title, rows: rows.map(row => ({
    id: 'yt:' + s.id + ':' + row.id,
    title: clean(row.title, 24),
    description: clean(row.description || '', 72)
  })) }] }];
}
async function sendMenu(ctx, s, body, rows, title, button) {
  const thumbnail = await fetchThumbnail(s.thumbnail || youtubeThumbnail(s.source));
  const payload = {
    ...(thumbnail ? { image: thumbnail, mimetype: 'image/jpeg', caption: body } : { text: body }),
    footer: '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱',
    nativeFlow: nativeFlow(s, rows, title, button)
  };
  let sent;
  try { sent = await ctx.sock.sendMessage(ctx.jid, payload, { quoted: ctx.m }); }
  catch (error) {
    console.warn('[YT MENU] Thumbnail card failed; retrying native menu:', error?.message || error);
    sent = await ctx.sock.sendMessage(ctx.jid, { text: body, footer: '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱', nativeFlow: nativeFlow(s, rows, title, button) }, { quoted: ctx.m });
  }
  const current = getSession(ctx);
  if (current?.id === s.id) current.promptId = sent?.key?.id || null;
  return sent;
}
function quotedId(message) {
  let m = message || {};
  for (let i = 0; i < 8 && m; i++) {
    const info = m.extendedTextMessage?.contextInfo || m.listResponseMessage?.contextInfo ||
      m.interactiveResponseMessage?.contextInfo || m.buttonsResponseMessage?.contextInfo || {};
    if (info.stanzaId) return info.stanzaId;
    m = m.ephemeralMessage?.message || m.viewOnceMessage?.message ||
      m.viewOnceMessageV2?.message || m.documentWithCaptionMessage?.message;
  }
  return '';
}
function kindRows() {
  return [
    { id: 'audio', title: '🎵 Audio', description: 'Voice Note or MP3 Document' },
    { id: 'video', title: '🎬 Video', description: 'Playable MP4 or Video Document' }
  ];
}
async function deliver(ctx, s, kind, format) {
  await ctx.reply('⏳ *' + s.title + '*\\nPreparing ' + kind + '…');
  const media = await downloadMedia(s.source, kind);
  const name = clean(s.title, 80).replace(/[\\\\/:*?"<>|]/g, '_') || 'youtube-media';
  const caption = '✨ *' + s.title + '*\\n' + (s.channel ? '👤 ' + s.channel + '\\n' : '') + '✦ Zero MD';
  if (kind === 'audio' && format === 'voice') {
    const voice = await makeVoice(media.buffer);
    await ctx.sock.sendMessage(ctx.jid, { audio: voice, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: ctx.m });
  } else if (kind === 'audio') {
    await ctx.sock.sendMessage(ctx.jid, { document: media.buffer, mimetype: 'audio/mpeg', fileName: name + '.mp3', caption }, { quoted: ctx.m });
  } else {
    const compatible = await transcodeVideo(media.buffer, s.quality || '720p');
    if (format === 'video') {
      await ctx.sock.sendMessage(ctx.jid, { video: compatible, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: ctx.m });
    } else {
      await ctx.sock.sendMessage(ctx.jid, { document: compatible, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: ctx.m });
    }
  }
  try { await ctx.sock.sendMessage(ctx.jid, { react: { text: '✅', key: ctx.m.key } }); } catch {}
}

export default {
  name: 'yt',
  aliases: [],
  desc: 'Search YouTube or process a YouTube URL using native Audio and Video menus',
  category: 'download',
  ownerOnly: false,

  async run(ctx) {
    const input = clean(ctx.text, 240);
    if (!input) return ctx.reply(
      '🎬 *ZERO MD YOUTUBE*\n\nSearch: ' + ctx.prefix + 'yt <song or video name>\n' +
      'URL: ' + ctx.prefix + 'yt https://youtu.be/VIDEO_ID'
    );
    if (!API_KEY) return ctx.reply('⚠️ SHAGGY_API_KEY GitHub Actions Secret එක configure කරලා නැහැ.');
    const direct = youtubeUrl(input);
    if (direct) {
      const s = setSession(ctx, { stage: 'kind', source: direct, title: 'YouTube Media', channel: '', thumbnail: youtubeThumbnail(direct) });
      return sendMenu(ctx, s, '╭━━〔 🎧 YOUTUBE DOWNLOAD 〕━━╮\n\n🔗 URL accepted.\nChoose Audio or Video.',
        kindRows(), 'MEDIA CATEGORY', 'CHOOSE CATEGORY');
    }
    if (/^https?:\/\//i.test(input)) return ctx.reply('❌ Please provide a valid YouTube URL.');
    try {
      await ctx.reply('🔎 Searching YouTube…');
      const response = await api('search', { q: input });
      if (!response.data) throw new Error('Search API returned media instead of JSON.');
      const results = parseResults(response.data);
      if (!results.length) return ctx.reply('❌ No search results found. Try another search term.');
      const s = setSession(ctx, { stage: 'search', results });
      const rows = results.map((v, i) => ({
        id: 'result:' + (i + 1), title: (i + 1) + '. ' + v.title, description: v.channel
      }));
      return sendMenu(ctx, s,
        '╭━━〔 🔎 YOUTUBE SEARCH 〕━━╮\n\nFound ' + results.length +
        ' results for: *' + clean(input, 90) + '*\nSelect a result below.',
        rows, 'SEARCH RESULTS', 'SELECT VIDEO');
    } catch (e) {
      console.error('[YT SEARCH]', e?.message || e);
      return ctx.reply('❌ YouTube search failed: ' + clean(e?.message || 'Unknown error', 220));
    }
  },

  async onMessage(ctx) {
    const s = getSession(ctx);
    if (!s) return false;
    const match = String(ctx.text || '').trim().match(/^yt:(\d+):(.+)$/);
    if (!match || Number(match[1]) !== s.id) return false;
    const quoted = quotedId(ctx.m?.message);
    if (quoted && s.promptId && quoted !== s.promptId) return false;
    if (s.busy) return true;
    const action = match[2];
    const key = getPluginSessionKey(ctx);
    sessions.set(key, { ...s, busy: true, at: Date.now() });
    try {
      if (s.stage === 'search' && action.startsWith('result:')) {
        const selected = s.results[Number(action.split(':')[1]) - 1];
        if (!selected) { await ctx.reply('❌ Invalid search selection.'); sessions.delete(key); return true; }
        const next = setSession(ctx, {
          stage: 'kind', source: selected.url, title: selected.title, channel: selected.channel, thumbnail: selected.thumbnail || youtubeThumbnail(selected.url)
        });
        await sendMenu(ctx, next, '🎬 *' + selected.title + '*\n👤 ' + selected.channel + '\n\nChoose Audio or Video.',
          kindRows(), 'MEDIA CATEGORY', 'CHOOSE CATEGORY');
        return true;
      }
      if (s.stage === 'kind' && ['audio', 'video'].includes(action)) {
        if (action === 'video') {
          const next = setSession(ctx, { stage: 'quality', source: s.source, title: s.title, channel: s.channel, thumbnail: s.thumbnail, kind: 'video' });
          const rows = ['360p', '480p', '720p', '1080p'].map(q => ({ id: 'quality:' + q, title: '🎞️ ' + q, description: 'WhatsApp compatible MP4 output' }));
          await sendMenu(ctx, next, '╭━━〔 🎬 VIDEO QUALITY 〕━━╮\\n\\n*' + next.title + '*\\nSelect output quality.', rows, 'SELECT VIDEO QUALITY', 'CHOOSE QUALITY');
          return true;
        }
        const next = setSession(ctx, { stage: 'format', source: s.source, title: s.title, channel: s.channel, thumbnail: s.thumbnail, kind: 'audio' });
        const rows = [
          { id: 'voice', title: '🎙️ Voice Note', description: 'WhatsApp voice message' },
          { id: 'document', title: '📄 Audio Document', description: 'MP3 file attachment' }
        ];
        await sendMenu(ctx, next, '╭━━〔 🎵 AUDIO OPTIONS 〕━━╮\\n\\n*' + next.title + '*\\nChoose delivery format.', rows, 'AUDIO DELIVERY', 'CHOOSE FORMAT');
        return true;
      }
      if (s.stage === 'quality' && action.startsWith('quality:')) {
        const quality = action.slice('quality:'.length);
        if (!['360p', '480p', '720p', '1080p'].includes(quality)) return true;
        const next = setSession(ctx, { stage: 'format', source: s.source, title: s.title, channel: s.channel, thumbnail: s.thumbnail, kind: 'video', quality });
        const rows = [
          { id: 'video', title: '▶️ Playable Video', description: 'Optimized WhatsApp MP4' },
          { id: 'document', title: '📄 Video Document', description: 'MP4 file attachment' }
        ];
        await sendMenu(ctx, next, '╭━━〔 🎬 VIDEO DELIVERY 〕━━╮\\n\\n*' + next.title + '*\\nQuality: *' + quality + '*\\nChoose delivery format.', rows, 'VIDEO DELIVERY', 'CHOOSE FORMAT');
        return true;
      }
      if (s.stage === 'format') {
        const format = action.split(':')[0];
        const allowed = s.kind === 'audio' ? ['voice', 'document'] : ['video', 'document'];
        if (!allowed.includes(format)) { await ctx.reply('❌ Invalid format selection.'); sessions.delete(key); return true; }
        await deliver(ctx, s, s.kind, format);
        sessions.delete(key);
        return true;
      }
      return false;
    } catch (e) {
      console.error('[YT DOWNLOAD]', e?.stack || e);
      await ctx.reply('❌ *YouTube download failed*\n' + clean(e?.message || 'Unknown error', 220));
      sessions.delete(key);
      return true;
    }
  }
};
