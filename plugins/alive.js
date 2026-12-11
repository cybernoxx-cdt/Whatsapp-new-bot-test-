// .alive — premium Zero MD status card with native actions and audio.
import { formatUptime } from './_utils.js';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';

const ALIVE_IMAGE_URL = 'https://pomf2.lain.la/f/z1cjo9x8.jpg';
const ALIVE_AUDIO_URL = 'https://pomf2.lain.la/f/hn8lbzok.mp3';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_AUDIO_BYTES = 18 * 1024 * 1024;

async function convertToVoiceNote(input) {
    if (!ffmpegPath) throw new Error('FFmpeg binary is unavailable');
    return new Promise((resolve, reject) => {
        const ffmpeg = spawn(ffmpegPath, [
            '-hide_banner', '-loglevel', 'error',
            '-i', 'pipe:0',
            '-vn', '-ac', '1', '-ar', '48000',
            '-c:a', 'libopus', '-b:a', '32k',
            '-vbr', 'on', '-application', 'voip',
            '-f', 'ogg', 'pipe:1',
        ], { stdio: ['pipe', 'pipe', 'pipe'] });

        const output = [];
        let outputSize = 0;
        let errorOutput = '';
        ffmpeg.stdout.on('data', chunk => {
            outputSize += chunk.length;
            if (outputSize > MAX_AUDIO_BYTES) {
                ffmpeg.kill('SIGKILL');
                reject(new Error('Converted voice note exceeds size limit'));
                return;
            }
            output.push(chunk);
        });
        ffmpeg.stderr.on('data', chunk => {
            errorOutput = (errorOutput + chunk.toString()).slice(-4000);
        });
        ffmpeg.once('error', reject);
        ffmpeg.once('close', code => {
            if (code !== 0) return reject(new Error(`FFmpeg conversion failed (${code}): ${errorOutput}`));
            const result = Buffer.concat(output);
            if (!result.length || result.toString('ascii', 0, 4) !== 'OggS') {
                return reject(new Error('FFmpeg did not produce a valid OGG voice note'));
            }
            resolve(result);
        });
        ffmpeg.stdin.on('error', error => {
            if (error.code !== 'EPIPE') reject(error);
        });
        ffmpeg.stdin.end(input);
    });
}

async function downloadAsset(url, maxBytes) {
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

        // Copy/open are cta buttons and ping/menu/owner are quick replies;
        // mixing both kinds in one message renders as "unsupported", so
        // they go in two cards: owner actions on the alive card, then the
        // quick replies right below it.
        const ownerButtons = [
            ...(number ? [{ text: '📋 Copy Owner Number', copy: `+${number}` }] : []),
            ...(waLink ? [{ text: '💬 Open WhatsApp', url: waLink }] : []),
        ];
        const quickButtons = [
            { text: '🏓 Ping Test', id: `${prefix}ping` },
            { text: '📜 Command Menu', id: `${prefix}menu` },
            { text: '👑 Owner', id: `${prefix}owner` },
        ];
        const nativeFlow = ownerButtons.length ? ownerButtons : quickButtons;

        let image;
        try {
            image = await downloadAsset(ALIVE_IMAGE_URL, MAX_IMAGE_BYTES);
        } catch (error) {
            console.warn('[ALIVE IMAGE] Download failed:', error?.message || error);
        }

        const card = {
            ...(image ? { image, caption } : { text: caption }),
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

        if (ownerButtons.length) {
            try {
                await sock.sendMessage(jid, {
                    text: '👇 *Quick Actions*',
                    nativeFlow: quickButtons,
                }, { quoted: m });
            } catch (error) {
                console.warn('[ALIVE BUTTONS] Quick actions failed:', error?.message || error);
            }
        }

        // Audio is an optional second message: its failure must not cancel the Alive card.
        try {
            const sourceAudio = await downloadAsset(ALIVE_AUDIO_URL, MAX_AUDIO_BYTES);
            const audio = await convertToVoiceNote(sourceAudio);
            await sock.sendMessage(jid, {
                audio,
                mimetype: 'audio/ogg; codecs=opus',
                ptt: true,
            }, { quoted: m });
        } catch (error) {
            console.warn('[ALIVE AUDIO] Download/send failed:', error?.message || error);
        }
    },
};
