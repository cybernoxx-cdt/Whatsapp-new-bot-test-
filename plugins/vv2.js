// .vv2 — view-once recovery (alternate implementation, user-supplied).
//
// Ported from the CommonJS snippet Savendra pasted into ESM, the format
// this repo's plugins use. Recovers a replied-to view-once photo, video
// or voice note and re-sends it as normal media.
//
// Differences from the pasted snippet (all deliberate):
// - ESM imports from '@rexxhayanasi/elaina-baileys' (the Elaina fork this
//   bot runs on), the same imports plugins/vv.js uses.
// - `lib/vvCache` and `lib/lightweight_store` do NOT exist in this repo,
//   so those two steps are replaced by `getCachedMessage` — the repo's
//   own message cache (index.js MSG_CACHE), the same source .vv uses to
//   download from the ORIGINAL message, since WhatsApp strips the media
//   key from quoted copies. No new lib files were invented.
// - Plugin export shape matches plugins/vv.js: `export default` with
//   name/aliases/desc/category/ownerOnly/run({ sock, jid, m, reply,
//   getCachedMessage }).
// - ownerOnly: true, like .vv (view-once recovery is owner-only here).
// - Usage text says .vv2 (the snippet said .vv).
import { downloadContentFromMessage, downloadMediaMessage } from '@rexxhayanasi/elaina-baileys';

const MAX_BYTES = 64 * 1024 * 1024;

function unwrap(msg) {
  let cur = msg;
  for (let i = 0; i < 8 && cur; i++) {
    const inner = cur.viewOnceMessageV2?.message
      || cur.viewOnceMessageV2Extension?.message
      || cur.viewOnceMessage?.message
      || cur.ephemeralMessage?.message
      || cur.documentWithCaptionMessage?.message
      || cur.editedMessage?.message;
    if (!inner) break;
    cur = inner;
  }
  return cur || null;
}

function findMedia(content) {
  if (!content) return null;
  if (content.imageMessage) return { kind: 'image', node: content.imageMessage };
  if (content.videoMessage) return { kind: 'video', node: content.videoMessage };
  if (content.audioMessage) return { kind: 'audio', node: content.audioMessage };
  return null;
}

const num = (v) => (v && typeof v === 'object' && typeof v.toNumber === 'function' ? v.toNumber() : Number(v) || 0);

function buildPayload(kind, buffer, node = {}) {
  const caption = '👁️ *Recovered* ✅';
  if (kind === 'image') return { image: buffer, caption };
  if (kind === 'video') return { video: buffer, caption, mimetype: 'video/mp4' };
  return { audio: buffer, mimetype: node.mimetype || 'audio/mpeg', ptt: Boolean(node.ptt) };
}

function getContext(message) {
  // Same contextInfo lookup as plugins/vv.js, following view-once /
  // ephemeral wrappers first.
  let cur = message;
  for (let i = 0; i < 8 && cur; i++) {
    const inner = cur.viewOnceMessageV2?.message
      || cur.viewOnceMessageV2Extension?.message
      || cur.viewOnceMessage?.message
      || cur.ephemeralMessage?.message
      || cur.documentWithCaptionMessage?.message
      || cur.editedMessage?.message;
    if (!inner) break;
    cur = inner;
  }
  return cur?.extendedTextMessage?.contextInfo
    || cur?.imageMessage?.contextInfo
    || cur?.videoMessage?.contextInfo
    || cur?.audioMessage?.contextInfo
    || null;
}

export default {
  name: 'vv2',
  aliases: [],
  desc: 'Recover a view-once photo, video or voice note',
  category: 'tools',
  ownerOnly: true,

  async run({ sock, jid, m, reply, getCachedMessage }) {
    const chatId = jid;
    const q = { quoted: m };
    const say = (text) => sock.sendMessage(chatId, { text }, q);
    const react = (e) => sock.sendMessage(chatId, { react: { text: e, key: m.key } }).catch(() => {});

    const ci = getContext(m.message);
    if (!ci?.quotedMessage) return reply('📌 *Usage:* reply to a view-once photo, video or voice note with .vv2');

    const sources = [];
    // Fast path: the repo's own message cache (index.js MSG_CACHE) holds
    // the ORIGINAL message with its media key intact. Quoted copies have
    // the key stripped, so the original is always tried first.
    // (The pasted snippet used lib/vvCache + lib/lightweight_store here;
    // neither exists in this repo.)
    try {
      const cached = ci.stanzaId ? getCachedMessage?.(ci.stanzaId) : null;
      if (cached?.message) sources.push({ key: cached.key, content: unwrap(cached.message) });
    } catch (_) {}
    sources.push({ key: { remoteJid: chatId, id: ci.stanzaId, participant: ci.participant, fromMe: false }, content: unwrap(ci.quotedMessage) });

    const usable = sources.map((x) => ({ ...x, media: findMedia(x.content) })).filter((x) => x.media);
    if (!usable.length) return say('❌ *No photo, video or audio found in that message.*');
    const media = usable[0].media;
    if (num(media.node.fileLength) > MAX_BYTES) return say('❌ *Media too big (max 64 MB).*');

    await react('⏳');
    let buffer = null;
    for (const src of usable) {
      const msg = { key: src.key, message: src.content };
      try {
        buffer = await downloadMediaMessage(msg, 'buffer', {}, { reuploadRequest: (message) => sock.updateMediaMessage(message) });
      } catch (_) {
        try { buffer = await downloadMediaMessage(msg, 'buffer', {}); } catch (_) {}
        if ((!buffer || !buffer.length) && typeof downloadContentFromMessage === 'function') {
          try {
            const chunks = [];
            for await (const c of await downloadContentFromMessage(src.media.node, src.media.kind)) chunks.push(c);
            buffer = Buffer.concat(chunks);
          } catch (_) {}
        }
      }
      if (buffer && buffer.length) break;
    }

    if (!buffer || !buffer.length) {
      await react('❌');
      return say('❌ *Could not download this media (expired or already opened).*');
    }

    await sock.sendMessage(chatId, buildPayload(media.kind, buffer, media.node), q);
    await react('✅');
  }
};
