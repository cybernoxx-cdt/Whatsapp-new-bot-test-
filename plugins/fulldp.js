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

            // Full image on a canvas, never cropped: blurred cover-fill
            // background + the whole picture contained in front of it.
            const makeCanvas = async (W, H) => {
                const background = await sharp(buffer)
                    .rotate()
                    .resize(W, H, { fit: 'cover' })
                    .blur(40)
                    .jpeg({ quality: 80 })
                    .toBuffer();
                const foreground = await sharp(buffer)
                    .rotate()
                    .resize(W, H, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
                    .png()
                    .toBuffer();
                return sharp(background)
                    .composite([{ input: foreground, gravity: 'centre' }])
                    .jpeg({ quality: 88, chromaSubsampling: '4:2:0' })
                    .toBuffer();
            };

            // Prefer the phone-number JID; sock.user.id may be an @lid.
            const rawId = sock.user?.phoneNumber || sock.user?.id || sock.user?.jid;
            if (!rawId) throw new Error('Connected bot identity is unavailable.');
            const botJid = String(rawId).includes('@')
                ? String(rawId).replace(/:\d+(?=@)/, '')
                : String(rawId).replace(/\D/g, '') + '@s.whatsapp.net';

            // Elaina/Baileys generateProfilePicture defaults to 720x720 with
            // sharp fit:'cover' — that centre-crops. Passing explicit canvas
            // dimensions prevents the crop. WhatsApp currently rejects tall
            // profile pictures on some accounts with 'not-acceptable' (406),
            // so fall back to a square full-image canvas, which it accepts.
            let W = 720, H = 1280, mode = 'full tall';
            let finalBuffer = await makeCanvas(W, H);
            try {
                await sock.updateProfilePicture(botJid, finalBuffer, { width: W, height: H });
            } catch (err) {
                const msg = String(err?.message || err);
                const code = err?.output?.statusCode || err?.statusCode;
                if (!/not-acceptable/i.test(msg) && code !== 406) throw err;
                console.log('[SETPP] Tall profile picture rejected (' + msg + '), retrying square full-image canvas');
                W = 720; H = 720; mode = 'full square (tall rejected by WhatsApp)';
                finalBuffer = await makeCanvas(W, H);
                await sock.updateProfilePicture(botJid, finalBuffer, { width: W, height: H });
            }
            const sizeKB = (finalBuffer.length / 1024).toFixed(1);

            await sock.sendMessage(jid, {
                image: finalBuffer,
                caption:
                    '✅ *Profile Picture Updated!*\n\n' +
                    '📐 *Original:* ' + (meta.width || '?') + 'x' + (meta.height || '?') + '\n' +
                    '📐 *Canvas:* ' + W + 'x' + H + '\n' +
                    '📦 *File:* ' + sizeKB + ' KB\n' +
                    '🖼️ *Mode:* ' + mode + '\n\n' +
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
