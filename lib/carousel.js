// Zero MD — shared carousel sender with native-list fallback.
// Verified against installed @rexxhayanasi/elaina-baileys 1.4.7:
// sock.sendMessage(jid, { text, footer, cards }) is prepared by
// prepareWAMessage (src/Utils/messages.js): each card needs a valid
// media header (image/video) or the whole send throws Boom 400
// ('Invalid media type for carousel card'). Card shape:
// { image: Buffer | { url }, caption, nativeFlow: [{ text, id }] }
// A card tap arrives as interactiveResponseMessage with
// nativeFlowResponseMessage.paramsJson.id — index.js extractCommandText
// already normalises that into ctx.text, so existing `yt:` / `cz:` id
// parsing works unchanged. Returns the sent message, or null when the
// carousel could not be sent (caller must fall back to a native list).
export async function sendCarousel(sock, jid, { body, footer, cards }, quoted) {
  if (!Array.isArray(cards) || !cards.length) return null;
  try {
    const sent = await sock.sendMessage(jid, { text: body, footer, cards }, quoted ? { quoted } : undefined);
    return sent || null;
  } catch (error) {
    console.warn('[CAROUSEL] Carousel send failed; caller falls back to list:', error?.message || error);
    return null;
  }
}

export function carouselCard({ image, caption, buttonText, buttonId }) {
  return { image, caption, nativeFlow: [{ text: buttonText, id: buttonId }] };
}
