// GOD VOIP MD — SHAVIYA-XMD based message forwarder
import { randomBytes } from 'node:crypto';

const genMsgId = () => randomBytes(10).toString('hex').toUpperCase();

function stripNulls(value) {
  if (Array.isArray(value)) return value.map(stripNulls).filter(v => v !== null && v !== undefined);
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === null || item === undefined) continue;
      clean[key] = stripNulls(item);
    }
    return clean;
  }
  return value;
}

function unwrap(message) {
  let current = message;
  for (let i = 0; current && i < 10; i++) {
    const next = current.ephemeralMessage?.message ||
      current.viewOnceMessageV2?.message ||
      current.viewOnceMessage?.message ||
      current.documentWithCaptionMessage?.message;
    if (!next) break;
    current = next;
  }
  return current || {};
}

function getQuoted(message) {
  const inner = unwrap(message);
  const types = [
    'extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage',
    'documentMessage', 'stickerMessage', 'buttonsResponseMessage',
    'templateButtonReplyMessage', 'listResponseMessage'
  ];
  for (const type of types) {
    const context = inner?.[type]?.contextInfo;
    if (context?.quotedMessage) return context;
  }
  // Handle wrappers that contain a context-bearing message deeper inside.
  for (const value of Object.values(inner)) {
    if (value && typeof value === 'object' && value.message) {
      const nested = getQuoted(value.message);
      if (nested?.quotedMessage) return nested;
    }
  }
  return null;
}

function parseTargets(raw, currentJid) {
  if (!raw) return [currentJid];
  return [...new Set(String(raw).split(',').map(value => {
    let jid = value.trim();
    if (/^\d{5,20}$/.test(jid)) jid += '@s.whatsapp.net';
    return jid;
  }).filter(jid =>
    /^\d{5,20}@s\.whatsapp\.net$/.test(jid) ||
    /^\d{5,25}-\d{5,25}@g\.us$/.test(jid) ||
    /^\d{5,25}@g\.us$/.test(jid)
  ))].slice(0, 20);
}

export default {
  name: 'forward',
  aliases: ['fw', 'fo'],
  desc: 'Forward a replied message to one or more WhatsApp JIDs',
  ownerOnly: true,

  async run({ sock, jid, m, args, reply, isOwner, isSudo }) {
    if (!isOwner && !isSudo) return reply('❌ Owner only.');

    const context = getQuoted(m?.message);
    if (!context?.quotedMessage) {
      return reply(
        '📤 *Forward Usage*\n\n' +
        'Reply to the message you want to forward and send the command.\n\n' +
        '• Current chat: *.forward*\n' +
        '• Single JID: *.fw 947XXXXXXXXX*\n' +
        '• Group JID: *.fo 120363...@g.us*\n' +
        '• Multiple JIDs: *.forward jid1,jid2*'
      );
    }

    const rawTargets = Array.isArray(args) ? args.join(' ') : String(args || '');
    const targets = parseTargets(rawTargets, jid);
    if (!targets.length) return reply('❌ Give a valid phone number/JID.');
    if (targets.length > 1 && targets.length === 20 && rawTargets.split(',').length > 20) {
      // Explicitly cap fan-out to avoid accidental mass forwarding.
    }

    try {
      await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } }).catch(() => {});
      let quoted = context.quotedMessage;
      quoted = unwrap(quoted);
      let clone = stripNulls(JSON.parse(JSON.stringify(quoted)));
      let type = Object.keys(clone || {}).find(key => clone[key] !== undefined && clone[key] !== null);
      if (!type) throw new Error('Could not identify the quoted message type.');

      if (type === 'conversation') {
        clone = { extendedTextMessage: { text: String(clone.conversation || '') } };
        type = 'extendedTextMessage';
      }

      const content = clone[type];
      if (content && typeof content === 'object' && content.contextInfo) {
        delete content.contextInfo.forwardingScore;
        delete content.contextInfo.isForwarded;
      }

      let success = 0;
      const failures = [];
      for (const target of targets) {
        try {
          await sock.relayMessage(target, clone, { messageId: genMsgId() });
          success++;
        } catch (error) {
          failures.push({ target, error: error?.message || String(error) });
        }
      }

      await sock.sendMessage(jid, { react: { text: success ? '✅' : '❌', key: m.key } }).catch(() => {});
      if (success === targets.length) {
        return reply(`✅ *Forward complete*\n📤 Success: ${success}/${targets.length}`);
      }
      return reply(
        `⚠️ *Forward result*\n📤 Success: ${success}/${targets.length}\n❌ Failed: ${failures.length}` +
        (failures[0]?.error ? `\n_Error: ${String(failures[0].error).slice(0, 160)}_` : '')
      );
    } catch (error) {
      await sock.sendMessage(jid, { react: { text: '❌', key: m.key } }).catch(() => {});
      return reply('❌ Forward failed: ' + String(error?.message || error).slice(0, 200));
    }
  }
};
