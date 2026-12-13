// .vv — view-once recovery + automatic view-once forwarding to the owner inbox.
//
// HOW VIEW-ONCE WORKS (Dec 2026, verified against Elaina 1.4.7 source):
// A view-once message arrives wrapped in viewOnceMessage / viewOnceMessageV2 /
// viewOnceMessageV2Extension (possibly inside ephemeralMessage). The inner
// media node carries mediaKey + directPath + url, and it can be downloaded
// with downloadContentFromMessage — BUT ONLY IF the content actually arrived.
// Since WhatsApp's Nov 2026 change, view-once content is NOT fanned out to
// web-class linked devices: the socket only gets an empty envelope
// (key.isViewOnce, no message field) and Elaina ACKs/drops the
// view_once_unavailable_fanout (src/Socket/messages-recv.js). This bot
// connects as ['Ubuntu','Chrome'] (web-class), so withheld view-once media
// can never be recovered by code — the account must be re-paired as an
// Android device (Browsers.android) for WhatsApp to deliver it. The code
// below handles everything that DOES arrive, and reports withheld ones
// clearly instead of failing silently.
//
// Message cache lives in index.js (MSG_CACHE) and is passed in as
// getCachedMessage — do not keep a second copy here. The cache matters:
// WhatsApp strips url/mediaKey/directPath from QUOTED copies, so .vv must
// download from the ORIGINAL message the bot received while online.
import { downloadContentFromMessage, downloadMediaMessage } from '@rexxhayanasi/elaina-baileys';
import pino from 'pino';
import { unwrapMessage, containsViewOnce } from '../lib/unwrap.js';

const logger = pino({ level: 'silent' });

const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'];
const MAX_VV_BYTES = 150 * 1024 * 1024;
const MAX_AUTO_BYTES = 64 * 1024 * 1024;
const WITHHELD_NOTICE_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_CONCURRENT_AUTO = 4;

const WITHHELD_HINT = 'WhatsApp stopped sending view-once content to web-class linked devices in Nov 2026, so this bot never received the media (empty media key). To receive view-once media, re-pair the bot as an Android device (Browsers.android) and restart.';

function findMedia(message) {
    const inner = unwrapMessage(message);
    const type = MEDIA_TYPES.find(key => inner?.[key]);
    return type ? { inner, type, content: inner[type] } : null;
}

function hasUsableMediaKey(content) {
    const key = content?.mediaKey;
    if (!key) return false;
    if (typeof key === 'string') return key.length > 0;
    return typeof key.length === 'number' ? key.length > 0 : true;
}

function getContext(message) {
    const inner = unwrapMessage(message);
    return inner.extendedTextMessage?.contextInfo ||
        inner.imageMessage?.contextInfo ||
        inner.videoMessage?.contextInfo ||
        inner.audioMessage?.contextInfo ||
        inner.documentMessage?.contextInfo ||
        inner.stickerMessage?.contextInfo ||
        null;
}

async function streamBuffer(content, kind, maxBytes) {
    const stream = await downloadContentFromMessage(content, kind);
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        total += chunk.length;
        if (total > maxBytes) throw new Error(`Media exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`);
        chunks.push(Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    if (!buffer.length) throw new Error('Downloaded media is empty.');
    return buffer;
}

// Download the media of a view-once (or normal) message. Prefers the cached
// ORIGINAL message — quoted copies have their media key stripped.
async function downloadQuotedMedia(sock, quotedMessage, cachedMessage, maxBytes, chatJid = '', quotedId = '') {
    const source = cachedMessage?.message || quotedMessage;
    const found = findMedia(source) || findMedia(quotedMessage);
    if (!found) throw new Error('No supported media found in that message.');
    const kind = found.type.replace('Message', '');

    if (!hasUsableMediaKey(found.content) && !found.content?.url && !found.content?.directPath) {
        throw new Error('This view-once media has no download key. ' + WITHHELD_HINT);
    }

    try {
        return { ...found, buffer: await streamBuffer(found.content, kind, maxBytes) };
    } catch (firstError) {
        // Retry through Baileys' message-level downloader, which can request
        // a fresh media URL (re-upload) when the stored directPath expired.
        const key = cachedMessage?.key || {
            remoteJid: chatJid || '',
            id: quotedId || '',
            fromMe: false,
        };
        const target = cachedMessage || { key, message: quotedMessage };
        try {
            const buffer = await downloadMediaMessage(target, 'buffer', {}, {
                logger,
                reuploadRequest: message => sock.updateMediaMessage(message),
            });
            if (!buffer?.length) throw new Error('Downloaded media is empty.');
            return { ...found, buffer: Buffer.from(buffer) };
        } catch (retryError) {
            const reason = retryError?.message || firstError?.message || 'unknown error';
            if (/empty media key|derive/i.test(reason)) {
                throw new Error('Media download failed (empty media key). ' + WITHHELD_HINT);
            }
            throw new Error(`Media download failed: ${reason}. The original may have expired or already been opened — ask the sender to resend it, then reply with .vv.`);
        }
    }
}

function buildPayload(found, buffer, caption) {
    const content = found.content;
    switch (found.type) {
        case 'imageMessage':
            return { image: buffer, caption };
        case 'videoMessage':
            return { video: buffer, caption, mimetype: content.mimetype || 'video/mp4', gifPlayback: !!content.gifPlayback };
        case 'audioMessage':
            return { audio: buffer, mimetype: content.mimetype || 'audio/ogg; codecs=opus', ptt: !!content.ptt };
        case 'stickerMessage':
            return { sticker: buffer };
        default:
            return { document: buffer, mimetype: content.mimetype || 'application/octet-stream', fileName: content.fileName || 'media-file', caption };
    }
}

function jidNumber(jid) {
    return String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
}

function senderJidOf(m, sock) {
    const key = m.key || {};
    if (key.fromMe) return sock.user?.phoneNumber || sock.user?.id || '';
    if (String(key.remoteJid || '').endsWith('@g.us')) {
        return key.participantAlt || key.participant || m.participantAlt || m.participant || '';
    }
    return key.remoteJidAlt || key.remoteJid || '';
}

async function chatLabel(sock, m) {
    const remoteJid = m.key?.remoteJid || '';
    if (!remoteJid.endsWith('@g.us')) return 'Private chat';
    try {
        const subject = (await sock.groupMetadata(remoteJid))?.subject;
        if (subject) return 'Group: ' + subject;
    } catch {}
    return 'Group: ' + remoteJid.split('@')[0];
}

function formatTime(date = new Date()) {
    return date.toLocaleString('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'medium' });
}

// ---- automatic view-once forwarding -------------------------------------
const forwardedIds = new Set();
let activeAutoForwards = 0;
let lastWithheldNoticeAt = 0;
let withheldSinceNotice = 0;

function markForwarded(id) {
    if (!id) return;
    forwardedIds.add(id);
    if (forwardedIds.size > 1000) forwardedIds.delete(forwardedIds.values().next().value);
}

async function onViewOnce(sock, m, ownerInbox) {
    if (!m?.message || !ownerInbox) return;
    const remoteJid = m.key?.remoteJid || '';
    if (!remoteJid || remoteJid === 'status@broadcast') return;
    // Never forward into the inbox a message that is already there.
    if (remoteJid === ownerInbox) return;
    // The owner already has anything they sent themselves in a DM; only
    // forward owner-sent view-once messages when they were sent in a group.
    if (m.key?.fromMe === true && !remoteJid.endsWith('@g.us')) return;
    if (!containsViewOnce(m.message)) return;
    const id = m.key?.id;
    if (id && forwardedIds.has(id)) return;
    if (activeAutoForwards >= MAX_CONCURRENT_AUTO) {
        console.log('[VV] Auto-forward skipped (busy):', id);
        return;
    }
    markForwarded(id);
    activeAutoForwards++;
    try {
        const found = findMedia(m.message);
        const sender = senderJidOf(m, sock);
        const senderNumber = jidNumber(sender);
        const header = '👁️ *VIEW-ONCE RECEIVED*\n\n' +
            '👤 *Sender:* ' + (m.pushName || 'Unknown') + (senderNumber ? ' (+' + senderNumber + ')' : '') + '\n' +
            '💬 *Chat:* ' + (await chatLabel(sock, m)) + '\n' +
            '🕒 *Received:* ' + formatTime() + '\n' +
            '✦ Zero MD';
        if (!found) {
            // View-once text (V2Extension wrapping a text message).
            const inner = unwrapMessage(m.message);
            const text = inner.extendedTextMessage?.text || inner.conversation || '';
            if (!text) return;
            await sock.sendMessage(ownerInbox, { text: header + '\n\n💬 *Content:*\n' + text });
            return;
        }
        if (!hasUsableMediaKey(found.content) && !found.content?.url && !found.content?.directPath) {
            console.log('[VV] Auto-forward skipped (no media key — withheld view-once):', id);
            return;
        }
        let downloaded;
        try {
            downloaded = await downloadQuotedMedia(sock, m.message, m, MAX_AUTO_BYTES, remoteJid, id);
        } catch (error) {
            console.log('[VV] Auto-forward download failed:', error?.message || error);
            return;
        }
        const caption = header + (downloaded.content.caption ? '\n\n📝 *Caption:* ' + downloaded.content.caption : '');
        await sock.sendMessage(ownerInbox, buildPayload(downloaded, downloaded.buffer, caption));
    } finally {
        activeAutoForwards--;
    }
}

async function onViewOnceWithheld(sock, m, ownerInbox) {
    // WhatsApp only sends an empty envelope (key.isViewOnce, no message).
    // Log it, and tell the owner at most once per 30 minutes.
    withheldSinceNotice++;
    console.log(`[VV] View-once withheld by WhatsApp (web-class device, no content delivered): ${m?.key?.id || ''} from ${m?.key?.remoteJid || ''}`);
    const now = Date.now();
    if (!ownerInbox || now - lastWithheldNoticeAt < WITHHELD_NOTICE_COOLDOWN_MS) return;
    lastWithheldNoticeAt = now;
    const count = withheldSinceNotice;
    withheldSinceNotice = 0;
    try {
        await sock.sendMessage(ownerInbox, {
            text: '👁️ *VIEW-ONCE WITHHELD*\n\n' +
                (count > 1 ? `${count} view-once messages arrived but ` : 'A view-once message arrived but ') +
                'WhatsApp did not deliver the content to this bot.\n\n' + WITHHELD_HINT + '\n\n✦ Zero MD',
        });
    } catch (error) {
        console.log('[VV] Withheld notice failed:', error?.message || error);
    }
}

export default {
    name: 'vv',
    aliases: ['viewonce', 'vo', 'retrieve'],
    desc: 'Recover a replied-to view-once message as normal media (auto-forwards incoming view-once to the owner inbox)',
    ownerOnly: true,

    async run({ sock, jid, m, reply, getCachedMessage }) {
        const context = getContext(m.message);
        if (!context?.quotedMessage) return reply('Reply to a view-once (or any media) message and send .vv');
        const stanzaId = context.stanzaId;
        const cached = stanzaId ? getCachedMessage?.(stanzaId) : null;
        const quoted = cached?.message || context.quotedMessage;

        if (!cached) {
            const q = findMedia(context.quotedMessage);
            if (q && !hasUsableMediaKey(q.content) && !q.content?.url && !q.content?.directPath) {
                return reply('⚠️ This view-once media was not received with a download key.\n\n' + WITHHELD_HINT);
            }
        }

        try {
            const found = await downloadQuotedMedia(sock, quoted, cached, MAX_VV_BYTES, jid, stanzaId);
            const caption = found.content.caption || undefined;
            await sock.sendMessage(jid, buildPayload(found, found.buffer, caption), { quoted: m });
            await reply('✅ View-once media recovered as normal media.');
        } catch (error) {
            await reply('⚠️ ' + (error?.message || 'Media resend failed.'));
        }
    },

    // Called from index.js messages.upsert for every incoming message.
    async onViewOnce(sock, m, ownerInbox) {
        try { await onViewOnce(sock, m, ownerInbox); }
        catch (error) { console.log('[VV] auto-forward error:', error?.message || error); }
    },

    // Called from index.js messages.upsert for empty view-once envelopes.
    async onViewOnceWithheld(sock, m, ownerInbox) {
        try { await onViewOnceWithheld(sock, m, ownerInbox); }
        catch (error) { console.log('[VV] withheld-notice error:', error?.message || error); }
    },
};
