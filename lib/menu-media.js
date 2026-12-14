// Resilient Zero MD menu media delivery.
// Download remote media into Buffers before handing it to Baileys. This avoids
// Baileys' "Failed to fetch stream from URL" path and gives us explicit fallbacks.
import sharp from 'sharp';

const MENU_IMAGE_URL = "https://file.dnuz.top/uxxwqq.png";

// Kept as a compatibility export for modules that import this helper.
// The menu now always uses the single image configured above.
export function randomMenuImage() {
    return MENU_IMAGE_URL;
}
const MENU_GIF_URL = "https://file.dnuz.top/jz91ua.mp4";
const MENU_VOICE_URL = "https://file.dnuz.top/yw08qz.mpeg"; // original menu song (user-provided)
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
                headers: { 'user-agent': 'Zero-MD/1.0' }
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
      <text x="640" y="320" text-anchor="middle" font-family="Arial,sans-serif" font-size="76" font-weight="700" fill="#fff">▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱</text>
      <text x="640" y="395" text-anchor="middle" font-family="Arial,sans-serif" font-size="30" letter-spacing="8" fill="${accent}">OFFICIAL MENU</text>
      <rect x="510" y="440" width="260" height="6" rx="3" fill="${accent}"/>
    </svg>`);
}

export async function getMenuImage() {
    try {
        // Use the exact same configured menu image every time; no random rotation.
        const data = await downloadBuffer(MENU_IMAGE_URL, MAX_IMAGE_BYTES, 2, 10000);
        return await sharp(data).rotate().jpeg({ quality: 88 }).toBuffer();
    } catch (error) {
        console.error('[MENU IMAGE] Configured image unavailable; using branded fallback:', error?.message || error);
        return sharp(makeFallbackSvg(0)).jpeg({ quality: 88 }).toBuffer();
    }
}

let localVoiceCache = null;
const deadUrls = new Set();
async function getMenuVoice() {
    // Bundled original menu song (Opus OGG) — plays as a real voice note.
    // The remote .mpeg sent with an ogg mimetype never played.
    if (localVoiceCache) return localVoiceCache;
    try {
        const { MENU_VOICE_BASE64 } = await import('./menu-voice-data.js');
        localVoiceCache = Buffer.from(MENU_VOICE_BASE64, 'base64');
        return localVoiceCache;
    } catch {}
    const candidates = [MENU_VOICE_URL, process.env.DEFAULT_AUDIO_URL].filter(Boolean);
    let lastError;
    for (const url of [...new Set(candidates)]) {
        if (deadUrls.has(url)) continue;
        try {
            return await downloadBuffer(url, MAX_AUDIO_BYTES, 1, 8000);
        } catch (error) {
            lastError = error;
            if (/HTTP 404/.test(error?.message || '')) deadUrls.add(url);
        }
    }
    throw lastError || new Error('No menu voice-note source configured');
}


function xmlEscape(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function wrapMenuText(menuText, maxChars = 52) {
    const output = [];
    for (const raw of String(menuText || '').split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) {
            output.push({ text: '', type: 'space' });
            continue;
        }
        const heading = /^\*.+\*$/.test(line);
        const cleaned = line.replace(/^\*/, '').replace(/\*$/, '').replace(/`/g, '').replace(/^>\s*/, '').trim();
        const type = heading ? 'heading' : (cleaned.startsWith('▫️') ? 'command' : 'normal');
        let remaining = cleaned;
        while (remaining.length > maxChars) {
            let cut = remaining.lastIndexOf(' ', maxChars);
            if (cut < Math.floor(maxChars * 0.55)) cut = maxChars;
            output.push({ text: remaining.slice(0, cut), type });
            remaining = (type === 'command' ? '   ' : '  ') + remaining.slice(cut).trim();
        }
        output.push({ text: remaining, type });
    }
    return output;
}

async function makeCompleteMenuImage(menuText) {
    const header = await getMenuImage();
    const width = 1080;
    const headerHeight = 430;
    const rows = wrapMenuText(menuText, 52);
    const lineHeight = 43;
    const top = 62;
    const bottom = 65;
    const panelHeight = Math.max(500, top + rows.reduce((sum, row) => sum + (row.type === 'space' ? 19 : row.type === 'heading' ? 58 : lineHeight), 0) + bottom);
    const height = headerHeight + panelHeight;

    let y = top;
    const textNodes = [];
    for (const row of rows) {
        if (row.type === 'space') {
            y += 19;
            continue;
        }
        if (row.type === 'heading') {
            y += 17;
            textNodes.push('<text x="72" y="' + y + '" font-family="Arial, Noto Sans, sans-serif" font-size="34" font-weight="700" fill="#8fe9ff">' + xmlEscape(row.text) + '</text>');
            y += 41;
            continue;
        }
        const isCommand = row.type === 'command';
        textNodes.push('<text x="76" y="' + y + '" font-family="Arial, Noto Sans, sans-serif" font-size="29" font-weight="' + (isCommand ? '500' : '400') + '" fill="#f4f7fb">' + xmlEscape(row.text) + '</text>');
        y += lineHeight;
    }

    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + panelHeight + '" viewBox="0 0 ' + width + ' ' + panelHeight + '">' +
      '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#071b2b"/><stop offset="1" stop-color="#123d4b"/></linearGradient><linearGradient id="accent" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#16b9d4"/><stop offset="1" stop-color="#7b61ff"/></linearGradient></defs>' +
      '<rect width="100%" height="100%" rx="28" fill="url(#bg)"/><rect x="0" y="0" width="' + width + '" height="12" fill="url(#accent)"/>' +
      '<rect x="48" y="30" width="984" height="' + (panelHeight - 60) + '" rx="22" fill="#0c2938" opacity=".76"/>' +
      textNodes.join('') +
      '<rect x="72" y="' + (panelHeight - 35) + '" width="936" height="4" rx="2" fill="url(#accent)" opacity=".8"/></svg>'
    );

    const headerBuffer = await sharp(header).resize(width, headerHeight, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
    return sharp({
        create: { width, height, channels: 3, background: '#071b2b' }
    }).composite([
        { input: headerBuffer, top: 0, left: 0 },
        { input: svg, top: headerHeight, left: 0 }
    ]).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}


function isSelfChat(sock, jid) {
    // The bot's own inbox ("Message yourself" on the bot phone).
    // Interactive (nativeFlow) messages are silently dropped there by
    // WhatsApp — run #845/#846 proved it in both shapes (combined card
    // and text+nativeFlow) — while plain image/audio/text arrive fine.
    // So the self-chat menu is a plain-text list, never a native list.
    const norm = value => String(value || '').toLowerCase().replace(/:\d+(?=@)/, '');
    const target = norm(jid);
    if (!target) return false;
    const own = [sock?.user?.id, sock?.user?.jid, sock?.user?.phoneNumber, sock?.user?.lid, sock?.user?.lidJid]
        .filter(Boolean).map(norm);
    if (own.includes(target)) return true;
    const digits = value => String(value || '').split('@')[0].replace(/[^0-9]/g, '');
    const targetDigits = digits(target);
    return !!targetDigits && own.some(value => digits(value) === targetDigits);
}

export async function sendNativeMenuIntro(sock, jid, m, caption, sections, prefix = '.') {
    // Native list menu for the categories, with Alive and Ping quick
    // reply buttons below it in the same message. Row ids are the menu
    // commands themselves, so a tap arrives as a normal prefixed
    // command message.
    //
    // Delivered as TWO messages in the proven CineSubz shapes, NOT as
    // one image+nativeFlow card: run #845 proved the combined card
    // silently never arrives (no error, no "Waiting" placeholder — the
    // server/client drops it), while the two shapes below are the ones
    // that provably land: a plain image message (CZ poster) and a
    // text+nativeFlow list (CZ selector, user taps it live).
    //   1. plain image + full caption (no nativeFlow)
    //   2. text + footer + nativeFlow (short prompt when the image landed)
    //   3. plain-text numbered fallback if the list send throws
    const rows = (sections || []).flatMap(section => section.rows || []);
    const fallbackLines = rows.map(row => row.title + ' — ' + row.rowId).join('\n');
    // Self-chat (bot's own inbox): no interactive list — WhatsApp drops
    // it silently there. Plain image + plain-text numbered list instead;
    // the user opens a category by typing its command (handled by the
    // menu plugin's `.menu <category>` path, plain text, no nativeFlow).
    //
    // Live test 2026-12-14 22:59 (.testbtn in the self-chat): the legacy
    // ButtonV2 reply buttons (B) and a poll (D) DO render there, while the
    // nativeFlow single_select (C, and E to the LID JID) is silently
    // dropped. So the self-chat menu now ALSO sends the classic
    // `listMessage` (one message, every category as rows — a different
    // container from interactiveMessage, and the dispatcher already routes
    // its listResponseMessage). It is sent BEFORE the plain-text list, so
    // if it drops the list is still there and nothing is lost; if it
    // renders, the menu finally has tappable buttons in the self-chat.
    if (isSelfChat(sock, jid)) {
        const listCaption = String(caption || '').replace('from the native menu below', 'from the list below');
        try {
            const image = await getMenuImage();
            await sock.sendMessage(jid, {
                image,
                mimetype: 'image/jpeg',
                caption: listCaption,
            }, { quoted: m });
        } catch (error) {
            console.error('[MENU CARD] self-chat image send failed:', error?.message || error);
        }
        try {
            const listSections = (sections || []).map(section => ({
                title: section.title || 'COMMAND CATEGORIES',
                rows: (section.rows || []).map(row => ({
                    title: String(row.title || ''),
                    rowId: String(row.rowId || row.id || ''),
                    description: String(row.description || ''),
                })),
            }));
            listSections.push({
                title: 'QUICK ACTIONS',
                rows: [
                    { title: '🟢 Alive', rowId: prefix + 'alive', description: 'Show the bot alive card' },
                    { title: '🏓 Ping', rowId: prefix + 'ping', description: 'Check the bot speed' },
                ],
            });
            await sock.sendMessage(jid, {
                text: '👇 Choose a category from the menu below.',
                title: '✨ Zero MD – Command Center',
                footer: '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱',
                buttonText: '📋 Select a category',
                sections: listSections,
            }, { quoted: m });
        } catch (error) {
            console.error('[MENU CARD] self-chat classic list failed:', error?.message || error);
        }
        const numbered = rows.map((row, index) => `${index + 1}. ${row.title} — \`${row.rowId}\``).join('\n');
        await sock.sendMessage(jid, {
            text: '👇 Choose a category — type its command:\n\n' + numbered + '\n\n🟢 Alive — `' + prefix + 'alive`\n🏓 Ping — `' + prefix + 'ping`',
        }, { quoted: m });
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
        return;
    }
    const nativeFlow = [
        {
            text: '📋 Select Category',
            sections: (sections || []).map(section => ({
                title: section.title || 'COMMAND CATEGORIES',
                rows: (section.rows || []).map(row => ({
                    title: String(row.title || ''),
                    description: String(row.description || ''),
                    id: String(row.rowId || row.id || ''),
                })),
            })),
        },
        { text: '🟢 Alive', id: prefix + 'alive' },
        { text: '🏓 Ping', id: prefix + 'ping' },
    ];
    const footer = '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱';
    let imageSent = false;
    try {
        const image = await getMenuImage();
        await sock.sendMessage(jid, {
            image,
            mimetype: 'image/jpeg',
            caption,
        }, { quoted: m });
        imageSent = true;
    } catch (error) {
        console.error('[MENU CARD] image send failed:', error?.message || error);
    }
    try {
        await sock.sendMessage(jid, {
            text: imageSent ? '👇 Choose a category from the menu below.' : caption,
            footer,
            nativeFlow,
        }, { quoted: m });
    } catch (error) {
        console.error('[MENU CARD] text+nativeFlow failed:', error?.message || error);
        // Text fallback: every category stays reachable by typing it.
        await sock.sendMessage(jid, {
            text: caption + '\n\n' + fallbackLines,
        }, { quoted: m });
    }

    // Keep the optional voice note as its own message, as in the existing flow.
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

export async function sendMenuMedia(sock, jid, m, menuText, { gif = false, voice = true } = {}) {
    // Artwork and the complete command list are combined into ONE image message.
    try {
        const completeImage = await makeCompleteMenuImage(menuText);
        await sock.sendMessage(jid, {
            image: completeImage,
            mimetype: 'image/jpeg',
            caption: '✨ ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
        }, { quoted: m });
    } catch (error) {
        console.error('[MENU IMAGE] Complete menu image failed:', error?.message || error);
        await sock.sendMessage(jid, { text: menuText }, { quoted: m });
    }

    if (gif) {
        try {
            const video = await downloadBuffer(MENU_GIF_URL, MAX_VIDEO_BYTES, 1, 7000);
            await sock.sendMessage(jid, {
                video,
                gifPlayback: true,
                mimetype: 'video/mp4',
                caption: '✨ ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
            }, { quoted: m });
        } catch {
            console.warn('[MENU MEDIA] Optional GIF unavailable; menu image was already sent.');
        }
    }

    if (voice) {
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
}
