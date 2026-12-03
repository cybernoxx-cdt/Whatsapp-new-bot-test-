// GOD VOIP MD — SASA DEV YouTube MP4 downloader
// Usage: .video <YouTube URL>
// API key must be configured as SASA_DEV_API_KEY in the runtime environment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { getPluginSessionKey } from '../lib/plugin-session.js';

const BASE = 'https://sasa-dev-api.xyz';
const API_KEY = process.env.SASA_DEV_API_KEY || '';
const TTL = 15 * 60 * 1000;
const MAX_BYTES = 200 * 1024 * 1024;
const sessions = new Map();
let seq = 0;

const clean = (v, n = 160) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const sessionKey = c => getPluginSessionKey(c);
const safeUrl = value => { try { const u = new URL(String(value || '')); return u.protocol === 'https:' ? u : null; } catch { return null; } };
function set(c, data) {
  const key = sessionKey(c);
  sessions.set(key, { ...data, id: ++seq, at: Date.now(), promptId: null, busy: false });
  if (sessions.size > 300) for (const [k, v] of sessions) if (Date.now() - v.at > TTL) sessions.delete(k);
  return sessions.get(key);
}
function get(c) {
  const key = sessionKey(c), s = sessions.get(key);
  if (!s || Date.now() - s.at > TTL) { sessions.delete(key); return null; }
  s.at = Date.now(); return s;
}
function contextInfo(message) {
  let m = message || {};
  for (let i = 0; i < 8 && m; i++) {
    const info = m.extendedTextMessage?.contextInfo || m.listResponseMessage?.contextInfo ||
      m.interactiveResponseMessage?.contextInfo || m.buttonsResponseMessage?.contextInfo || {};
    if (info.stanzaId) return info;
    m = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.documentWithCaptionMessage?.message;
  }
  return {};
}
function nativeRows(s, rows, section, button) {
  return [{ text: button, sections: [{ title: section, rows: rows.map((r, i) => ({
    id: 'video:' + s.id + ':' + (i + 1),
    title: clean(r.short || ('Option ' + (i + 1)), 24),
    description: clean(r.full || r.description || '', 72)
  })) }] }];
}
async function sendMenu(c, s, body, rows, section, button) {
  const sent = await c.sock.sendMessage(c.jid, {
    text: body, footer: '✦ GOD VOIP MD',
    nativeFlow: nativeRows(s, rows, section, button)
  }, { quoted: c.m });
  const current = get(c);
  if (current?.id === s.id) current.promptId = sent?.key?.id || null;
  return sent;
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function requestApi(url, quality, onRetry = async () => {}) {
  if (!API_KEY) throw new Error('SASA_DEV_API_KEY secret එක configure කරලා නැහැ.');
  // Keep the exact same URL + quality parameters while SASA finishes its
  // asynchronous conversion. Their API explicitly asks clients to retry ~15s later.
  const endpoint = new URL('/api/yt/mp4-dl', BASE);
  endpoint.searchParams.set('apikey', API_KEY);
  endpoint.searchParams.set('url', url);
  endpoint.searchParams.set('quality', quality);
  endpoint.searchParams.set('raw', '0');
  const maxAttempts = 8;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response, raw, data;
    try {
      response = await fetch(endpoint, {
        headers: { accept: 'application/json', 'user-agent': 'GOD-VOIP-MD/1.0' },
        signal: AbortSignal.timeout(60000),
        redirect: 'follow'
      });
      raw = await response.text();
      try { data = JSON.parse(raw); }
      catch {
        if (response.ok) throw new Error('SASA API එකෙන් JSON response එකක් ලැබුණේ නැහැ.');
        throw new Error('API HTTP ' + response.status);
      }
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      const msg = clean(error?.message || '', 220);
      if (/Still converting|retry the same request|conversion in progress/i.test(msg)) {
        await onRetry(attempt, maxAttempts);
        await wait(15000);
        continue;
      }
      throw error;
    }

    const apiMessage = clean(data?.message || data?.error || data?.note || '', 220);
    const stillConverting = /still converting|retry the same request|conversion (?:is )?in progress|please retry.*15/i.test(apiMessage);
    if (stillConverting || [202, 425, 429, 503].includes(response.status) && !data?.result?.download) {
      if (attempt === maxAttempts) throw new Error('SASA conversion තවම අවසන් නැහැ. ටික වේලාවකට පසු .video command එක නැවත උත්සාහ කරන්න.');
      await onRetry(attempt, maxAttempts);
      await wait(15000);
      continue;
    }
    if (!response.ok || data?.status !== true) {
      throw new Error(apiMessage || ('API HTTP ' + response.status));
    }
    const result = data.result || {};
    const download = safeUrl(result.download);
    if (!download) throw new Error('API response එකේ valid result.download link එකක් නැහැ.');
    return {
      title: clean(result.title || 'YouTube Video', 180),
      author: clean(result.author || 'Unknown', 80),
      quality: clean(result.quality || quality + 'p', 16),
      format: 'mp4',
      download: download.toString(),
      videoId: clean(result.videoId || '', 32)
    };
  }
  throw new Error('SASA conversion failed after retry attempts.');
}
async function downloadFile(url) {
  const response = await fetch(url, { headers: { accept: 'video/mp4,application/octet-stream,*/*', 'user-agent': 'Mozilla/5.0 GOD-VOIP-MD' }, redirect: 'follow', signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error('Video host HTTP ' + response.status);
  const final = safeUrl(response.url || url);
  if (!final) throw new Error('Unsafe download redirect blocked.');
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('application/json')) throw new Error('Download host returned a webpage/API response instead of MP4.');
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) throw new Error('Video exceeds the 200 MB limit.');
  if (!response.body) throw new Error('Empty video response.');
  const chunks = []; let total = 0;
  for await (const chunk of response.body) { const b = Buffer.from(chunk); total += b.length; if (total > MAX_BYTES) throw new Error('Video exceeds the 200 MB limit.'); chunks.push(b); }
  const buffer = Buffer.concat(chunks, total);
  if (buffer.length < 12 || buffer.toString('ascii', 4, 8) !== 'ftyp') throw new Error('The download is not a valid MP4 file.');
  return buffer;
}
async function convertAudio(buffer, mode) {
  const ffmpeg = (await import('ffmpeg-static')).default;
  if (!ffmpeg) throw new Error('FFmpeg binary unavailable.');
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'godvoip-video-'));
  const input = path.join(dir, 'input.mp4'), output = path.join(dir, mode === 'ptt' ? 'audio.ogg' : 'audio.mp3');
  try {
    await fs.promises.writeFile(input, buffer);
    await new Promise((resolve, reject) => {
      const args = mode === 'ptt'
        ? ['-y','-v','error','-i',input,'-vn','-c:a','libopus','-b:a','64k','-ar','48000','-ac','1','-application','voip',output]
        : ['-y','-v','error','-i',input,'-vn','-c:a','libmp3lame','-b:a','192k',output];
      const child = spawn(ffmpeg, args, { stdio: ['ignore','ignore','pipe'] });
      let err = ''; child.stderr.on('data', d => { err += d.toString(); if (err.length > 3000) err = err.slice(-3000); });
      child.on('error', reject); child.on('close', code => code === 0 ? resolve() : reject(new Error('FFmpeg failed: ' + err.slice(-500))));
    });
    return await fs.promises.readFile(output);
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
async function deliver(c, s, format) {
  await c.reply('⏳ *' + s.title + '*\nDownloading ' + s.quality + '…');
  const buffer = await downloadFile(s.download);
  const name = (clean(s.title, 90).replace(/[\\/:*?"<>|]/g, '_') || 'youtube-video');
  const caption = '🎬 *' + s.title + '*\n👤 ' + s.author + '\n🎥 ' + s.quality + '\n💾 ' + (buffer.length / 1048576).toFixed(1) + ' MB\n✦ GOD VOIP MD';
  if (format === 'video') await c.sock.sendMessage(c.jid, { video: buffer, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: c.m });
  else if (format === 'document') await c.sock.sendMessage(c.jid, { document: buffer, mimetype: 'video/mp4', fileName: name + '.mp4', caption }, { quoted: c.m });
  else {
    const audio = await convertAudio(buffer, format === 'ptt' ? 'ptt' : 'mp3');
    if (format === 'ptt') await c.sock.sendMessage(c.jid, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: c.m });
    else await c.sock.sendMessage(c.jid, { audio, mimetype: 'audio/mpeg', fileName: name + '.mp3', ptt: false }, { quoted: c.m });
  }
  try { await c.sock.sendMessage(c.jid, { react: { text: '✅', key: c.m.key } }); } catch {}
}

export default {
  name: 'video',
  aliases: ['ytvideo', 'ytmp4'],
  desc: 'Download YouTube MP4 and convert to audio / voice note / document',
  category: 'download',
  ownerOnly: false,
  async run(c) {
    const input = String(c.text || '').trim();
    if (!input) return c.reply('🎬 *YOUTUBE VIDEO DOWNLOADER*\n\nUsage: ' + c.prefix + 'video <YouTube URL>\n\nExample: ' + c.prefix + 'video https://youtu.be/Fz435NNMPiU');
    let u = safeUrl(input);
    if (!u || !/(^|\.)((youtube\.com)|(youtu\.be)|(youtube-nocookie\.com))$/i.test(u.hostname)) return c.reply('❌ Valid YouTube URL එකක් ලබාදෙන්න.');
    const s = set(c, { mode: 'quality', source: u.toString() });
    const rows = [360, 480, 720, 1080].map(q => ({ short: q + 'p', full: 'Download ' + q + 'p MP4 video' }));
    return sendMenu(c, s, '╭━━〔 🎬 YOUTUBE VIDEO 〕━━╮\n\n🔗 URL received successfully.\n\nSelect the video quality.\n\n⏳ Menu expires in 15 minutes\n✦ GOD VOIP MD', rows, 'VIDEO QUALITY', 'Select Quality');
  },
  async onMessage(c) {
    const s = get(c); if (!s) return false;
    const value = String(c.text || '').trim();
    const ctx = contextInfo(c.m?.message);
    if (ctx.stanzaId && s.promptId && ctx.stanzaId !== s.promptId) return false;
    const match = value.match(/^video:(\d+):(\d{1,2})$/);
    if (!match || Number(match[1]) !== s.id) return false;
    if (s.busy) return true;
    const index = Number(match[2]) - 1;
    sessions.set(sessionKey(c), { ...s, busy: true, at: Date.now() });
    try {
      if (s.mode === 'quality') {
        const quality = [360, 480, 720, 1080][index];
        if (!quality) { await c.reply('Invalid quality selection.'); return true; }
        const result = await requestApi(s.source, quality, async (attempt, max) => {\n          await c.reply('⏳ *SASA API conversion තවමත් සිදුවෙමින් පවතී.*\\n' + attempt + '/' + (max - 1) + ' retry — තවත් තත්පර 15කින් නැවත පරීක්ෂා කරනවා.');\n        });
        const next = set(c, { mode: 'format', ...result });
        const rows = [
          { short: '🎬 Video', full: 'Send as playable WhatsApp MP4 video' },
          { short: '📁 Document', full: 'Send original MP4 as a document attachment' },
          { short: '🎵 Audio', full: 'Extract and send MP3 audio' },
          { short: '🎙️ Voice Note', full: 'Extract and send as WhatsApp PTT voice note' }
        ];
        await sendMenu(c, next, '╭━━〔 📥 DOWNLOAD READY 〕━━╮\n\n*' + next.title + '*\n👤 ' + next.author + '\n🎥 *' + next.quality + '*\n\nSelect how to receive this media.', rows, 'DELIVERY FORMAT', 'Choose Format');
        return true;
      }
      if (s.mode === 'format') {
        const format = ['video','document','audio','ptt'][index];
        if (!format) { await c.reply('Invalid delivery format.'); return true; }
        await deliver(c, s, format);
        sessions.delete(sessionKey(c));
        return true;
      }
      return false;
    } catch (e) {
      console.error('[VIDEO]', e?.message || e);
      await c.reply('❌ *Video download failed*\n' + clean(e?.message || 'Unknown error', 240));
      sessions.delete(sessionKey(c));
      return true;
    }
  }
};
