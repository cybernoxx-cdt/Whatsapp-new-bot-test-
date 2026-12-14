// .vv — view-once recovery + automatic view-once forwarding to the owner inbox.
//
// This is the .vv2 recovery logic (confirmed working live Dec 2026: replying
// .vv2 to a view-once photo recovered it) merged into .vv. The old .vv is
// gone; there is no `vv2` command or alias anymore.
//
// HOW VIEW-ONCE WORKS (Dec 2026, verified against Elaina 1.4.7 source):
// A view-once message arrives wrapped in viewOnceMessage / viewOnceMessageV2 /
// viewOnceMessageV2Extension (possibly inside ephemeralMessage). The inner
// media node carries mediaKey + directPath + url, and it can be downloaded
// with downloadMediaMessage (re-upload request when the stored URL expired)
// — BUT ONLY IF the content actually arrived. Since WhatsApp's Nov 2026
// change, view-once content is NOT fanned out to web-class linked devices:
// the socket only gets an empty envelope (key.isViewOnce, no message field)
// and Elaina ACKs/drops the view_once_unavailable_fanout
// (src/Socket/messages-recv.js). This bot connects as a web-class device,
// so withheld view-once media can never be recovered by code — the account
// must be re-paired as an Android device (Browsers.android) for WhatsApp to
// deliver it. The code below handles everything that DOES arrive, and
// withheld ones are only logged (the owner is never messaged about them).
//
// AUTO-FORWARD: every incoming view-once is downloaded and forwarded as
// normal media automatically, unless the owner turned it off with .autovv
// off (setting saved in MongoDB, default ON — see lib/autovv-settings.js).
// It goes to BOTH inboxes in parallel (download once, Promise.all sends):
// every configured owner number AND the bot-connected number's own inbox.
// Guards: dedup by message id, max 4 concurrent, never send a copy back
// into a NON-owner chat (that would leak the view-once to its sender) —
// but owner inboxes ARE delivered even when the view-once arrived in the
// owner's own DM, because that DM is the owner inbox. Skip owner-sent VO
// in DMs only when fromMe; forward owner-sent VO in groups, VO text as
// text, download failures logged only.
//
// ROOT CAUSE (Dec 2026, fixed here): index.js computed OWNER_INBOX from
// OWNERS[0], which is config.number — and config.number is BOT_NUMBER, the
// bot account's own number. So auto-forward delivered into the BOT'S
// SELF-CHAT, not the owner's inbox, and the owner never saw it. Manual .vv
// still worked because it replies in the same chat. Destinations are now
// computed here from config.owners (the true owner numbers) plus the
// connected account's own JID (sock.user.id); the legacy OWNER_INBOX value
// is kept as an extra candidate and deduped, so no destination is lost
// under any config.
//
// OWNER COPIES: after a copy is sent to an owner number, the bot deletes
// its OWN sent copy for itself (delete-for-me via sock.chatModify,
// deleteMessageForMeAction — Elaina 1.4.7, src/Utils/chat-utils.js). The
// owner keeps their copy. This is NOT revoke ({ delete: key } would be
// delete-for-everyone) — never used here. Fire-and-forget: it never blocks
// or delays any send.
//
// EMOJI TRIGGER: when the owner replies to a view-once message with exactly
// one of 🤣 🤨 🙂 😍 😶, the media is recovered and forwarded to the owner
// inbox with the same caption as auto-forward. Owner-only; everyone else
// gets no response at all.
//
// NO REACTS on this path: the recovery flow never sends an emoji react or a
// sticker react — only the recovered media + caption. (index.js also skips
// its automatic sticker reaction for this plugin via noStickerReaction.)
//
// Message cache lives in index.js (MSG_CACHE) and is passed in as
// getCachedMessage — do not keep a second copy here. The cache matters:
// WhatsApp strips url/mediaKey/directPath from QUOTED copies, so .vv must
// download from the ORIGINAL message the bot received while online.
import { downloadContentFromMessage, downloadMediaMessage } from '@rexxhayanasi/elaina-baileys';
import pino from 'pino';
import { unwrapMessage, containsViewOnce } from '../lib/unwrap.js';
import { isAutoVvEnabled } from '../lib/autovv-settings.js';

const logger = pino({ level: 'silent' });

const MEDIA_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'];
const MAX_VV_BYTES = 64 * 1024 * 1024;
const MAX_AUTO_BYTES = 64 * 1024 * 1024;
const WITHHELD_NOTICE_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_CONCURRENT_AUTO = 4;
const EMOJI_TRIGGERS = ['🤣', '🤨', '🙂', '😍', '😶'];

const WITHHELD_HINT = 'WhatsApp stopped sending view-once content to web-class linked devices in Nov 2026, so this bot never received the media (empty media key). To receive view-once media, re-pair the bot as an Android device (Browsers.android) and restart.';

const num = (v) => (v && typeof v === 'object' && typeof v.toNumber === 'function' ? v.toNumber() : Number(v) || 0);

function findMedia(message) {
    const inner = unwrapMessage(message);
    const type = MEDIA_TYPES.find(key => inner?.[key]);
    if (!type) return null;
    return { inner, type, kind: type.replace('Message', ''), content: inner[type] };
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

function isViewOnceSource(message) {
    if (containsViewOnce(message)) return true;
    const inner = unwrapMessage(message);
    return !!inner?.imageMessage?.viewOnce || !!inner?.videoMessage?.viewOnce;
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

// Download the media of a view-once (or normal) message. Tries each source
// in order — the cached ORIGINAL first (quoted copies have their media key
// stripped), then the quoted copy. Per source: downloadMediaMessage with a
// re-upload request, then plain downloadMediaMessage, then the raw content
// stream. This is the .vv2 chain that recovered the photo live.
async function downloadFromSources(sock, sources, maxBytes) {
    const usable = sources.map(s => ({ ...s, media: findMedia(s.content) })).filter(s => s.media);
    if (!usable.length) throw new Error('No supported media found in that message.');
    const first = usable[0];
    if (num(first.media.content.fileLength) > maxBytes) {
        throw new Error(`Media too big (max ${Math.round(maxBytes / 1024 / 1024)} MB).`);
    }
    let lastError = null;
    for (const src of usable) {
        const msg = { key: src.key, message: src.content };
        let buffer = null;
        try {
            buffer = await downloadMediaMessage(msg, 'buffer', {}, {
                logger,
                reuploadRequest: message => sock.updateMediaMessage(message),
            });
        } catch (error) {
            lastError = error;
        }
        if (!buffer?.length) {
            try {
                buffer = await downloadMediaMessage(msg, 'buffer', {}, { logger });
            } catch (error) {
                lastError = error;
            }
        }
        if (!buffer?.length) {
            try {
                buffer = await streamBuffer(src.media.content, src.media.kind, maxBytes);
            } catch (error) {
                lastError = error;
            }
        }
        if (buffer?.length) return { ...src.media, buffer: Buffer.from(buffer) };
    }
    const reason = lastError?.message || 'unknown error';
    if (/empty media key|derive/i.test(reason)) {
        throw new Error('Media download failed (empty media key). ' + WITHHELD_HINT);
    }
    throw new Error(`Media download failed: ${reason}. The original may have expired or already been opened — ask the sender to resend it, then reply with .vv.`);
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

async function chatLabel(sock, remoteJid) {
    if (!String(remoteJid || '').endsWith('@g.us')) return 'Private Chat';
    try {
        const subject = (await sock.groupMetadata(remoteJid))?.subject;
        if (subject) return 'Group: ' + subject;
    } catch {}
    return 'Group: ' + String(remoteJid).split('@')[0];
}

function formatColomboTime(date) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit', hour12: true,
    }).formatToParts(date);
    const get = (type) => parts.find(p => p.type === type)?.value || '';
    return `${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()} · ${get('day')} ${get('month')} ${get('year')}`;
}

function typeLabel(type) {
    switch (type) {
        case 'imageMessage': return 'Photo';
        case 'videoMessage': return 'Video';
        case 'audioMessage': return 'Voice Note';
        case 'documentMessage': return 'Document';
        case 'stickerMessage': return 'Sticker';
        default: return 'Media';
    }
}

function buildRecoveredCaption({ senderName, senderNumber, chat, time, type, originalCaption }) {
    const lines = [
        '┌ *👁️ VIEW-ONCE RECOVERED 👁️* ┐',
        '',
        `👤 *From:* \`${senderName || 'Unknown'}\``,
    ];
    // senderNumber is a resolved real phone number (digits) or '' — a raw
    // LID is never shown as a +phone number; the line is omitted instead.
    if (senderNumber) lines.push(`📱 *Number:* \`+${senderNumber}\``);
    lines.push(
        `💬 *Chat:* \`${chat}\``,
        `🕒 *Time:* \`${formatColomboTime(time)}\``,
        `📝 *Type:* \`${type}\``,
    );
    if (originalCaption) lines.push('', `📝 *Caption:* ${originalCaption}`);
    lines.push('', '© Powered By Zero MD', '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
    return lines.join('\n');
}

function messageTime(m, fallback = new Date()) {
    const ts = num(m?.messageTimestamp);
    return ts > 0 ? new Date(ts * 1000) : fallback;
}

function normalizeJid(jid) {
    return String(jid || '').toLowerCase().replace(/:\d+(?=@)/, '');
}

// The connected account's own inbox (the bot's self-chat).
function botSelfJid(sock) {
    const raw = sock?.user?.id || sock?.user?.jid || '';
    const n = normalizeJid(raw);
    return n.includes('@') ? n : '';
}

// True owner numbers: config.owners is [OWNER_NUMBER] or the hardcoded
// owner fallback — never config.number (that is BOT_NUMBER). OWNER_NUMBERS
// env is deliberately NOT read here: multi-session.js fills it with all
// session (bot) numbers too.
function ownerJidsFromConfig(config) {
    const nums = new Set();
    const push = (v) => { const n = String(v || '').replace(/[^0-9]/g, ''); if (n) nums.add(n); };
    (config?.owners || []).forEach(push);
    String(process.env.OWNER_NUMBER || '').split(/[ ,;]+/).forEach(push);
    return [...nums].map(n => n + '@s.whatsapp.net');
}

// Every inbox a recovered view-once must reach, deduped:
// configured owner numbers + the bot's own inbox + the legacy ownerInbox
// argument (usually the bot's number, sometimes the owner's — dedup sorts
// it out). Each entry carries isOwner so owner copies can get
// delete-for-me while the bot's own archive copy stays.
function resolveDestinations(sock, config, legacyOwnerInbox) {
    const owners = new Set(ownerJidsFromConfig(config).map(normalizeJid));
    const bot = botSelfJid(sock);
    const all = new Map();
    const add = (jid, isOwner) => {
        const n = normalizeJid(jid);
        if (!n || !n.includes('@')) return;
        if (!all.has(n)) all.set(n, { jid: n, isOwner: !!isOwner });
        else if (isOwner) all.get(n).isOwner = true;
    };
    const legacy = legacyOwnerInbox
        || (config?.number ? String(config.number).replace(/[^0-9]/g, '') + '@s.whatsapp.net' : '');
    if (legacy) add(legacy, owners.has(normalizeJid(legacy)));
    owners.forEach(j => add(j, true));
    if (bot) add(bot, false);
    return [...all.values()];
}

// LID -> phone number, using the same Signal-store lookup index.js uses
// for owner matching. Returns digits only, or '' when the LID cannot be
// resolved — callers must then OMIT the number entirely and never print
// the raw LID as a phone number.
const PN_CACHE = new Map();
async function resolvePn(sock, jid) {
    const raw = String(jid || '');
    if (!raw) return '';
    if (!raw.endsWith('@lid')) return jidNumber(raw);
    if (PN_CACHE.has(raw)) return PN_CACHE.get(raw);
    let num = '';
    try {
        const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(raw);
        const pnStr = String(pn || '');
        // An unresolvable lookup can echo the LID back — never accept that.
        if (pnStr && !pnStr.endsWith('@lid') && pnStr.split('@')[0] !== raw.split('@')[0]) {
            num = pnStr.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        }
    } catch {}
    if (PN_CACHE.size > 5000) PN_CACHE.clear();
    PN_CACHE.set(raw, num);
    return num;
}

// Delete-for-me (NOT revoke): Elaina 1.4.7 exposes it as an app-state sync
// patch — sock.chatModify({ deleteForMe: { timestamp, key, deleteMedia } },
// jid) (src/Utils/chat-utils.js: deleteMessageForMeAction, built by
// chatModificationToAppPatch and sent by appPatch as an
// `w:sync:app:state` iq). It removes the sent message from the BOT's own
// devices only; the owner keeps their copy.
// { delete: key } would be ProtocolMessage REVOKE (delete-for-everyone) —
// never use it here.
//
// WHY IT NEVER FIRED BEFORE (Dec 2026, live): deleteForMe is only called
// for targets flagged isOwner, and the only owner target was silently
// dropped by the auto-forward source-chat filter whenever the view-once
// arrived in the owner's own DM (see onViewOnce) — so there was no owner
// copy to delete. The patch itself was also fire-and-forget with no
// observable result. Now: the attempt is logged, the patch is sent after
// a short settle delay (the server needs the sent message to exist in the
// chat state first) and retried once, and success/failure is always
// logged with the error text. Fire-and-forget: callers never await this.
async function deleteForMe(sock, jid, sent, attempt = 1) {
    if (typeof sock?.chatModify !== 'function') {
        console.log('[VV] delete-for-me unavailable: sock.chatModify is not a function (jid ' + jid + ')');
        return false;
    }
    const key = sent?.key;
    if (!key?.id) {
        console.log('[VV] delete-for-me skipped: sent message has no key id (jid ' + jid + ')');
        return false;
    }
    const ts = num(sent?.messageTimestamp) || Math.floor(Date.now() / 1000);
    // Force fromMe: the patch index keys off it ('1' = own message). Some
    // send paths return a key without fromMe set, which would make the
    // patch target a message that is not ours and silently match nothing.
    const patchKey = { ...key, fromMe: true };
    if (attempt === 1) await new Promise(r => setTimeout(r, 1200));
    try {
        await sock.chatModify({ deleteForMe: { timestamp: ts, key: patchKey, deleteMedia: true } }, jid);
        console.log('[VV] delete-for-me OK:', jid, key.id);
        return true;
    } catch (error) {
        const msg = error?.message || String(error);
        console.log('[VV] delete-for-me failed (attempt ' + attempt + '):', jid, key.id, msg);
        if (msg.includes('App state key not present')) {
            console.log('[VV] delete-for-me cannot work on this session: the session has no app-state sync key (re-pair/re-sync needed).');
            return false;
        }
        if (attempt < 2) {
            await new Promise(r => setTimeout(r, 5000));
            return deleteForMe(sock, jid, sent, attempt + 1);
        }
        return false;
    }
}

// Send one payload to every destination IN PARALLEL (Promise.all) — one
// slow destination never delays another. Owner copies get delete-for-me
// fire-and-forget as soon as their own send resolves. `quote` (optional)
// attaches { quoted } only to the destination it belongs to.
// Returns per-destination results so callers can log exactly what
// happened instead of guessing from silence.
async function deliverToAll(sock, targets, payload, quote) {
    const results = await Promise.all((targets || []).map(async (target) => {
        const jid = target.jid;
        try {
            const opts = quote && normalizeJid(jid) === normalizeJid(quote.jid) ? { quoted: quote.m } : undefined;
            const sent = await sock.sendMessage(jid, payload, opts);
            if (target.isOwner && sent?.key) void deleteForMe(sock, jid, sent).catch(() => {});
            return { jid, ok: true };
        } catch (error) {
            console.log('[VV] Delivery failed (' + jid + '):', error?.message || error);
            return { jid, ok: false, error: error?.message || String(error) };
        }
    }));
    return results;
}

// Shared recovery used by manual .vv and the emoji trigger: download from
// the cached original first, then the quoted copy, and return the media
// plus everything the rich caption needs.
async function recoverQuoted(sock, { quotedMessage, cached, chatJid, stanzaId, participant, maxBytes }) {
    const sources = [];
    if (cached?.message) sources.push({ key: cached.key, content: unwrapMessage(cached.message) });
    sources.push({
        key: { remoteJid: chatJid, id: stanzaId || '', participant: participant || '', fromMe: false },
        content: unwrapMessage(quotedMessage),
    });
    const found = await downloadFromSources(sock, sources, maxBytes);
    return found;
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

async function onViewOnce(sock, m, ownerInbox, config) {
    if (!m?.message) return;
    const remoteJid = m.key?.remoteJid || '';
    if (!remoteJid || remoteJid === 'status@broadcast') return;
    if (!containsViewOnce(m.message)) return;
    const id = m.key?.id || '';
    console.log('[VV] received view-once', id, 'from', m.key?.participant || senderJidOf(m, sock) || remoteJid, 'in', remoteJid, m.key?.fromMe ? '(fromMe)' : '');
    // Auto-forward is default ON; the owner can turn it off with .autovv off.
    const enabled = await isAutoVvEnabled();
    if (!enabled) {
        console.log('[VV] auto-forward skipped: autovv is OFF (use .autovv on to enable)');
        return;
    }
    // The owner already has anything they sent themselves in a DM; only
    // forward owner-sent view-once messages when they were sent in a group.
    if (m.key?.fromMe === true && !remoteJid.endsWith('@g.us')) {
        console.log('[VV] auto-forward skipped: own view-once in DM');
        return;
    }
    if (id && forwardedIds.has(id)) {
        console.log('[VV] auto-forward skipped: duplicate', id);
        return;
    }
    if (activeAutoForwards >= MAX_CONCURRENT_AUTO) {
        console.log('[VV] Auto-forward skipped (busy):', id);
        return;
    }
    markForwarded(id);
    activeAutoForwards++;
    try {
        // Destinations: every configured owner number + the bot's own inbox
        // (+ the legacy ownerInbox value, deduped).
        const dests = resolveDestinations(sock, config, ownerInbox);
        console.log('[VV] destinations:', dests.length ? dests.map(d => d.jid + (d.isOwner ? ' (owner)' : ' (bot)')).join(', ') : '(none)');
        if (!dests.some(d => d.isOwner)) {
            console.log('[VV] WARNING: no owner destination resolved — check OWNER_NUMBER secret / config.owners; auto-forward can only reach the bot inbox');
        }
        // Never send a recovered copy back into a NON-owner chat (it would
        // leak the view-once back to its sender). Owner inboxes ARE the
        // destination even when the view-once arrived in the owner's own
        // DM — that DM is the owner inbox the owner watches. The old
        // filter dropped the owner copy in exactly that case (the owner
        // testing by sending a view-once to the bot), so the owner saw
        // nothing AND no delete-for-me ever fired: both reported failures
        // had this single cause.
        const targets = dests.filter(d => d.isOwner || d.jid !== normalizeJid(remoteJid));
        if (!targets.length) {
            console.log('[VV] auto-forward skipped: no targets after filter');
            return;
        }
        const sender = senderJidOf(m, sock);
        const found = findMedia(m.message);
        // Fast: chat label + LID->PN resolve run concurrently with the
        // download instead of one after another.
        const chatP = chatLabel(sock, remoteJid);
        const pnP = resolvePn(sock, sender);
        if (!found) {
            // View-once text (V2Extension wrapping a text message).
            const inner = unwrapMessage(m.message);
            const text = inner.extendedTextMessage?.text || inner.conversation || '';
            if (!text) {
                console.log('[VV] auto-forward skipped: view-once text has no content');
                return;
            }
            const [chat, pn] = await Promise.all([chatP, pnP]);
            const textCaption = buildRecoveredCaption({
                senderName: m.pushName || 'Unknown',
                senderNumber: pn,
                chat,
                time: messageTime(m),
                type: 'Text',
                originalCaption: '',
            });
            const textResults = await deliverToAll(sock, targets, { text: textCaption + '\n\n💬 *Content:*\n' + text }, null);
            console.log('[VV] Auto-forward sent (text) to', textResults.map(r => r.jid + (r.ok ? '' : ' FAILED')).join(', '));
            return;
        }
        if (!hasUsableMediaKey(found.content) && !found.content?.url && !found.content?.directPath) {
            console.log('[VV] Auto-forward skipped (no media key — withheld view-once):', id);
            return;
        }
        let downloaded;
        try {
            downloaded = await downloadFromSources(sock, [{ key: m.key, content: unwrapMessage(m.message) }], MAX_AUTO_BYTES);
        } catch (error) {
            console.log('[VV] Auto-forward download failed:', error?.message || error);
            return;
        }
        console.log('[VV] Auto-forward downloaded:', downloaded.type, (downloaded.buffer?.length || 0) + ' bytes');
        const [chat, pn] = await Promise.all([chatP, pnP]);
        const fullCaption = buildRecoveredCaption({
            senderName: m.pushName || 'Unknown',
            senderNumber: pn,
            chat,
            time: messageTime(m),
            type: typeLabel(downloaded.type),
            originalCaption: downloaded.content.caption || '',
        });
        const results = await deliverToAll(sock, targets, buildPayload(downloaded, downloaded.buffer, fullCaption), null);
        console.log('[VV] Auto-forward sent to', results.map(r => r.jid + (r.ok ? '' : ' FAILED')).join(', '));
    } finally {
        activeAutoForwards--;
    }
}

async function onViewOnceWithheld(sock, m, ownerInbox) {
    // WhatsApp only sends an empty envelope (key.isViewOnce, no message).
    // Log it (throttled) — NEVER message the owner about withheld
    // view-once; the owner asked for no WITHHELD notices.
    // ownerInbox is kept in the signature for call-site compatibility.
    void ownerInbox;
    withheldSinceNotice++;
    const now = Date.now();
    if (now - lastWithheldNoticeAt < WITHHELD_NOTICE_COOLDOWN_MS) return;
    lastWithheldNoticeAt = now;
    const count = withheldSinceNotice;
    withheldSinceNotice = 0;
    console.log(`[VV] View-once withheld by WhatsApp (web-class device, no content delivered): ${count} since last log, latest ${m?.key?.id || ''} from ${m?.key?.remoteJid || ''}`);
}

export default {
    name: 'vv',
    aliases: ['viewonce', 'vo', 'retrieve'],
    desc: 'Recover a replied-to view-once message as normal media (auto-forwards incoming view-once to the owner inbox)',
    category: 'tools',
    ownerOnly: true,
    // Never send the dispatcher's automatic sticker reaction on this path.
    noStickerReaction: true,

    async run({ sock, jid, m, reply, getCachedMessage, config }) {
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
            const found = await recoverQuoted(sock, {
                quotedMessage: context.quotedMessage,
                cached,
                chatJid: jid,
                stanzaId,
                participant: context.participant,
                maxBytes: MAX_VV_BYTES,
            });
            const senderRaw = context.participantAlt || context.participant
                || cached?.key?.participantAlt || cached?.key?.participant
                || (!String(jid).endsWith('@g.us') ? jid : '');
            const [senderNumber, chat] = await Promise.all([
                resolvePn(sock, senderRaw),
                chatLabel(sock, jid),
            ]);
            const caption = buildRecoveredCaption({
                senderName: cached?.pushName || m.pushName || 'Unknown',
                senderNumber,
                chat,
                time: messageTime(cached || m),
                type: typeLabel(found.type),
                originalCaption: found.content.caption || '',
            });
            // Only the recovered media + caption — no react, no extra message.
            // Reply in the invoking chat AND deliver to both inboxes
            // (deduped when they are the same chat).
            const dests = resolveDestinations(sock, config);
            const targets = new Map();
            const addTarget = (jj, isOwner) => {
                const n = normalizeJid(jj);
                if (!n || !n.includes('@')) return;
                if (!targets.has(n)) targets.set(n, { jid: n, isOwner: !!isOwner });
                else if (isOwner) targets.get(n).isOwner = true;
            };
            addTarget(jid, dests.some(d => d.jid === normalizeJid(jid) && d.isOwner));
            dests.forEach(d => addTarget(d.jid, d.isOwner));
            await deliverToAll(sock, [...targets.values()], buildPayload(found, found.buffer, caption), { jid, m });
        } catch (error) {
            await reply('⚠️ ' + (error?.message || 'Media resend failed.'));
        }
    },

    // Emoji-reply trigger: the owner replies to a view-once message with
    // exactly one of 🤣 🤨 🙂 😍 😶 and the media is recovered to the owner
    // inbox. Called from the plain-text reply router in index.js.
    async onMessage({ sock, m, jid, config, text, isOwner, getCachedMessage }) {
        if (!isOwner) return false;
        if (!EMOJI_TRIGGERS.includes(String(text || '').trim())) return false;
        const context = getContext(m.message);
        if (!context?.quotedMessage) return false;
        const stanzaId = context.stanzaId;
        const cached = stanzaId ? getCachedMessage?.(stanzaId) : null;
        const quoted = cached?.message || context.quotedMessage;
        if (!isViewOnceSource(quoted) && !isViewOnceSource(context.quotedMessage)) return false;
        try {
            const found = await recoverQuoted(sock, {
                quotedMessage: context.quotedMessage,
                cached,
                chatJid: jid,
                stanzaId,
                participant: context.participant,
                maxBytes: MAX_VV_BYTES,
            });
            const senderRaw = context.participantAlt || context.participant
                || cached?.key?.participantAlt || cached?.key?.participant
                || (!String(jid).endsWith('@g.us') ? jid : '');
            const [senderNumber, chat] = await Promise.all([
                resolvePn(sock, senderRaw),
                chatLabel(sock, jid),
            ]);
            const caption = buildRecoveredCaption({
                senderName: cached?.pushName || m.pushName || 'Unknown',
                senderNumber,
                chat,
                time: messageTime(cached || m),
                type: typeLabel(found.type),
                originalCaption: found.content.caption || '',
            });
            await deliverToAll(sock, resolveDestinations(sock, config), buildPayload(found, found.buffer, caption), null);
        } catch (error) {
            console.log('[VV] Emoji-trigger recovery failed:', error?.message || error);
        }
        return true;
    },

    // Called from index.js messages.upsert for every incoming message.
    async onViewOnce(sock, m, ownerInbox, config) {
        try { await onViewOnce(sock, m, ownerInbox, config); }
        catch (error) { console.log('[VV] auto-forward error:', error?.message || error); }
    },

    // Called from index.js messages.upsert for empty view-once envelopes.
    async onViewOnceWithheld(sock, m, ownerInbox) {
        try { await onViewOnceWithheld(sock, m, ownerInbox); }
        catch (error) { console.log('[VV] withheld-notice error:', error?.message || error); }
    },
};
