// GOD VOIP MD — HD WhatsApp Status uploader
// Reply to an image/video with: .upstatus Your title here
import { downloadContentFromMessage } from '@rexxhayanasi/elaina-baileys';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// WhatsApp Status video cap is ~60s per part: split longer videos into
// 60s H.264/AAC parts (native resolution kept) and post them in order.
async function splitVideo(buffer, seconds) {
  const mod = await import('ffmpeg-static');
  const ffmpeg = mod.default || mod.path;
  if (!ffmpeg) throw new Error('FFmpeg unavailable for splitting long status video.');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zero-status-'));
  const input = path.join(dir, 'input.mp4');
  await fs.writeFile(input, buffer);
  const parts = [];
  try {
    for (let start = 0, i = 1; start < seconds; start += 60, i++) {
      const output = path.join(dir, 'part' + i + '.mp4');
      await new Promise((resolve, reject) => {
        const child = spawn(ffmpeg, ['-y', '-v', 'error', '-ss', String(start), '-i', input, '-t', '60',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output], { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        child.stderr.on('data', d => { err = (err + d.toString()).slice(-800); });
        child.once('error', reject);
        child.once('close', code => code === 0 ? resolve() : reject(new Error('Status video split failed: ' + err.slice(-200))));
      });
      parts.push(await fs.readFile(output));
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
      const chunks = media.type === 'video' && seconds > 60 ? await splitVideo(buffer, seconds) : [buffer];
      for (let i = 0; i < chunks.length; i++) {
        const partPayload = media.type === 'image'
          ? { image: chunks[i], mimetype: mime, ...caption }
          : { video: chunks[i], mimetype: 'video/mp4', gifPlayback: false, ...(chunks.length > 1 ? { caption: (title ? title + ' ' : '') + '(' + (i + 1) + '/' + chunks.length + ')' } : caption) };
        const sent = await sock.sendMessage('status@broadcast',
          { ...partPayload, contextInfo: { featureEligibilities: { canBeReshared: true } } },
          { broadcast: true, statusJidList: viewers });
        console.log('[UPSTATUS] Status part', i + 1, '/', chunks.length, 'sent to', viewers.length, 'viewers, id:', sent?.key?.id || '(none returned)');
      }
      await sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {});
      return reply('✅ *WhatsApp Status Uploaded*' + (title ? '\n📝 *Title:* ' + title : '') + '\n🖼️ *Type:* ' + (media.type === 'image' ? 'HD Photo' : 'HD Video') + '\n👥 *Audience:* ' + viewers.length + ' people' + '\n✦ Original media quality preserved where WhatsApp allows.');
    } catch (error) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      return reply('❌ *Status upload failed:* ' + String(error?.message || error).slice(0, 240));
    }
  }
};