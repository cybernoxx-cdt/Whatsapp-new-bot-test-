// Random voice-note pool for v1 .menu and .alive.
//
// The voice note sent with .menu / .alive is picked AT RANDOM each time
// from the pool. The pool is ONLY the 8 voices he picked (Dec 18):
// menu voice, alive voice, Suzume, SLAY!, King Von, Moonlight, Hope,
// True Love. EVERYTHING else from the old 17-pool is OUT — the other
// 13 songs were removed at his word, they are not in this file at all.
// A song is never repeated twice in a row.
const RAW_BASE = 'https://raw.githubusercontent.com/cybernoxx-cdt/SHAVIYA-FILE-S/main/zero-md-voice-songs/';
// The 3 new XXXTentacion songs live in a separate folder in the same repo.
const NEW_RAW_BASE = 'https://raw.githubusercontent.com/cybernoxx-cdt/SHAVIYA-FILE-S/main/Zero-md-new-voices/';

export const MENU_VOICE_URL = 'https://file.dnuz.top/qzro53.opus'; // existing menu voice (also bundled as base64)
export const ALIVE_VOICE_URL = 'https://file.dnuz.top/0aj49q.opus'; // existing alive voice

// The final 8 — both commands pick from this same pool.
export const VOICE_POOL = [
    MENU_VOICE_URL,                                              // 1 menu voice
    ALIVE_VOICE_URL,                                             // 2 alive voice
    RAW_BASE + 'zero-md-suzume-intro-song-final.opus',            // 3 Suzume
    RAW_BASE + 'zero-md-phonk-10-10.opus',                        // 4 SLAY!
    RAW_BASE + 'zero-md-top10-v2-11-kingvon.opus',                // 5 King Von — Took Her To The O
    NEW_RAW_BASE + 'zero-md-xxxtentacion-5-02.opus',              // 6 Moonlight (XXX, remastered v3)
    NEW_RAW_BASE + 'zero-md-xxxtentacion-5-05.opus',              // 7 Hope (XXX, remastered v3)
    NEW_RAW_BASE + 'zero-md-xxxtentacion-5-06.opus',              // 8 True Love (Kanye West & XXX, remastered v3)
];
export const MENU_VOICE_POOL = VOICE_POOL;
export const ALIVE_VOICE_POOL = VOICE_POOL;

const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const voiceCache = new Map();

let warmStarted = false;
// Prefetch every pool voice once at startup (background, best-effort)
// so .menu / .alive send INSTANTLY from cache instead of downloading
// on first pick. Runs once per process; a failed prefetch is NOT
// cached, so the normal download path retries it on pick and the
// menu/alive fallbacks still apply. Called fire-and-forget from the
// connection 'open' handler in index.js.
export async function warmVoiceCache() {
    if (warmStarted) return;
    warmStarted = true;
    const urls = [...new Set(VOICE_POOL)];
    const CONCURRENCY = 3;
    let done = 0;
    const workers = Array.from({ length: Math.min(CONCURRENCY, urls.length) }, async () => {
        while (urls.length) {
            const url = urls.shift();
            if (!url) return;
            try { await downloadVoiceNote(url); done++; } catch {}
        }
    });
    await Promise.all(workers);
    console.log(`[VOICE] Pool warmed: ${done}/${VOICE_POOL.length} voices cached`);
}
let lastMenuPick = null;
let lastAlivePick = null;

function pickRandom(pool, lastPick) {
    if (!pool.length) throw new Error('Voice-note pool is empty');
    if (pool.length === 1) return pool[0];
    let pick = pool[Math.floor(Math.random() * pool.length)];
    // Never the same song twice in a row.
    if (pick === lastPick) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    return pick;
}

export function pickRandomMenuVoiceUrl() {
    const url = pickRandom(MENU_VOICE_POOL, lastMenuPick);
    lastMenuPick = url;
    return url;
}

export function pickRandomAliveVoiceUrl() {
    const url = pickRandom(ALIVE_VOICE_POOL, lastAlivePick);
    lastAlivePick = url;
    return url;
}

// Download one Opus voice note (cached per URL). Verifies the OggS
// magic so a bad/HTML response is never sent as a voice note.
export async function downloadVoiceNote(url, attempts = 2) {
    const cached = voiceCache.get(url);
    if (cached) return cached;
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
            if (declaredLength > MAX_AUDIO_BYTES) throw new Error('Voice note exceeds size limit');
            const data = Buffer.from(await response.arrayBuffer());
            if (!data.length || data.length > MAX_AUDIO_BYTES) throw new Error('Invalid or oversized voice note');
            if (data.toString('ascii', 0, 4) !== 'OggS') throw new Error('Downloaded voice note is not a valid OGG voice note');
            voiceCache.set(url, data);
            return data;
        } catch (error) {
            lastError = error;
            if (attempt + 1 < attempts) await new Promise(r => setTimeout(r, 700));
        }
    }
    throw lastError || new Error('Voice-note download failed');
}
