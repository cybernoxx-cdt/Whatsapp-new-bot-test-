// .check — WhatsApp number ban / status checker
// Primary path (fast, low-risk): in-socket probes over the bot's own session —
//   batched sock.onWhatsApp() (registry) + sock.getUSyncDevices() (identity keys)
//   + the public api.whatsapp.com send page (profile photo/name).
// The unofficial v2/exist registration endpoint + GraphQL appeal status is only
// a second stage, used when the probes disagree or ban date/appeal details are
// needed (only exist returns an appeal_token for banned numbers).
// Usage:  .check 94771234567     |     .check 94771234567,94777654321   (up to 10)
import * as B from '@rexxhayanasi/elaina-baileys';

const MAX_NUMBERS = 10;
const ENDPOINT = 'https://v.whatsapp.net/v2/exist';
const GRAPHQL = 'https://graph.whatsapp.com/graphql';
// Env-only: the previous hardcoded token was published in this public repo.
const GQL_TOKEN = process.env.WHATSAPP_GQL_TOKEN || '';
const GQL_DOC = process.env.WHATSAPP_GQL_DOC_ID || '25573756098908502';
// Current client builds (2.26.x, Oct 2026) — older UAs get "old_version" more often.
const USER_AGENTS = [
    'WhatsApp/2.26.41.6 Android/15 Device/Samsung-SM-S938B',
    'WhatsApp/2.26.20.80 iOS/26.1 Device/Apple-iPhone_17',
    'WhatsApp/2.25.20.78 iOS/18.3.1 Device/Apple-iPhone_15',
    'WhatsApp/2.24.20.85 Android/13 Device/Samsung-SM-S911B',
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// --- Caching / throttling (replaces the old global 30s cooldown) ---
// Per-number result cache: banned 24h, active 6h, errors 10 min.
const resultCache = new Map(); // digits -> { at, ttlMs, result }
const inflight = new Map(); // digits -> Promise
const senderCooldown = new Map(); // sender -> last check at
const SENDER_COOLDOWN_MS = 10000;
let existLockoutUntil = 0;
let existLockoutMs = 5 * 60 * 1000;

const TWO = new Set('20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98'.split(' '));
function splitNumber(digits) {
    if (digits[0] === '1' || digits[0] === '7') return { cc: digits[0], nn: digits.slice(1) };
    if (TWO.has(digits.slice(0, 2))) return { cc: digits.slice(0, 2), nn: digits.slice(2) };
    return { cc: digits.slice(0, 3), nn: digits.slice(3) };
}

// One stable identity per process for the exist fallback — a fresh random
// identity on every check is exactly what registration abuse detection flags.
let stableCreds = null;
function getFallbackCreds(sock) {
    const real = sock?.authState?.creds;
    if (real?.noiseKey?.public && real?.signedIdentityKey?.public) return real;
    stableCreds ||= B.initAuthCreds();
    return stableCreds;
}

function buildQuery(creds, cc, nn) {
    const regid = Buffer.alloc(4); regid.writeInt32BE(creds.registrationId || 0);
    const skid = Buffer.alloc(3); skid.writeInt16BE(creds.signedPreKey?.keyId || 1);
    const p = {
        cc, in: nn, Rc: '0', lg: 'en', lc: 'GB', mistyped: '6',
        authkey: Buffer.from(creds.noiseKey.public).toString('base64url'),
        e_regid: regid.toString('base64url'),
        e_keytype: 'BQ',
        e_ident: Buffer.from(creds.signedIdentityKey.public).toString('base64url'),
        e_skey_id: skid.toString('base64url'),
        e_skey_val: Buffer.from(creds.signedPreKey.keyPair.public).toString('base64url'),
        e_skey_sig: Buffer.from(creds.signedPreKey.signature).toString('base64url'),
        fdid: creds.phoneId, network_ratio_type: '1', expid: creds.deviceId, simnum: '1', hasav: '2',
    };
    return Object.entries(p).filter(([, v]) => v != null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
}

async function banDetails(token) {
    if (!GQL_TOKEN || !GQL_DOC) return null;
    try {
        const res = await fetch(GRAPHQL, {
            method: 'POST',
            headers: { 'User-Agent': USER_AGENTS[1], 'Content-Type': 'application/json' },
            body: JSON.stringify({
                variables: JSON.stringify({ app_id: 'dev.app.id', request_token: token }),
                access_token: GQL_TOKEN, doc_id: GQL_DOC, lang: 'en_GB',
            }),
            signal: AbortSignal.timeout(15000),
        });
        const j = await res.json().catch(() => ({}));
        return j?.data?.whatsapp_support_ban_appeal_status || null;
    } catch { return null; }
}

// Second stage only: v2/exist. Returns null when the endpoint is locked out.
async function existCheck(sock, digits) {
    if (Date.now() < existLockoutUntil) return null;
    const { cc, nn } = splitNumber(digits);
    const out = { number: '+' + digits, status: 'error', detail: '', ban: null };
    const qs = buildQuery(getFallbackCreds(sock), cc, nn);
    for (const ua of USER_AGENTS) {
        let res, json;
        try {
            res = await fetch(`${ENDPOINT}?${qs}`, { headers: { 'User-Agent': ua, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
            json = await res.json().catch(() => null);
        } catch (e) {
            out.detail = `Network: ${e?.cause?.code || e?.message || 'network error'}`;
            return out;
        }
        if (!json) { out.detail = `HTTP ${res.status}, response was not JSON`; continue; }
        if (json.reason === 'old_version') { out.status = 'endpoint_dead'; out.detail = 'old_version'; return out; }
        if (json.appeal_token) {
            const d = await banDetails(json.appeal_token);
            const permanent = d?.status === 'BANNED';
            out.status = 'banned';
            out.ban = {
                type: permanent ? 'permanent' : 'temporary',
                violation: json.violation_type || null,
                canAppeal: !permanent,
                date: d?.ban_time ? new Date(d.ban_time * 1000).toISOString().slice(0, 10) : null,
                appeal: d?.status || null,
            };
            return out;
        }
        if (json.custom_block_screen) { out.status = 'blocked'; return out; }
        if (['temporarily_unavailable', 'no_routes', 'too_recent', 'too_many'].includes(json.reason)) {
            out.status = 'rate_limited'; out.detail = json.reason;
            existLockoutUntil = Date.now() + existLockoutMs;
            existLockoutMs = Math.min(30 * 60 * 1000, existLockoutMs * 3);
            return out;
        }
        if (json.reason === 'incorrect' || (res.ok && ['ok', 'sent'].includes(json.status))) {
            existLockoutMs = 5 * 60 * 1000;
            out.status = 'active'; return out;
        }
        out.detail = `reason=${json.reason || '-'} status=${json.status || '-'} http=${res.status}`;
        return out;
    }
    return out;
}

// Public send page: active numbers show a real name + profile photo,
// banned numbers show the generic page. Plain public fetch, no auth.
async function sendPageProfile(digits) {
    try {
        const res = await fetch(`https://api.whatsapp.com/send?phone=${digits}`, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36' },
            signal: AbortSignal.timeout(8000),
        });
        const html = await res.text();
        const title = (html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || '';
        const image = (html.match(/<meta property="og:image" content="([^"]*)"/) || [])[1] || '';
        const hasPhoto = /pps\.whatsapp\.net|pp\.whatsapp\.net/.test(image);
        const hasName = title && !/^(Share on WhatsApp|WhatsApp)$/i.test(title.trim());
        return { hasPhoto, hasName, title };
    } catch { return { hasPhoto: false, hasName: false, title: '' }; }
}

async function checkNumber(sock, digits) {
    const cached = resultCache.get(digits);
    if (cached && Date.now() - cached.at < cached.ttlMs) {
        return { ...cached.result, cached: true };
    }
    if (inflight.has(digits)) return inflight.get(digits);
    const job = (async () => {
        const jid = digits + '@s.whatsapp.net';
        const out = { number: '+' + digits, status: 'error', detail: '', ban: null, confidence: '' };
        let exists = null, devices = 0;
        try {
            const [onWa, devs, page] = await Promise.all([
                sock?.onWhatsApp?.(jid).catch(() => null),
                sock?.getUSyncDevices?.([jid], true, false).catch(() => null),
                sendPageProfile(digits),
            ]);
            exists = Array.isArray(onWa) ? Boolean(onWa[0]?.exists) : null;
            devices = Array.isArray(devs) ? devs.length : 0;
            // Ground truth first: the probes CANNOT tell banned from active —
            // a permanently banned number can still show exists:true, live
            // device keys and a public profile. Only v2/exist returns an
            // appeal_token for banned numbers, so it decides every verdict
            // when it answers (cached per number, so volume stays low).
            const second = await existCheck(sock, digits);
            if (second) {
                if (second.status === 'banned') { Object.assign(out, second, { confidence: 'high' }); }
                else if (second.status === 'active') { out.status = 'active'; out.confidence = 'high'; out.detail = 'Confirmed by registration endpoint.'; }
                else if (second.status === 'blocked') { out.status = 'blocked'; out.confidence = 'high'; }
                else if (second.status === 'endpoint_dead') {
                    // v2/exist rejects every client version from this runner —
                    // it cannot confirm anything. Fall back to probes, low
                    // confidence, and say so plainly.
                    if (exists === true && devices >= 1) { out.status = 'active'; out.confidence = 'low'; out.detail = 'Registration endpoint rejects this client (old_version) — probes only, could be banned.'; }
                    else if (exists === false && devices === 0) { out.status = 'banned'; out.confidence = 'low'; out.detail = 'No registry record, no devices, no public profile (endpoint dead).'; }
                    else { out.status = 'error'; out.detail = 'Registration endpoint unavailable (old_version) and probes disagreed.'; }
                }
                else if (second.status === 'rate_limited') {
                    // Fall back to probes, but NEVER claim high confidence:
                    // probes alone misread banned numbers as active.
                    if (exists === true && devices >= 1) { out.status = 'active'; out.confidence = 'low'; out.detail = 'Registration endpoint throttled — probes only, could be banned.'; }
                    else if (exists === false && devices === 0) { out.status = 'banned'; out.confidence = 'low'; out.detail = 'No registry record, no devices, no public profile (endpoint throttled).'; }
                    else { out.status = 'rate_limited'; out.detail = second.detail || 'Registration endpoint throttled — try again later.'; }
                } else { out.status = 'error'; out.detail = second.detail || 'Registration endpoint gave no verdict.'; }
            } else {
                // Endpoint cooling down — probes only, low confidence.
                if (exists === true && devices >= 1) { out.status = 'active'; out.confidence = 'low'; out.detail = 'Probes only (endpoint cooling down) — could be banned.'; }
                else if (exists === false && devices === 0) { out.status = 'banned'; out.confidence = 'low'; out.detail = 'No registry record, no devices, no public profile (endpoint cooling down).'; }
                else { out.status = 'error'; out.detail = 'Probes disagreed and endpoint is cooling down — try again.'; }
            }
        } catch (e) {
            out.detail = e?.message || 'check failed';
        }
        const ttl = out.confidence === 'low' ? 10 * 60 * 1000
            : out.status === 'banned' ? 24 * 3600 * 1000
            : out.status === 'active' ? 6 * 3600 * 1000 : 10 * 60 * 1000;
        resultCache.set(digits, { at: Date.now(), ttlMs: ttl, result: { ...out } });
        if (resultCache.size > 500) resultCache.clear();
        return out;
    })();
    inflight.set(digits, job);
    try { return await job; } finally { inflight.delete(digits); }
}

const STATUS_TEXT = {
    active: '🟢 Active (not banned)',
    banned: '🔴 BANNED',
    blocked: '🟠 Official WhatsApp required',
    rate_limited: '🟡 Rate limited – try again in a few minutes',
    error: '⚪ Could not check',
};

function format(r) {
    const l = [`📞 *${r.number}*`, `📊 ${STATUS_TEXT[r.status]}`];
    if (r.confidence) l.push(`🎯 Confidence: ${r.confidence}${r.cached ? ' (cached)' : ''}`);
    if (r.ban) {
        l.push(`⛔ Type: ${r.ban.type}`);
        if (r.ban.violation) l.push(`📄 Violation type: ${r.ban.violation}`);
        if (r.ban.date) l.push(`🗓️ Ban date: ${r.ban.date}`);
        l.push(`📝 Can appeal: ${r.ban.canAppeal ? 'Yes' : 'No'}`);
        if (r.ban.appeal) l.push(`📨 Appeal status: ${r.ban.appeal}`);
    }
    if (r.detail) l.push(`🔧 ${r.detail}`);
    return l.join('\n');
}

export default {
    name: 'check',
    aliases: ['bancheck', 'numcheck', 'checkban'],
    desc: 'Check if a WhatsApp number is banned',
    ownerOnly: true,

    async run({ sock, m, text, reply, prefix, config }) {
        const numbers = [...new Set(
            String(text || '').split(/[\s,;]+/).map(x => x.replace(/\D/g, '')).filter(x => x.length >= 8 && x.length <= 15)
        )];
        if (!numbers.length) return reply(`🔍 *Ban Check*\n\n\`${prefix}check 94771234567\`\n\`${prefix}check 94771234567,94777654321\`\n\nGive the number with country code, without "+".`);
        if (numbers.length > MAX_NUMBERS) return reply(`❌ Maximum ${MAX_NUMBERS} numbers at a time.`);
        // Per-sender cooldown (10s), checked AFTER validation — a bare .check
        // no longer burns the cooldown for everyone.
        const sender = String(m?.key?.participant || m?.key?.remoteJid || 'unknown');
        const last = senderCooldown.get(sender) || 0;
        if (Date.now() - last < SENDER_COOLDOWN_MS) {
            return reply(`⏳ Please wait ${Math.ceil((SENDER_COOLDOWN_MS - (Date.now() - last)) / 1000)}s before the next check.`);
        }
        senderCooldown.set(sender, Date.now());

        await reply(`🔍 Checking ${numbers.length} number${numbers.length > 1 ? 's' : ''}...`);
        const out = [];
        for (const n of numbers) {
            try { out.push(format(await checkNumber(sock, n))); }
            catch (e) { out.push(`📞 *+${n}*\n❌ ${e?.message || 'check failed'}`); }
        }
        await reply(`╭━━〔 ✦ BAN CHECK 〕━━╮\n\n${out.join('\n\n')}\n\n╰━━━━━━━━━━━━━━━╯\n> ✦ ${config.botName}`);
    },
};
