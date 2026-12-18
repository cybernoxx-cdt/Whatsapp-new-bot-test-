// .alive — premium Zero MD status card with native actions and audio.
//
// FAST BY DESIGN: the Alive image and voice note are STATIC assets (same
// URLs every time), so they are fetched + converted ONCE and cached in
// memory for the life of the process. The first `.alive` warms the cache
// (image + audio fetched in PARALLEL, audio converted once); every call
// after that sends the card + voice note straight from memory — no
// re-download, no re-convert, no waiting. A failed fetch is never cached,
// so the next call retries it. The card still falls back to text if the
// image is unavailable, and the voice note is still optional (its failure
// never cancels the card).
import { formatUptime } from '../lib/plugin-utils.js';
import { ALIVE_IMAGE_BASE64 } from '../lib/alive-image-data.js';
import { pickRandomAliveVoiceUrl, downloadVoiceNote, ALIVE_VOICE_URL } from '../lib/random-voice-notes.js';

const ALIVE_IMAGE_URL = 'https://pomf2.lain.la/f/z1cjo9x8.jpg';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// The Alive image is bundled in the repo (lib/alive-image-data.js, base64
// — same pattern as lib/menu-voice-data.js). pomf2.lain.la is unreachable
// from the GitHub Actions runner — every .alive logged "[ALIVE IMAGE]
// Download failed: fetch failed" and the card fell back to text — so the
// bundled image is used first and the URL is only a fallback if the
// bundled data is missing.
function loadBundledImage() {
    try {
        const buf = Buffer.from(ALIVE_IMAGE_BASE64, 'base64');
        if (buf.length && buf.length <= MAX_IMAGE_BYTES) return buf;
    } catch {}
    return null;
}

async function loadAliveImage() {
    const bundled = loadBundledImage();
    if (bundled) return bundled;
    return downloadAsset(ALIVE_IMAGE_URL, MAX_IMAGE_BYTES);
}

// In-memory cache for the card image. The voice note is RANDOM (see
// lib/random-voice-notes.js) — a different song is picked on every
// .alive, so it is downloaded at send time (cached per URL) instead of
// being warmed once here. `warmupPromise` dedupes concurrent first
// calls so only one image load ever happens.
let cachedImage = null;
let warmupPromise = null;

async function downloadAsset(url, maxBytes, attempts = 2) {
    // One retry: a transient 403/5xx from the file host (seen live on the
    // first .alive after the voice-notes push) must not cost the user the
    // voice note — the next .alive would retry anyway, but the first call
    // should already have it.
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            const response = await fetch(url, {
                redirect: 'follow',
                signal: AbortSignal.timeout(15000),
                headers: { 'user-agent': 'Zero-MD/1.0' },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const declaredLength = Number(response.headers.get('content-length') || 0);
            if (declaredLength > maxBytes) throw new Error('Asset exceeds configured size limit');
            const data = Buffer.from(await response.arrayBuffer());
            if (!data.length || data.length > maxBytes) throw new Error('Invalid or oversized asset');
            return data;
        } catch (error) {
            lastError = error;
            if (attempt + 1 < attempts) await new Promise(r => setTimeout(r, 1000));
        }
    }
    throw lastError || new Error('Asset download failed');
}

// Warm the card image (first call only; later calls return instantly).
// The voice note is NOT warmed here — it is picked at random on every
// .alive (see the send block below), so there is no single voice to warm.
async function warmupAssets() {
    if (cachedImage) return;
    if (!warmupPromise) {
        warmupPromise = (async () => {
            try {
                cachedImage = await loadAliveImage();
            } catch (error) {
                console.warn('[ALIVE IMAGE] Download failed:', error?.message || error);
            }
        })().finally(() => { warmupPromise = null; });
    }
    await warmupPromise;
}

export default {
    name: 'alive',
    aliases: ['online', 'bot'],
    desc: 'Show Zero MD online status',
    ownerOnly: false,

    async run({ sock, jid, m, config, prefix, state }) {
        const number = String(config.number || '').replace(/[^0-9]/g, '');
        const waLink = config.ownerUrl || (number ? `https://wa.me/${number}` : '');
        const caption = [
            `╭━━━〔 ▰▱ ${config.botName} ▰▱ 〕━━━╮`,
            '',
            '       ✨ *SYSTEM STATUS: ONLINE*',
            '',
            `├ 🟢 Status      : *ONLINE*`,
            `├ 📞 Auto Call  : *${state.callOn ? 'ON' : 'OFF'}*`,
            `├ ⏱️ Uptime     : *${formatUptime(process.uptime())}*`,
            `├ 🧩 Version    : *${config.version}*`,
            `├ 👑 Owner      : *${config.ownerName}*`,
            '',
            `Use *${prefix}menu* to explore commands.`,
            '',
            config.texts.footer,
        ].join('\n');

        const nativeFlow = [
            ...(number ? [{ text: '📋 Copy Owner Number', copy: `+${number}` }] : []),
            ...(waLink ? [{ text: '💬 Open WhatsApp', url: waLink }] : []),
            { text: '🏓 Ping Test', id: `${prefix}ping` },
            { text: '📜 Command Menu', id: `${prefix}menu` },
        ];

        // Warm the cache (first call only; later calls return instantly).
        // Image + audio are fetched in parallel, so the cold call costs
        // max(image, audio + convert) instead of the sum of both.
        await warmupAssets();

        const card = {
            ...(cachedImage ? { image: cachedImage, caption } : { text: caption }),
            nativeFlow,
        };
        try {
            await sock.sendMessage(jid, card, { quoted: m });
        } catch (error) {
            console.warn('[ALIVE CARD] Interactive card failed; sending text fallback:', error?.message || error);
            await sock.sendMessage(jid, {
                text: caption,
                nativeFlow,
            }, { quoted: m });
        }

        // RANDOM voice note: each .alive picks one voice at random from
        // the pool — the 8 voices he picked (menu voice, alive voice,
        // Suzume, SLAY!, King Von, Moonlight, Hope, True Love). A picked
        // voice is downloaded once and cached per URL (and prefetched
        // at startup), so repeat picks are instant. Its failure must
        // not cancel the Alive card (already sent). Brief pause first
        // — card + voice note back-to-back can trip WhatsApp throttling
        // and delay delivery of one of them.
        await new Promise(r => setTimeout(r, 800));
        let voice = null;
        try {
            voice = await downloadVoiceNote(pickRandomAliveVoiceUrl());
        } catch (error) {
            console.warn('[ALIVE AUDIO] Random pick failed, falling back to the existing alive voice:', error?.message || error);
            try {
                voice = await downloadVoiceNote(ALIVE_VOICE_URL);
            } catch (fallbackError) {
                console.warn('[ALIVE AUDIO] Fallback voice unavailable:', fallbackError?.message || fallbackError);
            }
        }
        if (voice) {
            try {
                await sock.sendMessage(jid, {
                    audio: voice,
                    mimetype: 'audio/ogg; codecs=opus',
                    ptt: true,
                }, { quoted: m });
            } catch (error) {
                console.warn('[ALIVE AUDIO] Send failed:', error?.message || error);
            }
        }
    },
};
