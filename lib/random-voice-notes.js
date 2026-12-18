// Random voice-note pool for v1 .menu and .alive.
//
// The voice note sent with .menu / .alive is picked AT RANDOM each time
// from a pool. The pool keeps the existing voice note for that command
// (menu: qzro53.opus, alive: 0aj49q.opus — both stay in the rotation)
// plus the 16 voice songs the user made, hosted in SHAVIYA-FILE-S
// (zero-md-voice-songs, Opus). So each command has 17 possible voice
// notes. A song is never repeated twice in a row.
//
// Downloaded songs are cached per URL for the life of the process, so
// each song is fetched at most once — a repeat pick is instant. A failed
// download is never cached, so the next pick retries it.
const RAW_BASE = 'https://raw.githubusercontent.com/cybernoxx-cdt/SHAVIYA-FILE-S/main/zero-md-voice-songs/';

// The 16 voice songs (Opus), in SHAVIYA-FILE-S / zero-md-voice-songs.
const NEW_SONGS = [
    'zero-md-phonk-10-01.opus',
    'zero-md-phonk-10-02.opus',
    'zero-md-phonk-10-03.opus',
    'zero-md-phonk-10-04.opus',
    'zero-md-phonk-10-05.opus',
    'zero-md-phonk-10-06.opus',
    'zero-md-phonk-10-07.opus',
    'zero-md-phonk-10-08.opus',
    'zero-md-phonk-10-09.opus',
    'zero-md-phonk-10-10.opus',
    'zero-md-suzume-intro-song-final.opus',
    'zero-md-top10-v2-05.opus',
    'zero-md-top10-v2-07.opus',
    'zero-md-top10-v2-10.opus',
    'zero-md-top10-v2-11-kingvon.opus',
    'zero-md-top10-v3-07.opus',
];

export const MENU_VOICE_URL = 'https://file.dnuz.top/qzro53.opus'; // existing menu voice (also bundled as base64)
export const ALIVE_VOICE_URL = 'https://file.dnuz.top/0aj49q.opus'; // existing alive voice

const NEW_SONG_URLS = NEW_SONGS.map(name => RAW_BASE + name);

// Menu pool: existing menu voice + 16 new songs (17 total).
export const MENU_VOICE_POOL = [MENU_VOICE_URL, ...NEW_SONG_URLS];
// Alive pool: existing alive voice + 16 new songs (17 total).
export const ALIVE_VOICE_POOL = [ALIVE_VOICE_URL, ...NEW_SONG_URLS];

const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const voiceCache = new Map();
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
