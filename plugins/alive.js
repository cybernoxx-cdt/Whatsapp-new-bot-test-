// .alive — premium Zoro MD status card with native actions and audio.
import { formatUptime } from './_utils.js';

const ALIVE_IMAGE_URL = 'https://pomf2.lain.la/f/z1cjo9x8.jpg';
const ALIVE_AUDIO_URL = 'https://pomf2.lain.la/f/hn8lbzok.mp3';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 18 * 1024 * 1024;

async function downloadAsset(url, maxBytes) {
    const response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
        headers: { 'user-agent': 'Zoro-MD/1.0' },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > maxBytes) throw new Error('Asset exceeds configured size limit');
    const data = Buffer.from(await response.arrayBuffer());
    if (!data.length || data.length > maxBytes) throw new Error('Invalid or oversized asset');
    return data;
}

export default {
    name: 'alive',
    aliases: ['online', 'bot'],
    desc: 'Show Zoro MD online status',
    ownerOnly: false,

    async run({ sock, jid, m, config, prefix, state }) {
        const number = String(config.number || '').replace(/[^0-9]/g, '');
        const waLink = config.ownerUrl || (number ? `https://wa.me/${number}` : '');
        const caption = [
            `╭━━━〔 🟢 ${config.botName} 〕━━━╮`,
            '',
            '       ✨ *SYSTEM STATUS: ONLINE*',
            '',
            `├ 🟢 Status      : *ONLINE*`,
            `├ 📞 Auto Call  : *${state.callOn ? 'ON' : 'OFF'}*`,
            `├ ⏱️ Uptime     : *${formatUptime(process.uptime())}*`,
            `├ 🧩 Version    : *${config.version}*`,
            `├ 👑 Owner      : *${config.ownerName}*`,
            `└ 🛠️ Developer  : *${config.developerName || 'Shavendra Dampriya'}*`,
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
            ...(config.repoUrl ? [{ text: '🌐 GitHub', url: config.repoUrl }] : []),
        ];

        let image;
        try {
            image = await downloadAsset(ALIVE_IMAGE_URL, MAX_IMAGE_BYTES);
        } catch (error) {
            console.warn('[ALIVE IMAGE] Download failed:', error?.message || error);
        }

        const card = {
            ...(image ? { image, caption } : { text: caption }),
            footer: `Developed By ${config.developerName || 'Shavendra Dampriya'}`,
            nativeFlow,
        };
        try {
            await sock.sendMessage(jid, card, { quoted: m });
        } catch (error) {
            console.warn('[ALIVE CARD] Interactive card failed; sending text fallback:', error?.message || error);
            await sock.sendMessage(jid, {
                text: caption,
                footer: `Developed By ${config.developerName || 'Shavendra Dampriya'}`,
                nativeFlow,
            }, { quoted: m });
        }

        // Audio is an optional second message: its failure must not cancel the Alive card.
        try {
            const audio = await downloadAsset(ALIVE_AUDIO_URL, MAX_AUDIO_BYTES);
            await sock.sendMessage(jid, {
                audio,
                mimetype: 'audio/mpeg',
                ptt: false,
            }, { quoted: m });
        } catch (error) {
            console.warn('[ALIVE AUDIO] Download/send failed:', error?.message || error);
        }
    },
};
