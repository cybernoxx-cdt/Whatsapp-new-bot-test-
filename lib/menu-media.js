// Resilient GOD VOIP MD menu media delivery.
// Download remote media into Buffers before handing it to Baileys. This avoids
// Baileys' "Failed to fetch stream from URL" path and gives us explicit fallbacks.
import sharp from 'sharp';

export function randomMenuImage() {
    return MENU_IMAGES[Math.floor(Math.random() * MENU_IMAGES.length)];
}

const MENU_IMAGES = [
    "https://file.dnuz.top/z2k991.jpeg",
    "https://file.dnuz.top/guaiz4.jpeg",
    "https://file.dnuz.top/yc2r9m.jpeg",
    "https://file.dnuz.top/zux9od.jpeg",
    "https://file.dnuz.top/7ynqki.jpeg",
    "https://file.dnuz.top/xo66lf.jpeg",
    "https://file.dnuz.top/easvkc.jpeg"
];
const MENU_GIF_URL = "https://file.dnuz.top/jz91ua.mp4";
const MENU_VOICE_URL = "https://file.dnuz.top/1ti8x0.ogg";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const MAX_VIDEO_BYTES = 28 * 1024 * 1024;
const cache = new Map();

async function downloadBuffer(url, maxBytes, attempts = 2, timeoutMs = 18000) {
    if (!url) throw new Error('URL not configured');
    const cached = cache.get(url);
    if (cached) return cached;
    let lastError;
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            const response = await fetch(url, {
                redirect: 'follow',
                signal: AbortSignal.timeout(timeoutMs),
                headers: { 'user-agent': 'GOD-VOIP-MD/1.0' }
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const declaredLength = Number(response.headers.get('content-length') || 0);
            if (declaredLength > maxBytes) throw new Error('Media exceeds size limit');
            const data = Buffer.from(await response.arrayBuffer());
            if (!data.length) throw new Error('Empty media response');
            if (data.length > maxBytes) throw new Error('Media exceeds size limit');
            cache.set(url, data);
            return data;
        } catch (error) {
            lastError = error;
            if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 700 * (attempt + 1)));
        }
    }
    throw lastError || new Error('Media download failed');
}

function makeFallbackSvg(seed = 0) {
    const themes = [
        ['#071b2d', '#126e82', '#58d6c7'],
        ['#17132f', '#56318b', '#d6a5ff'],
        ['#101820', '#244b63', '#f4c95d'],
        ['#24131d', '#8b3152', '#ffb3c6']
    ];
    const [a, b, accent] = themes[seed % themes.length];
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
      <rect width="1280" height="720" fill="url(#g)"/>
      <circle cx="1030" cy="160" r="250" fill="${accent}" opacity=".13"/>
      <circle cx="220" cy="700" r="330" fill="${accent}" opacity=".10"/>
      <path d="M0 520 Q320 380 640 530 T1280 480 V720 H0Z" fill="#000" opacity=".16"/>
      <text x="640" y="320" text-anchor="middle" font-family="Arial,sans-serif" font-size="76" font-weight="700" fill="#fff">GOD VOIP MD</text>
      <text x="640" y="395" text-anchor="middle" font-family="Arial,sans-serif" font-size="30" letter-spacing="8" fill="${accent}">OFFICIAL MENU</text>
      <rect x="510" y="440" width="260" height="6" rx="3" fill="${accent}"/>
    </svg>`);
}

async function getMenuImage() {
    // Try a small batch concurrently: sequentially waiting on every dead CDN
    // mirror made the command appear unresponsive for over two minutes.
    const start = Math.floor(Math.random() * MENU_IMAGES.length);
    const candidates = Array.from({ length: Math.min(3, MENU_IMAGES.length) },
        (_, i) => MENU_IMAGES[(start + i) % MENU_IMAGES.length]);
    try {
        const data = await Promise.any(candidates.map(url =>
            downloadBuffer(url, MAX_IMAGE_BYTES, 1, 7000)
        ));
        return await sharp(data).rotate().jpeg({ quality: 88 }).toBuffer();
    } catch {
        // A generated fallback keeps the menu usable when all remote mirrors fail.
        return sharp(makeFallbackSvg(Math.floor(Math.random() * 4))).jpeg({ quality: 88 }).toBuffer();
    }
}

async function getMenuVoice() {
    const candidates = [MENU_VOICE_URL, process.env.DEFAULT_AUDIO_URL].filter(Boolean);
    let lastError;
    for (const url of [...new Set(candidates)]) {
        try {
            return await downloadBuffer(url, MAX_AUDIO_BYTES, 1, 8000);
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError || new Error('No menu voice-note source configured');
}

export async function sendMenuMedia(sock, jid, m, caption, { gif = true } = {}) {
    // Send the actual command menu first. Decorative media must never delay it.
    try {
        const image = await getMenuImage();
        await sock.sendMessage(jid, {
            image,
            mimetype: 'image/jpeg',
            caption
        }, { quoted: m });
    } catch (error) {
        console.error('[MENU IMAGE] Fallback image send failed:', error?.message || error);
        await sock.sendMessage(jid, { text: caption }, { quoted: m });
    }

    // GIF and voice are optional extras with short, bounded network waits.
    if (gif) {
        try {
            const video = await downloadBuffer(MENU_GIF_URL, MAX_VIDEO_BYTES, 1, 7000);
            await sock.sendMessage(jid, {
                video,
                gifPlayback: true,
                mimetype: 'video/mp4',
                caption: '✨ GOD VOIP MD'
            }, { quoted: m });
        } catch {
            console.warn('[MENU MEDIA] Optional GIF unavailable; menu was already sent.');
        }
    }

    try {
        const audio = await getMenuVoice();
        await sock.sendMessage(jid, {
            audio,
            mimetype: 'audio/ogg; codecs=opus',
            ptt: true
        }, { quoted: m });
    } catch (error) {
        console.error('[MENU VOICE] Optional voice note unavailable:', error?.message || error);
    }
}
