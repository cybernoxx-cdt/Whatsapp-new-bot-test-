// GOD VOIP MD — HD WhatsApp Status uploader
// Reply to an image/video with: .upstatus Your title here
import { downloadContentFromMessage } from '@rexxhayanasi/elaina-baileys';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Status video: always re-encode to WhatsApp-safe HD H.264/AAC (max
// 1080x1920, CRF 18) with a real thumbnail + dimensions. Raw document
// videos (HEVC/TikTok exports) render black on the sender's own status.
// Longer than 60s splits into 60s parts posted in order.
async function prepareVideo(buffer, secondsHint) {
  const mod = await import('ffmpeg-static');
  const ffmpeg = mod.default || mod.path;
  if (!ffmpeg) throw new Error('FFmpeg unavailable for status video.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zero-status-'));
  const input = path.join(dir, 'input.media');
  await fs.writeFile(input, buffer);
  const run = (args) => new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', d => { err = (err + d.toString()).slice(-4000); });
    child.once('error', reject);
    child.once('close', code => resolve({ code, err }));
  });
  try {
    const probe = await run(['-i', input]);
    const durMatch = probe.err.match(/Duration: (\d+):(\d+):([\d.]+)/);
    const seconds = durMatch
      ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
      : Number(secondsHint || 0) || 60;
    const parts = [];
    for (let start = 0, i = 1; start < seconds; start += 60, i++) {
      const output = path.join(dir, 'part' + i + '.mp4');
      const thumbPath = path.join(dir, 'thumb' + i + '.jpg');
      const partSeconds = Math.min(60, seconds - start);
      const enc = await run(['-y', '-v', 'error', '-ss', String(start), '-i', input, '-t', '60',
        '-vf', "scale='min(1080,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
        '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-movflags', '+faststart', output]);
      if (enc.code !== 0) throw new Error('Status video encode failed: ' + enc.err.slice(-200));
      await run(['-y', '-v', 'error', '-ss', String(start + Math.min(1, partSeconds / 2)), '-i', input,
        '-frames:v', '1', '-vf', 'scale=270:-2', '-q:v', '5', thumbPath]);
      const info = await run(['-i', output]);
      const dim = info.err.match(/Video:.*? (\d{2,5})x(\d{2,5})/);
      parts.push({
        buffer: await fs.readFile(output),
        jpegThumbnail: await fs.readFile(thumbPath).catch(() => undefined),
        width: dim ? Number(dim[1]) : undefined,
        height: dim ? Number(dim[2]) : undefined,
        seconds: Math.round(partSeconds),
      });
    }
    return parts;
  } finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 10; i++) {
    const next = current.ephemeralMessage?.message || current.viewOnceMessageV2?.message || current.viewOnceMessage?.message || current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return current;
}
function getContext(message) {
  const inner = unwrap(message);
  for (const type of ['extendedTextMessage', 'imageMessage', 'videoMessage', 'documentMessage', 'audioMessage']) {
    const context = inner?.[type]?.contextInfo;
    if (context?.quotedMessage) return context;
  }
  return null;
}
function getMedia(message) {
  const inner = unwrap(message);
  if (inner.imageMessage) return { type: 'image', node: inner.imageMessage };
  if (inner.videoMessage) return { type: 'video', node: inner.videoMessage };
  if (inner.documentMessage) {
    const node = inner.documentMessage;
    const mime = String(node.mimetype || '').toLowerCase();
    // Documents use WhatsApp's document media key/type even when their MIME is image/* or video/*.
    if (mime.startsWith('image/')) return { type: 'image', downloadType: 'document', node };
    if (mime.startsWith('video/')) return { type: 'video', downloadType: 'document', node };
    return { type: 'document', node };
  }
  return null;
}
async function download(node, type) {
  if (!node?.url && !node?.directPath) throw new Error('Media download path not found.');
  const stream = await downloadContentFromMessage(node, type);
  const chunks = []; let total = 0;
  for await (const part of stream) {
    total += part.length;
    if (total > MAX_MEDIA_BYTES) throw new Error('The media file exceeds the 100 MB limit.');
    chunks.push(Buffer.from(part));
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new Error('The media file is empty.');
  return buffer;
}
const normalizePn = (jid) => {
  const value = String(jid || '').trim();
  if (!value.endsWith('@s.whatsapp.net')) return null;
  return value.split(':')[0].split('@')[0] + '@s.whatsapp.net';
};
// statusJidList IS the audience: omitted/empty = invisible. A fresh socket
// knows nobody, so harvest every PN we can prove: synced contacts plus all
// group participants' phoneNumber fields, always including our own JID.
async function getViewers(sock) {
  const own = normalizePn(sock.user?.id || sock.user?.phoneNumber);
  const jids = new Set(own ? [own] : []);
  const source = sock.contacts || sock.store?.contacts || {};
  const entries = source instanceof Map ? [...source.entries()] : Object.entries(source);
  for (const [jid, contact] of entries) {
    for (const candidate of [contact?.phoneNumber, contact?.id, contact?.jid, jid]) {
      const pn = normalizePn(candidate);
      if (pn) jids.add(pn);
    }
  }
  try {
    const groups = await sock.groupFetchAllParticipating();
    for (const group of Object.values(groups || {})) {
      for (const participant of group?.participants || []) {
        const pn = normalizePn(participant.phoneNumber || participant.id);
        if (pn) jids.add(pn);
      }
    }
  } catch (error) {
    console.warn('[UPSTATUS] Group participant harvest failed:', error?.message || error);
  }
  // Respect the account's real Status privacy list when it can be read:
  // whitelist = only those people, blacklist = everyone except those.
  try {
    const result = await sock.query({
      tag: 'iq', attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'status' },
      content: [{ tag: 'privacy', attrs: {} }]
    });
    const findList = (node) => {
      if (!node || typeof node !== 'object') return null;
      if (node.tag === 'list') return node;
      for (const child of node.content || []) { const found = findList(child); if (found) return found; }
      return null;
    };
    const list = findList(result);
    const type = list?.attrs?.type;
    const listed = new Set((list?.content || []).map(u => normalizePn(u.attrs?.jid)).filter(Boolean));
    if (type === 'whitelist' && listed.size) {
      for (const jid of [...jids]) if (jid !== own && !listed.has(jid)) jids.delete(jid);
      for (const jid of listed) jids.add(jid);
    } else if (type === 'blacklist') {
      for (const jid of listed) if (jid !== own) jids.delete(jid);
    }
    console.log('[UPSTATUS] Status privacy:', type || 'contacts', '| audience:', jids.size);
  } catch (error) {
    console.warn('[UPSTATUS] Status privacy query failed, using harvested audience:', error?.message || error);
  }
  return [...jids];
}
function titleFrom(args) {
  return (Array.isArray(args) ? args.join(' ') : String(args || '')).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
}
export default {
  name: 'upstatus', aliases: ['ups', 'statusup'],
  desc: 'Upload a replied photo/video to WhatsApp Status in original quality with a title',
  ownerOnly: true,
  async run(ctx) {
    const { sock, jid, m, args, reply, isOwner, isSudo } = ctx;
    if (!isOwner && !isSudo) return reply('❌ Owner only.');
    const context = getContext(m?.message);
    const media = context?.quotedMessage ? getMedia(context.quotedMessage) : null;
    if (!media) return reply('📤 *HD STATUS UPLOADER*\n\nReply to a photo/video and send the command with a title.\n\nExamples:\n.upstatus My New Photo\n.upstatus Night Vibes 🌙\n\nImage/video files sent as documents are also supported.');
    if (media.type === 'document') return reply('❌ This document is not an image/video. A PDF or other document cannot be uploaded as a photo/video status.');
    const title = titleFrom(args);
    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }).catch(() => {});
      const buffer = await download(media.node, media.downloadType || media.type);
      const mime = String(media.node.mimetype || (media.type === 'image' ? 'image/jpeg' : 'video/mp4'));
      const caption = title ? { caption: title } : {};
      const payload = media.type === 'image'
        ? { image: buffer, mimetype: mime, ...caption }
        : { video: buffer, mimetype: mime, gifPlayback: false, ...caption };
      const viewers = await getViewers(sock);
      if (viewers.length <= 1) {
        throw new Error('No Status audience found yet (no synced contacts or groups). Add the bot to a group or chat with contacts first, then try again.');
      }
      // Latest working method: status@broadcast + broadcast flag + explicit
      // PN statusJidList audience + reshare eligibility. A resolved send
      // without key.id is still a successful status post.
      const seconds = Number(media.node.seconds || 0);
      const parts = media.type === 'video'
        ? await prepareVideo(buffer, seconds)
        : [{ buffer }];
      // EMFILE guard: encrypting for a huge audience at once opens a
      // device-list file per recipient. Send in sequential audience
      // chunks of 120 (halving on EMFILE) so every viewer still gets it
      // without exhausting file descriptors.
      const sendToAudience = async (payload, audience) => {
        try {
          return await sock.sendMessage('status@broadcast',
            { ...payload, contextInfo: { featureEligibilities: { canBeReshared: true } } },
            { broadcast: true, statusJidList: audience });
        } catch (error) {
          if (/EMFILE|ENFILE|too many open files/i.test(error?.message || '') && audience.length > 10) {
            const half = Math.ceil(audience.length / 2);
            console.warn('[UPSTATUS] EMFILE with audience', audience.length, '- retrying in halves');
            await sendToAudience(payload, audience.slice(0, half));
            await new Promise(r => setTimeout(r, 1500));
            return sendToAudience(payload, audience.slice(half));
          }
          throw error;
        }
      };
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        const partPayload = media.type === 'image'
          ? { image: part.buffer, mimetype: mime, ...caption }
          : { video: part.buffer, mimetype: 'video/mp4', gifPlayback: false,
              jpegThumbnail: part.jpegThumbnail, width: part.width, height: part.height, seconds: part.seconds,
              ...(parts.length > 1 ? { caption: (title ? title + ' ' : '') + '(' + (i + 1) + '/' + parts.length + ')' } : caption) };
        for (let at = 0; at < viewers.length; at += 120) {
          const audience = viewers.slice(at, at + 120);
          const sent = await sendToAudience(partPayload, audience);
          console.log('[UPSTATUS] Status part', i + 1, '/', parts.length, 'audience chunk', at / 120 + 1, '(', audience.length, 'viewers ) id:', sent?.key?.id || '(none returned)');
          if (at + 120 < viewers.length) await new Promise(r => setTimeout(r, 1200));
        }
      }
      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {});
      return reply('✅ *WhatsApp Status Uploaded*' + (title ? '\n📝 *Title:* ' + title : '') + '\n🖼️ *Type:* ' + (media.type === 'image' ? 'HD Photo' : 'HD Video') + '\n👥 *Audience:* ' + viewers.length + ' people' + '\n✦ Original media quality preserved where WhatsApp allows.');
    } catch (error) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      return reply('❌ *Status upload failed:* ' + String(error?.message || error).slice(0, 240));
    }
  }
};