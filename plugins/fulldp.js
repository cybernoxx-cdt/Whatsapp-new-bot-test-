// =================================================
// 🖼️ FULL PROFILE PICTURE (No Crop, Dominant Background)
// =================================================
import sharp from 'sharp';
import * as B from '@rexxhayanasi/elaina-baileys';

const downloadContentFromMessage =
    B.downloadContentFromMessage ||
    B.default?.downloadContentFromMessage ||
    B.default?.default?.downloadContentFromMessage;

const BOT_NAME = '𝗚𝖮𝖣 𝗩𝖮𝖨𝖯 𝗠𝖣';


export default {
    name: 'setpp',
    aliases: ['fullpp', 'fullprofile'],
    desc: 'Set bot profile picture without cropping',
    ownerOnly: true,

    async run({ sock, m, jid, prefix, isOwner }) {
        try {
            // Owner-only check is also enforced by the central command handler.
            if (!isOwner && !m.key?.fromMe) {
                return await sock.sendMessage(jid, {
                    text: '🔒 මේ command එක owner ට විතරයි.',
                }, { quoted: m });
            }

            if (typeof downloadContentFromMessage !== 'function') {
                throw new Error('Baileys media download function is unavailable.');
            }

            const quoted = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            // Quoted image, or an image sent directly with the command as caption.
            const imageMessage = quoted?.imageMessage || m.message?.imageMessage;
            if (!imageMessage) {
                return await sock.sendMessage(jid, {
                    text: '❌ *Reply to an image!*\n\n> Reply to an image with ' + prefix + 'setpp',
                }, { quoted: m });
            }

            await sock.sendMessage(jid, { react: { text: '⏳', key: m.key } });

            const stream = await downloadContentFromMessage(imageMessage, 'image');
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            const buffer = Buffer.concat(chunks);
            if (!buffer.length) throw new Error('The replied image could not be downloaded.');

            const meta = await sharp(buffer).metadata();
            const W = 720;
            const H = 1280;

            // Pick the resized image's dominant/average colour for the canvas.
            const stats = await sharp(buffer).rotate().resize(50, 50, { fit: 'cover' }).stats();
            const rgb = stats.channels.slice(0, 3).map(channel => Math.max(0, Math.min(255, Math.round(channel.mean))));
            const bgColor = { r: rgb[0], g: rgb[1], b: rgb[2], alpha: 1 };

            const finalBuffer = await sharp(buffer)
                .rotate()
                .resize(W, H, { fit: 'contain', background: bgColor })
                .jpeg({ quality: 85, chromaSubsampling: '4:2:0' })
                .toBuffer();

            // Prefer the phone-number JID; sock.user.id may be an @lid.
            const rawId = sock.user?.phoneNumber || sock.user?.id || sock.user?.jid;
            if (!rawId) throw new Error('Connected bot identity is unavailable.');
            const botJid = String(rawId).includes('@')
                ? String(rawId).replace(/:\d+(?=@)/, '')
                : String(rawId).replace(/\D/g, '') + '@s.whatsapp.net';
            const sizeKB = (finalBuffer.length / 1024).toFixed(1);

            // Elaina/Baileys generateProfilePicture defaults to 720x720 with
            // sharp fit:'cover' — that centre-crops the tall canvas back to a
            // square. Passing the canvas dimensions keeps the full picture.
            await sock.updateProfilePicture(botJid, finalBuffer, { width: W, height: H });

            await sock.sendMessage(jid, {
                image: finalBuffer,
                caption:
                    '✅ *Profile Picture Updated!*\n\n' +
                    '📐 *Original:* ' + (meta.width || '?') + 'x' + (meta.height || '?') + '\n' +
                    '📐 *Canvas:* ' + W + 'x' + H + '\n' +
                    '📦 *File:* ' + sizeKB + ' KB\n' +
                    '🎨 *BG:* rgb(' + rgb.join(', ') + ')\n\n' +
                    '> _Full image displayed without cropping_\n' +
                    '> © ' + BOT_NAME,
            }, { quoted: m });

            await sock.sendMessage(jid, { react: { text: '✅', key: m.key } });
        } catch (err) {
            console.error('[SETPP] Error:', err?.message || err);
            try {
                await sock.sendMessage(jid, {
                    text: '❌ *SetPP Error*\n\n> ' + (err?.message || 'Unknown error'),
                }, { quoted: m });
            } catch {}
            try {
                await sock.sendMessage(jid, { react: { text: '❌', key: m.key } });
            } catch {}
        }
    },
};
