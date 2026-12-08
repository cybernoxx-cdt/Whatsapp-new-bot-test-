// Shared CineSubz WhatsApp video delivery guard.
import sharp from 'sharp';

const FALLBACK_THUMBNAIL = 'https://whiteshadow-uploader.vercel.app/files/ntqf.jpg';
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

async function makeDocumentThumbnail(posterUrl) {
  const candidates = [posterUrl, FALLBACK_THUMBNAIL].filter((value, index, list) =>
    typeof value === 'string' && /^https:\/\//i.test(value) && list.indexOf(value) === index
  );
  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*' },
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok || !(response.headers.get('content-type') || '').startsWith('image/')) continue;
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 8 * 1024 * 1024) continue;
      return await sharp(bytes, { failOn: 'none' })
        .rotate()
        .resize({ width: 300, height: 300, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 65, mozjpeg: true })
        .toBuffer();
    } catch (error) {
      console.warn('[CINESUBZ THUMBNAIL]', error?.message || error);
    }
  }
  return undefined;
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
      const total = Number(range.match(/\/(\d+)$/)?.[1] || 0);
      if (total > 0) return total;
      if (length > 0) return length;
      if (method === 'HEAD' && response.status === 405) continue;
      if (!response.ok && response.status !== 206) return 0;
    } catch {}
  }
  return 0;
}

export async function sendCineSubzVideo(sock, jid, quoted, media, fileName, caption, posterUrl = '') {
  const bytes = parseCineSubzSize(media?.size) || await remoteSize(media.url);
  if (bytes > MAX_WHATSAPP_FILE_BYTES) {
    await sock.sendMessage(jid, {
      text: '⚠️ File size too large. This video is over WhatsApp’s 2 GB upload limit.\n\nPlease select a smaller quality or a file under 2 GB.'
    }, { quoted });
    return { sent: false, tooLarge: true, bytes };
  }
  try {
    const jpegThumbnail = await makeDocumentThumbnail(posterUrl || media?.posterUrl || media?.thumbnail || media?.image || '');
    await sock.sendMessage(jid, {
      document: { url: media.url },
      mimetype: 'video/mp4',
      fileName,
      ...(jpegThumbnail ? { jpegThumbnail } : {}),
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
