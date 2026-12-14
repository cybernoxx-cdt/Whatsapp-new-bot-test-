import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { getPluginSessionKey } from '../lib/plugin-session.js';
import { sendCarousel, carouselCard } from '../lib/carousel.js';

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
      duration: clean(item.duration || item.length || item.timestamp || '', 20),
      views: clean(item.views || item.viewCount || item.view_count || '', 24),
      ago: clean(item.ago || item.publishedAt || item.uploadDate || item.published || '', 24),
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
  if (!API_KEY) throw new Error('The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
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
    try { data = JSON.parse(raw); } catch { throw new Error('The API did not return a valid JSON response.'); }
    if (data?.success === false || data?.result?.success === false || data?.status === false) {
      throw new Error(clean(data.message || data.error || data.result?.message || 'API request failed', 220));
    }
    return { data, buffer: null, type };
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length || buffer.length > MAX_BYTES) throw new Error('The API media exceeds the size limit.');
  return { data: null, buffer, type };
}

async function downloadMedia(source, kind) {
  const result = await api(kind === 'audio' ? 'mp3' : 'mp4', { url: source });
  if (result.buffer) return result;
  const link = findMediaUrl(result.data);
  if (!link) throw new Error('No media download URL found in the API response.');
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
      const args = ['-y', '-v', 'error', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', 'scale=-2:\'min(ih,' + height + ')\'', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-f', 'mp4', output];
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
const FOOTER = '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱';
const boldFont = (t) => String(t || '').replace(/[A-Za-z0-9]/g, (c) => {
  const code = c.charCodeAt(0);
  if (code >= 65 && code <= 90) return String.fromCodePoint(0x1D5D4 + code - 65);
  if (code >= 97 && code <= 122) return String.fromCodePoint(0x1D5EE + code - 97);
  return String.fromCodePoint(0x1D7EC + code - 48);
});
const metaLine = (v) => [v.channel ? '👤 *' + v.channel + '*' : '', v.duration ? '⏱️ *' + v.duration + '*' : '', v.views ? '👁️ *' + v.views + '*' : ''].filter(Boolean).join('  •  ');

async function sendCard(ctx, s, body, buttons) {
  const thumbnail = await fetchThumbnail(s.thumbnail || youtubeThumbnail(s.source));
  const nativeFlow = buttons.map(b => ({ text: b.text, id: 'yt:' + s.id + ':' + b.id }));
  let sent;
  try {
    sent = await ctx.sock.sendMessage(ctx.jid,
      { ...(thumbnail ? { image: thumbnail, mimetype: 'image/jpeg', caption: body } : { text: body }), footer: FOOTER, nativeFlow },
      { quoted: ctx.m });
  } catch (error) {
    console.warn('[YT CARD] Card failed; retrying text buttons:', error?.message || error);
    sent = await ctx.sock.sendMessage(ctx.jid, { text: body, footer: FOOTER, nativeFlow }, { quoted: ctx.m });
  }
  const current = getSession(ctx);
  if (current?.id === s.id) current.promptId = sent?.key?.id || null;
  return sent;
}
async function sendList(ctx, s, body, rows, title, button) {
  const thumbnail = await fetchThumbnail(s.thumbnail || (s.results?.[0] ? (s.results[0].thumbnail || youtubeThumbnail(s.results[0].url)) : ''));
  const nativeFlow = [{ text: button, sections: [{ title, rows: rows.map(row => ({
    id: 'yt:' + s.id + ':' + row.id, title: clean(row.title, 24), description: clean(row.description || '', 72)
  })) }] }];
  let sent;
  try {
    sent = await ctx.sock.sendMessage(ctx.jid,
      { ...(thumbnail ? { image: thumbnail, mimetype: 'image/jpeg', caption: body } : { text: body }), footer: FOOTER, nativeFlow },
      { quoted: ctx.m });
  } catch (error) {
    console.warn('[YT LIST] Card failed; retrying text list:', error?.message || error);
    sent = await ctx.sock.sendMessage(ctx.jid, { text: body, footer: FOOTER, nativeFlow }, { quoted: ctx.m });
  }
  const current = getSession(ctx);
  if (current?.id === s.id) current.promptId = sent?.key?.id || null;
  return sent;
}
// Carousel search results. Returns the sent message, or null when the
// carousel could not be shown (too few thumbnails, or the client/library
// rejected it) — the caller then falls back to the native list.
async function sendResultsCarousel(ctx, s, input, results) {
  const thumbs = await Promise.all(results.map(v => fetchThumbnail(v.thumbnail || youtubeThumbnail(v.url))));
  const cards = [];
  results.forEach((v, i) => {
    const image = thumbs[i];
    if (!image) return;
    cards.push(carouselCard({
      image,
      caption: '🎬 *' + clean(v.title, 70) + '*\n' + (metaLine(v) || '👤 *YouTube*'),
      buttonText: '▶ Select',
      buttonId: 'yt:' + s.id + ':result:' + (i + 1)
    }));
  });
  if (cards.length < 2) return null;
  const body = [
    '╭━━━〔 🔎 ' + boldFont('YOUTUBE SEARCH') + ' 〕━━━╮', '',
    '🎵 *' + clean(input, 90) + '*',
    '📦 *' + results.length + ' results found*', '',
    '👉 *Swipe the cards and tap Select:*'
  ].join('\n');
  const sent = await sendCarousel(ctx.sock, ctx.jid, { body, footer: FOOTER, cards }, ctx.m);
  if (!sent) return null;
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
async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.jid, { react: { text: emoji, key: ctx.m.key } }); } catch {}
}
function kindCard(ctx, s) {
  const body = [
    '╭━━━〔 🎧 ' + boldFont('YOUTUBE DOWNLOAD') + ' 〕━━━╮', '',
    '🎬 *' + s.title + '*',
    metaLine(s) || '🔗 *YouTube*', '',
    '👇 *Choose what you want:*'
  ].join('\n');
  return sendCard(ctx, s, body, [
    { id: 'audio', text: '🎵 Audio' },
    { id: 'video', text: '🎬 Video' }
  ]);
}

// Screenshot-style SONG DL card (Zero MD branding), exactly the layout
// Savendra gave: boxed headers, bold labels, Powered By + Zero MD footer.
// Three delivery buttons: Voice Note (ptt), Audio (regular audio),
// Document (MP3 document).
function songInfoCard(ctx, s) {
  const lines = [
    '┌ *🎶 SONG DL 🎶* ┐', '',
    '┌ *SONG INFO* ┐',
    '🎵 *Title:* ' + s.title
  ];
  if (s.duration) lines.push('⏱️ *Time:* ' + s.duration);
  if (s.views) lines.push('👁️ *Views:* ' + s.views);
  if (s.ago) lines.push('🌐 *Ago:* ' + s.ago);
  if (s.channel) lines.push('👤 *Channel:* ' + s.channel);
  lines.push('🔗 *Url:* ' + s.source, '', '© Powered By Zero MD', '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
  return sendCard(ctx, s, lines.join('\n'), [
    { id: 'voice', text: '🎙️ Voice Note' },
    { id: 'audio', text: '🎵 Audio' },
    { id: 'document', text: '📄 Document' }
  ]);
}
// Screenshot-style VIDEO DL card. 'options' opens the quality card;
// 'menu' replies with the .yt help card (handled in onMessage).
function videoInfoCard(ctx, s) {
  const lines = [
    '┌ *🎥 VIDEO DL 🎥* ┐', '',
    '┌ *VIDEO INFO* ┐',
    '🎵 *Title:* ' + s.title
  ];
  if (s.duration) lines.push('⏱️ *Time:* ' + s.duration);
  if (s.views) lines.push('👁️ *Views:* ' + s.views);
  if (s.ago) lines.push('🌐 *Ago:* ' + s.ago);
  if (s.channel) lines.push('👤 *Channel:* ' + s.channel);
  lines.push('🔗 *Url:* ' + s.source, '', '© Powered By Zero MD', '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
  return sendCard(ctx, s, lines.join('\n'), [
    { id: 'options', text: '📋 Select Options' },
    { id: 'menu', text: '🏠 Main Menu' }
  ]);
}
function qualityCard(ctx, s) {
  return sendCard(ctx, s, [
    '╭━━━〔 🎬 ' + boldFont('VIDEO QUALITY') + ' 〕━━━╮', '',
    '🎬 *' + s.title + '*', metaLine(s), '',
    '👇 *Choose output quality:*'
  ].filter(Boolean).join('\n'), ['360p', '480p', '720p', '1080p'].map(q => ({ id: 'quality:' + q, text: '🎞️ ' + q })));
}
function resultsCard(ctx, s, input, results) {
  const lines = results.map((v, i) =>
    '*' + (i + 1) + '.* 🎬 *' + clean(v.title, 70) + '*\n' +
    '     ' + (metaLine(v) || '👤 *YouTube*'));
  const body = [
    '╭━━━〔 🔎 ' + boldFont('YOUTUBE SEARCH') + ' 〕━━━╮', '',
    '🎵 *' + clean(input, 90) + '*',
    '📦 *' + results.length + ' results found*', '',
    lines.join('\n\n'), '',
    '👇 *Select a result below:*'
  ].join('\n');
  const rows = results.map((v, i) => ({
    id: 'result:' + (i + 1), title: (i + 1) + '. ' + v.title, description: [v.channel, v.duration].filter(Boolean).join(' • ')
  }));
  return sendList(ctx, s, body, rows, '🎬 SEARCH RESULTS', '🎬 SELECT VIDEO');
}
const ytHelpText = (ctx) => [
  '╭━━━〔 🎧 ' + boldFont('ZERO MD YOUTUBE') + ' 〕━━━╮', '',
  '🔎 *Search:* `' + ctx.prefix + 'yt <song or video name>`',
  '🔗 *URL:* `' + ctx.prefix + 'yt https://youtu.be/VIDEO_ID`', '',
  '🎵 *Direct audio:* `' + ctx.prefix + 'song <name / URL>`',
  '🎬 *Direct video:* `' + ctx.prefix + 'video <name / URL>`', '',
  '> ✦ Zero MD'
].join('\n');
// Reaction-only progress: no SEARCHING / DOWNLOADING messages any more.
// ⏳ while working, ✅ when the file is sent, ❌ + error box on failure.
async function deliver(ctx, s, kind, format) {
  await react(ctx, '⏳');
  const media = await downloadMedia(s.source, kind);
  const name = clean(s.title, 80).replace(/[\\/:*?"<>|]/g, '_') || 'youtube-media';
  const caption = '╭━━━〔 ✨ ' + boldFont('ZERO MD') + ' 〕━━━╮\n\n🎬 *' + s.title + '*\n' + (metaLine(s) ? metaLine(s) + '\n' : '') + '\n> ✦ Zero MD';
  if (kind === 'audio' && format === 'voice') {
    const voice = await makeVoice(media.buffer);
    await ctx.sock.sendMessage(ctx.jid, { audio: voice, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: ctx.m });
  } else if (kind === 'audio' && format === 'audio') {
    // Regular audio message (plays inline, NOT a voice note).
    await ctx.sock.sendMessage(ctx.jid, { audio: media.buffer, mimetype: 'audio/mpeg', fileName: name + '.mp3', caption, ptt: false }, { quoted: ctx.m });
  } else if (kind === 'audio') {
    await ctx.sock.sendMessage(ctx.jid, { document: media.buffer, mimetype: 'audio/mpeg', fileName: name + '.mp3', caption }, { quoted: ctx.m });
  } else {
    let compatible;
    try { compatible = await transcodeVideo(media.buffer, s.quality || '720p'); }
    catch (e) { console.warn('[YT TRANSCODE] Falling back to original file:', e?.message || e); compatible = media.buffer; }
    if (format === 'video') {
      await ctx.sock.sendMessage(ctx.jid, { video: compatible, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: ctx.m });
    } else {
      await ctx.sock.sendMessage(ctx.jid, { document: compatible, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: ctx.m });
    }
  }
  await react(ctx, '✅');
}
async function searchYouTube(ctx, input) {
  await react(ctx, '🔎');
  const response = await api('search', { q: input });
  if (!response.data) throw new Error('Search API returned media instead of JSON.');
  return parseResults(response.data);
}
async function directDownload(ctx, input, kind) {
  const label = kind === 'audio' ? '🎵 ' + boldFont('SONG DOWNLOADER') : '🎬 ' + boldFont('VIDEO DOWNLOADER');
  if (!input) return ctx.reply('╭━━━〔 ' + label + ' 〕━━━╮\n\n' +
    (kind === 'audio'
      ? '🎵 *By name:* `' + ctx.prefix + 'song <song name>`\n🔗 *By URL:* `' + ctx.prefix + 'song https://youtu.be/VIDEO_ID`'
      : '🎬 *By name:* `' + ctx.prefix + 'video <video name>`\n🔗 *By URL:* `' + ctx.prefix + 'video https://youtu.be/VIDEO_ID`') +
    '\n\n> ✦ Zero MD');
  if (!API_KEY) return ctx.reply('⚠️ The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
  try {
    const direct = youtubeUrl(input);
    if (direct) {
      const s = setSession(ctx, { stage: kind === 'audio' ? 'format' : 'videocard', kind, source: direct,
        title: kind === 'audio' ? 'YouTube Song' : 'YouTube Video', channel: '', duration: '', views: '', ago: '', thumbnail: youtubeThumbnail(direct) });
      return kind === 'audio' ? songInfoCard(ctx, s) : videoInfoCard(ctx, s);
    }
    if (/^https?:\/\//i.test(input)) return ctx.reply('❌ Please provide a valid YouTube URL.');
    const results = await searchYouTube(ctx, input);
    if (!results.length) return ctx.reply('😕 *No results found.*\nTry another name.');
    const s = setSession(ctx, { stage: 'search', presetKind: kind, results });
    const shown = await sendResultsCarousel(ctx, s, input, results);
    if (shown) return shown;
    return resultsCard(ctx, s, input, results);
  } catch (e) {
    console.error('[YT DIRECT]', e?.stack || e);
    await react(ctx, '❌');
    return ctx.reply('❌ *Download failed*\n' + clean(e?.message || 'Unknown error', 220));
  }
}

const ytPlugin = {
  name: 'yt',
  aliases: ['youtube', 'ytdl', 'ytsearch'],
  desc: 'Search YouTube and download audio or video with buttons',
  category: 'download',
  ownerOnly: false,

  async run(ctx) {
    const input = clean(ctx.text, 240);
    if (!input) return ctx.reply(ytHelpText(ctx));
    if (!API_KEY) return ctx.reply('⚠️ The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
    const direct = youtubeUrl(input);
    if (direct) {
      const s = setSession(ctx, { stage: 'kind', source: direct, title: 'YouTube Media', channel: '', duration: '', views: '', ago: '', thumbnail: youtubeThumbnail(direct) });
      return kindCard(ctx, s);
    }
    if (/^https?:\/\//i.test(input)) return ctx.reply('❌ Please provide a valid YouTube URL.');
    try {
      const results = await searchYouTube(ctx, input);
      if (!results.length) return ctx.reply('😕 *No results found.*\nTry another search term.');
      const s = setSession(ctx, { stage: 'search', results });
      const shown = await sendResultsCarousel(ctx, s, input, results);
      if (shown) return shown;
      return resultsCard(ctx, s, input, results);
    } catch (e) {
      console.error('[YT SEARCH]', e?.message || e);
      await react(ctx, '❌');
      return ctx.reply('❌ *YouTube search failed*\n' + clean(e?.message || 'Unknown error', 220));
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
        const base = { source: selected.url, title: selected.title, channel: selected.channel,
          duration: selected.duration, views: selected.views, ago: selected.ago || '',
          thumbnail: selected.thumbnail || youtubeThumbnail(selected.url) };
        if (s.presetKind === 'audio') { await songInfoCard(ctx, setSession(ctx, { ...base, stage: 'format', kind: 'audio' })); return true; }
        if (s.presetKind === 'video') { await videoInfoCard(ctx, setSession(ctx, { ...base, stage: 'videocard', kind: 'video' })); return true; }
        await kindCard(ctx, setSession(ctx, { ...base, stage: 'kind' }));
        return true;
      }
      if (s.stage === 'kind' && action === 'audio') {
        await songInfoCard(ctx, setSession(ctx, { ...s, stage: 'format', kind: 'audio' }));
        return true;
      }
      if (s.stage === 'kind' && action === 'video') {
        await videoInfoCard(ctx, setSession(ctx, { ...s, stage: 'videocard', kind: 'video' }));
        return true;
      }
      if (s.stage === 'videocard' && action === 'options') {
        await qualityCard(ctx, setSession(ctx, { ...s, stage: 'quality', kind: 'video' }));
        return true;
      }
      if (s.stage === 'videocard' && action === 'menu') {
        await ctx.reply(ytHelpText(ctx));
        // Help reply keeps the same session: clear busy or later taps stall.
        sessions.set(key, { ...s, busy: false, at: Date.now() });
        return true;
      }
      if (s.stage === 'quality' && action.startsWith('quality:')) {
        const quality = action.slice('quality:'.length);
        if (!['360p', '480p', '720p', '1080p'].includes(quality)) {
          sessions.set(key, { ...s, busy: false, at: Date.now() });
          return true;
        }
        const next = setSession(ctx, { ...s, stage: 'format', kind: 'video', quality });
        await sendCard(ctx, next, [
          '╭━━━〔 🎬 ' + boldFont('VIDEO DELIVERY') + ' 〕━━━╮', '',
          '🎬 *' + next.title + '*',
          '🎞️ *Quality:* *' + quality + '*', '',
          '👇 *Choose delivery format:*'
        ].join('\n'), [
          { id: 'video', text: '▶️ Playable Video' },
          { id: 'document', text: '📄 Video Document' }
        ]);
        return true;
      }
      if (s.stage === 'format') {
        const format = action.split(':')[0];
        const allowed = s.kind === 'audio' ? ['voice', 'audio', 'document'] : ['video', 'document'];
        if (!allowed.includes(format)) { await ctx.reply('❌ Invalid format selection.'); sessions.delete(key); return true; }
        await deliver(ctx, s, s.kind, format);
        sessions.delete(key);
        return true;
      }
      return false;
    } catch (e) {
      console.error('[YT DOWNLOAD]', e?.stack || e);
      await react(ctx, '❌');
      await ctx.reply('❌ *YouTube download failed*\n' + clean(e?.message || 'Unknown error', 220));
      sessions.delete(key);
      return true;
    }
  }
};

export default [
  ytPlugin,
  {
    name: 'song',
    aliases: ['mp3', 'ytaudio', 'play'],
    desc: 'Download a song directly as MP3 by name or YouTube URL',
    category: 'download',
    ownerOnly: false,
    async run(ctx) { return directDownload(ctx, clean(ctx.text, 240), 'audio'); }
  },
  {
    name: 'video',
    aliases: ['mp4', 'ytvideo'],
    desc: 'Download a video directly as MP4 by name or YouTube URL',
    category: 'download',
    ownerOnly: false,
    async run(ctx) { return directDownload(ctx, clean(ctx.text, 240), 'video'); }
  }
];
