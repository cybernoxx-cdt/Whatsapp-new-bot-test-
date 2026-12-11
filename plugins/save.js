// GOD VOIP MD — save a viewed WhatsApp status to the connected account inbox
import { downloadContentFromMessage } from '@rexxhayanasi/elaina-baileys';
function unwrap(message) {
  let current = message || {};
  for (let i = 0; i < 8; i++) {
    const next = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
      current.viewOnceMessageV2?.message || current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return current;
}
function contextOf(message) {
  const m = unwrap(message);
  return m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo || m.audioMessage?.contextInfo || m.documentMessage?.contextInfo || {};
}
function mediaOf(message) {
  const m = unwrap(message);
  for (const type of ['video', 'image', 'audio', 'document']) {
    if (m[type + 'Message']) return { type, node: m[type + 'Message'] };
  }
  return null;
}
async function toBuffer(node, type) {
  if (!node?.url && !node?.directPath) throw new Error('Status media download path එක හමු වුණේ නැහැ.');
  const stream = await downloadContentFromMessage(node, type);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > 150 * 1024 * 1024) throw new Error('Status එක 150 MB limit එක ඉක්මවා ඇත.');
    chunks.push(Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new Error('Status media එක හිස්.');
  return buffer;
}
function ownInbox(sock) {
  for (const value of [sock.user?.phoneNumber, sock.user?.id, sock.user?.jid].filter(Boolean)) {
    const digits = String(value).split('@')[0].split(':')[0].replace(/\D/g, '');
    if (digits.length >= 7) return digits + '@s.whatsapp.net';
  }
  return '';
}
export default {
  name: 'save',
  aliases: ['savestatus'],
  desc: 'Save a replied-to WhatsApp status to the bot inbox',
  ownerOnly: true,
  async run(ctx) {
    const context = contextOf(ctx.m?.message);
    const id = context.stanzaId;
    const status = id ? ctx.getCachedStatus?.(id) : null;
    let found = status ? mediaOf(status.message) : mediaOf(context.quotedMessage);
    if (!found && id) {
      const cached = ctx.getCachedMessage?.(id);
      if (cached) found = mediaOf(cached.message);
    }
    if (!found) return ctx.reply('Status video/photo එකට reply කරලා *.save* යවන්න. Bot එක status එක view කරලා තිබිය යුතුයි.');
    const inbox = ownInbox(ctx.sock);
    if (!inbox) return ctx.reply('❌ Bot connected number එක හඳුනාගන්න බැරි වුණා.');
    try {
      const buffer = await toBuffer(found.node, found.type);
      const mime = found.node.mimetype || (found.type === 'video' ? 'video/mp4' : found.type === 'image' ? 'image/jpeg' : 'application/octet-stream');
      const caption = '⬇️ *SAVED WHATSAPP STATUS*\n✦ *GOD VOIP MD*';
      let payload;
      if (found.type === 'video') payload = { video: buffer, mimetype: mime, caption };
      else if (found.type === 'image') payload = { image: buffer, mimetype: mime, caption };
      else if (found.type === 'audio') payload = { audio: buffer, mimetype: mime, ptt: false };
      else payload = { document: buffer, mimetype: mime, fileName: found.node.fileName || 'status-file', caption };
      await ctx.sock.sendMessage(inbox, payload);
      await ctx.reply('✅ Status එක bot connected number එකේ inbox එකට save කළා.');
    } catch (error) {
      await ctx.reply('❌ .save error: ' + String(error?.message || error).slice(0, 200));
    }
  }
};
