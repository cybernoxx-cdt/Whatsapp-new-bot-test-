// .tdl — Telegram file download (ShaggyTech telegram/dl API).
//
// `.tdl <t.me URL>` fetches the post's file and sends it directly — no
// selection menu, no "downloading" messages. Success is a ✅ react only
// (the file + detail card is the reply); failures get a ❌ react + a short
// error box.
//
// API: GET https://free.shaggytech.online/api/proxy/v1/telegram/dl
//      ?url=<encoded t.me post URL>&api_key=<SHAGGY_API_KEY>
//   → { status, success, query, result: { channel, postId, postUrl,
//       fileName, downloadLink, details: { channelTitle, postTitle,
//       postExcerpt, channelBio, subscribers, pageUrl },
//       media: [...], warnings: [...] } }
//
// The file is sent in the form its bytes actually are (magic-byte
// detection, not the file name) — the 0.01s-video lesson: a JPEG must
// never be sent as a video, and an .mkv must never be sent as a playable
// video (WhatsApp cannot play it — it goes as a document). Images go as
// image, MP4/WebM as video, MP3/Ogg as audio, everything else as a
// document with the API's file name.
//
// Honesty note: the API sometimes resolves the file from the post's
// open-graph preview instead of the source file (it says so in
// result.warnings). When that happens the delivered file IS the preview /
// poster, not the original file — the card says so instead of pretending
// otherwise. A file over 120 MB is refused with a clear error (same
// limit as .video; the bot cannot hold a larger file in memory).

const API_BASE = 'https://free.shaggytech.online/api/proxy/v1/telegram';
const API_KEY = process.env.SHAGGY_API_KEY || process.env.SHAGGYTECH_API_KEY || '';
const MAX_BYTES = 120 * 1024 * 1024;

const clean = (v, max = 180) => String(v ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

const FOOTER = '© Powered By Zero MD\n▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱';

// --- Telegram post URL ------------------------------------------------
// Accepts https://t.me/<channel>/<postId> and https://telegram.me/…,
// with or without the scheme. A channel-only link (no post id) is not
// a file, so it is rejected with usage.
export function parseTelegramUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
  } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 't.me' && host !== 'telegram.me') return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  // Private channel/group links look like t.me/c/<chatId>/<postId> — the
  // `c/` segment means there is no public username, so the download
  // service (anonymous, public pages only) cannot read the post. Accept
  // the format so it is not rejected as an "invalid link", and flag it so
  // run() can explain that instead of calling the API and failing.
  if (parts[0] === 'c') {
    if (parts.length < 3) return null;
    if (!/^\d+$/.test(parts[1]) || !/^\d+$/.test(parts[2])) return null;
    return { channel: 'c/' + parts[1], postId: parts[2], url: 'https://t.me/c/' + parts[1] + '/' + parts[2], private: true };
  }
  const channel = parts[0];
  const postId = parts[1];
  if (!/^[A-Za-z0-9_]{3,}$/.test(channel)) return null;
  if (!/^\d+$/.test(postId)) return null;
  return { channel, postId, url: 'https://t.me/' + channel + '/' + postId };
}

// --- file kind from magic bytes (+ extension tiebreak for EBML) --------
const EXT_MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mkv: 'video/x-matroska', mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg',
  flac: 'audio/flac', wav: 'audio/wav', m4a: 'audio/mp4',
  pdf: 'application/pdf', zip: 'application/zip', rar: 'application/x-rar-compressed',
  '7z': 'application/x-7z-compressed', epub: 'application/epub+zip',
  apk: 'application/vnd.android.package-archive', txt: 'text/plain',
  srt: 'text/plain', ass: 'text/plain',
};
const extOf = (name) => String(name || '').split('.').pop()?.toLowerCase() || '';

export function detectFileKind(buffer, fileName) {
  if (!buffer || buffer.length < 4) return { kind: 'document', mimetype: 'application/octet-stream', ext: extOf(fileName) || 'bin' };
  const ascii = (o, n) => buffer.toString('ascii', o, o + n);
  const ext = extOf(fileName);
  // image
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: 'image', mimetype: 'image/jpeg', ext: 'jpg' };
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return { kind: 'image', mimetype: 'image/png', ext: 'png' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return { kind: 'image', mimetype: 'image/webp', ext: 'webp' };
  if (ascii(0, 4) === 'GIF8') return { kind: 'image', mimetype: 'image/gif', ext: 'gif' };
  // video
  if (buffer.length >= 8 && ascii(4, 4) === 'ftyp') return { kind: 'video', mimetype: 'video/mp4', ext: 'mp4' };
  // audio
  if (ascii(0, 3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)) return { kind: 'audio', mimetype: 'audio/mpeg', ext: 'mp3' };
  if (ascii(0, 4) === 'OggS') return { kind: 'audio', mimetype: 'audio/ogg', ext: 'ogg' };
  if (ascii(0, 4) === 'fLaC') return { kind: 'audio', mimetype: 'audio/flac', ext: 'flac' };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE') return { kind: 'audio', mimetype: 'audio/wav', ext: 'wav' };
  // EBML (WebM / MKV share the header) — the extension decides.
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    if (ext === 'mkv') return { kind: 'document', mimetype: 'video/x-matroska', ext: 'mkv' };
    if (ext === 'webm') return { kind: 'video', mimetype: 'video/webm', ext: 'webm' };
    return { kind: 'document', mimetype: 'video/x-matroska', ext: 'mkv' };
  }
  // document
  if (ascii(0, 4) === '%PDF') return { kind: 'document', mimetype: 'application/pdf', ext: 'pdf' };
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) return { kind: 'document', mimetype: 'application/zip', ext: 'zip' };
  return { kind: 'document', mimetype: EXT_MIME[ext] || 'application/octet-stream', ext: ext || 'bin' };
}

// File name for the send: the API's name, but with the extension fixed
// to what the bytes actually are (a mislabelled file is sent correctly).
export function sendFileName(apiName, detected) {
  const base = String(apiName || 'telegram_file').split('/').pop().replace(/[\u0000-\u001f\u007f]/g, '').trim() || 'telegram_file';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return (stem || 'telegram_file') + '.' + detected.ext;
}

// --- API ---------------------------------------------------------------
async function apiDl(postUrl) {
  if (!API_KEY) throw new Error('The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
  const url = new URL(API_BASE + '/dl');
  url.searchParams.set('url', postUrl);
  url.searchParams.set('api_key', API_KEY);
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'Zero-MD/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error('ShaggyTech API HTTP ' + response.status);
  const data = await response.json().catch(() => { throw new Error('The API did not return a valid JSON response.'); });
  if (data?.success === false || data?.status === false) {
    throw new Error(clean(data.message || data.error || 'API request failed', 220));
  }
  const result = data?.result;
  if (!result || typeof result !== 'object') throw new Error('The API returned no result for this link.');
  return result;
}

async function downloadFile(link) {
  let url;
  try { url = new URL(link); } catch { throw new Error('The API returned an invalid download link.'); }
  if (url.protocol !== 'https:') throw new Error('Unsafe media link blocked.');
  const response = await fetch(url, {
    headers: { accept: '*/*', 'user-agent': 'Mozilla/5.0 ZeroMD/1.0' },
    redirect: 'follow',
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok) throw new Error('Media host HTTP ' + response.status);
  if (new URL(response.url || link).protocol !== 'https:') throw new Error('Unsafe media redirect blocked.');
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html') || type.includes('json')) throw new Error('Media host returned a webpage instead of a file.');
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_BYTES) throw new Error('File exceeds the 120 MB limit.');
  if (!response.body) throw new Error('Empty media response.');
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const b = Buffer.from(chunk);
    total += b.length;
    if (total > MAX_BYTES) throw new Error('File exceeds the 120 MB limit.');
    chunks.push(b);
  }
  const buffer = Buffer.concat(chunks, total);
  if (buffer.length < 4) throw new Error('Downloaded file is invalid.');
  return buffer;
}

// --- detail card --------------------------------------------------------
function detailCard(result, detected, fileName) {
  const d = result.details || {};
  const lines = [
    '┌ *📥 TELEGRAM DL 📥* ┐', '',
    '┌ *FILE INFO* ┐',
    '📺 *Channel:* `' + clean(result.channel || d.channelTitle, 80) + '`',
    '🔢 *Post:* `' + clean(result.postId, 20) + '`',
    '📄 *File:* `' + clean(fileName, 90) + '`',
  ];
  const title = clean(d.postExcerpt || d.postTitle, 120);
  if (title) lines.push('🎬 *Title:* `' + title + '`');
  lines.push('🔗 *Source:* `' + clean(result.postUrl, 120) + '`');
  const warnings = Array.isArray(result.warnings) ? result.warnings : [];
  if (warnings.length) {
    lines.push('', '⚠️ *Preview only — the file was resolved from the post preview, not the source file.*');
  }
  lines.push('', FOOTER);
  return lines.join('\n');
}

async function react(ctx, emoji) {
  try { await ctx.sock.sendMessage(ctx.jid, { react: { text: emoji, key: ctx.m.key } }); } catch {}
}

function helpText(ctx) {
  return '📥 *Telegram DL*\n\n'
    + '`.tdl <Telegram post link>` — download the post file\n\n'
    + '*Example:*\n`' + ctx.prefix + 'tdl https://t.me/dinkamovieslk/198`\n\n'
    + '💡 _Image, video, audio and documents are sent in their own form._';
}

export default {
  name: 'tdl',
  aliases: ['telegramdl', 'tgdl'],
  category: 'download',
  ownerOnly: false,
  desc: 'Download a Telegram post file (image, video, audio or document)',
  async run(ctx) {
    const input = clean(ctx.text, 240);
    if (!input) return ctx.reply(helpText(ctx));
    const post = parseTelegramUrl(input);
    if (!post) return ctx.reply('❌ Please provide a valid Telegram post link.\n\n' + helpText(ctx));
    if (post.private) {
      return ctx.reply('🔒 *Private Telegram post*\n\nThis link is from a private channel/group (`t.me/c/…`). The download service can only read *public* Telegram posts, so this file cannot be fetched.\n\nUse a public channel link instead, like `https://t.me/dinkamovieslk/198`.');
    }
    // A private link needs no API key, so it is answered above. Only a
    // public link reaches the API, so the key is checked here.
    if (!API_KEY) return ctx.reply('⚠️ The SHAGGY_API_KEY GitHub Actions Secret is not configured.');
    try {
      await react(ctx, '⏳');
      const result = await apiDl(post.url);
      if (!result.downloadLink) throw new Error('No downloadable file found for this post.');
      const buffer = await downloadFile(result.downloadLink);
      const detected = detectFileKind(buffer, result.fileName);
      const fileName = sendFileName(result.fileName, detected);
      const caption = detailCard(result, detected, fileName);
      if (detected.kind === 'image') {
        await ctx.sock.sendMessage(ctx.jid, { image: buffer, mimetype: detected.mimetype, fileName, caption }, { quoted: ctx.m });
      } else if (detected.kind === 'video') {
        await ctx.sock.sendMessage(ctx.jid, { video: buffer, mimetype: detected.mimetype, fileName, caption }, { quoted: ctx.m });
      } else if (detected.kind === 'audio') {
        await ctx.sock.sendMessage(ctx.jid, { audio: buffer, mimetype: detected.mimetype, fileName, caption }, { quoted: ctx.m });
      } else {
        await ctx.sock.sendMessage(ctx.jid, { document: buffer, mimetype: detected.mimetype, fileName, caption }, { quoted: ctx.m });
      }
      await react(ctx, '✅');
    } catch (e) {
      console.error('[TDL]', e?.stack || e);
      await react(ctx, '❌');
      return ctx.reply('❌ *Telegram download failed*\n' + clean(e?.message || 'Unknown error', 220));
    }
  },
};
