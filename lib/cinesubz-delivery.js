// Shared CineSubz WhatsApp video delivery guard.
const MAX_WHATSAPP_FILE_BYTES = 2 * 1024 * 1024 * 1024;

export function parseCineSubzSize(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const text = String(value ?? '').trim();
  if (!text) return 0;
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(bytes?|b|kb|kib|mb|mib|gb|gib|tb|tib)?/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = (match[2] || 'bytes').toLowerCase();
  const powers = { b: 1, byte: 1, bytes: 1, kb: 1000, kib: 1024, mb: 1000 ** 2, mib: 1024 ** 2, gb: 1000 ** 3, gib: 1024 ** 3, tb: 1000 ** 4, tib: 1024 ** 4 };
  return amount * (powers[unit] || 1);
}

async function remoteSize(url) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const response = await fetch(url, {
        method,
        redirect: 'follow',
        headers: method === 'GET' ? { Range: 'bytes=0-0' } : {},
        signal: AbortSignal.timeout(10000)
      });
      const length = Number(response.headers.get('content-length') || 0);
      const range = response.headers.get('content-range') || '';
      if (method === 'GET') {
        try { await response.body?.cancel(); } catch {}
      }
      if (length > 0) return length;
      const total = Number(range.match(/\/(\d+)$/)?.[1] || 0);
      if (total > 0) return total;
      if (method === 'HEAD' && response.status === 405) continue;
      if (!response.ok && response.status !== 206) return 0;
    } catch {}
  }
  return 0;
}

export async function sendCineSubzVideo(sock, jid, quoted, media, fileName, caption) {
  const bytes = parseCineSubzSize(media?.size) || await remoteSize(media.url);
  if (bytes > MAX_WHATSAPP_FILE_BYTES) {
    await sock.sendMessage(jid, {
      text: '⚠️ File size too large. This video is over WhatsApp’s 2 GB upload limit.\n\nPlease select a smaller quality or a file under 2 GB.'
    }, { quoted });
    return { sent: false, tooLarge: true, bytes };
  }
  try {
    await sock.sendMessage(jid, {
      document: { url: media.url },
      mimetype: 'video/mp4',
      fileName,
      caption
    }, { quoted });
    return { sent: true, bytes };
  } catch (error) {
    console.error('[CINESUBZ VIDEO UPLOAD]', error?.stack || error);
    await sock.sendMessage(jid, {
      text: '⚠️ WhatsApp couldn’t upload this video right now. Please try again later or select another quality.'
    }, { quoted });
    return { sent: false, tooLarge: false, bytes, error };
  }
}
