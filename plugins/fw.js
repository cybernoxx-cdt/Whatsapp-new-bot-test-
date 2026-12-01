// GOD VOIP MD — fast message forwarder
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
function quotedContext(message) {
  const m = unwrap(message);
  return m.extendedTextMessage?.contextInfo || m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo || m.audioMessage?.contextInfo ||
    m.documentMessage?.contextInfo || m.stickerMessage?.contextInfo || {};
}
function destination(value) {
  const raw = String(value || '').trim();
  if (/^\d{5,20}$/.test(raw)) return raw + '@s.whatsapp.net';
  if (/^\d{5,20}@(s\.whatsapp\.net|g\.us)$/.test(raw)) return raw;
  return '';
}
export default {
  name: 'fw',
  aliases: ['forward', 'fo'],
  desc: 'Forward a replied message to a number or group',
  ownerOnly: true,
  async run(ctx) {
    const to = destination(ctx.args?.[0]);
    if (!to) return ctx.reply('Usage: *.fw 947XXXXXXXXX*\nReply to a message and provide a phone number or group JID.');
    const context = quotedContext(ctx.m?.message);
    if (!context.stanzaId) return ctx.reply('Forward කරන්න ඕන message එකට reply කරලා *.fw 947XXXXXXXXX* යවන්න.');
    const original = ctx.getCachedMessage?.(context.stanzaId);
    const source = original?.message ? original : (context.quotedMessage ? {
      key: { remoteJid: context.remoteJid || ctx.jid, id: context.stanzaId, participant: context.participant },
      message: context.quotedMessage
    } : null);
    if (!source) return ctx.reply('Original message cache එකේ නැහැ. Message එක නැවත receive කරලා try කරන්න.');
    try {
      if (typeof ctx.sock.copyNForward === 'function') await ctx.sock.copyNForward(to, source, true);
      else await ctx.sock.sendMessage(to, source.message);
      await ctx.reply('✅ Forwarded successfully.');
    } catch (error) {
      await ctx.reply('❌ Forward failed: ' + String(error?.message || error).slice(0, 180));
    }
  }
};
