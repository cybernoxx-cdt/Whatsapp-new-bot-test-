// Elaina Baileys features: album messages, channel helpers, call links,
// profile photo, and group calls. Owner-only where the action changes the
// linked account or starts a call.
import { downloadContentFromMessage } from '@rexxhayanasi/elaina-baileys';

const HELP = (prefix) => [
    '✨ *ELAINA FEATURES*',
    '',
    `▫️ \`${prefix}album <image-url> <image-url> [...]\` — send 2-10 images/videos as one album`,
    `▫️ \`${prefix}channel info <channel-jid>\` — channel metadata`,
    `▫️ \`${prefix}channel follow|unfollow <channel-jid>\` — owner`,
    `▫️ \`${prefix}calllink audio|video\` — create a WhatsApp call link (owner)`,
    `▫️ \`${prefix}setpp\` — reply to an image to set the bot profile photo (owner)`,
    `▫️ \`${prefix}gcall\` — group call in this group with saved .tourl media (owner)`,
    `▫️ \`${prefix}elaina\` — this help`,
].join('\n');

function unwrap(message) {
    let current = message || {};
    for (let i = 0; i < 8; i++) {
        const next = current.ephemeralMessage?.message || current.viewOnceMessage?.message ||
            current.viewOnceMessageV2?.message || current.documentWithCaptionMessage?.message;
        if (!next) break;
        current = next;
    }
    return current;
}

function quotedImageNode(m) {
    const inner = unwrap(m?.message);
    if (inner.imageMessage) return inner.imageMessage;
    for (const type of ['extendedTextMessage', 'imageMessage', 'videoMessage', 'documentMessage']) {
        const quoted = inner?.[type]?.contextInfo?.quotedMessage;
        const node = unwrap(quoted)?.imageMessage;
        if (node) return node;
    }
    return null;
}

async function downloadImage(node) {
    const stream = await downloadContentFromMessage(node, 'image');
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        total += chunk.length;
        if (total > 12 * 1024 * 1024) throw new Error('Profile image exceeds 12 MB.');
        chunks.push(Buffer.from(chunk));
    }
    const buffer = Buffer.concat(chunks);
    if (!buffer.length) throw new Error('Downloaded image is empty.');
    return buffer;
}

export default {
    name: 'elaina',
    aliases: ['album', 'channel', 'calllink', 'setpp', 'gcall'],
    category: 'tools',
    desc: 'Elaina features: album, channel, call link, profile photo, group call',
    ownerOnly: false,

    async run(ctx) {
        const { sock, jid, m, args = [], prefix, reply, isOwner, command } = ctx;
        const action = command === 'elaina' ? String(args[0] || 'help').toLowerCase() : command;
        const rest = command === 'elaina' ? args.slice(1) : args;

        try {
            if (action === 'help' || action === 'elaina') {
                return reply(HELP(prefix));
            }

            if (action === 'album') {
                const urls = rest.filter(value => /^https?:\/\/\S+$/i.test(value));
                if (urls.length < 2 || urls.length > 10 || urls.length !== rest.length) {
                    return reply(`🖼️ *ALBUM*\n\nUsage: \`${prefix}album <url> <url> [...]\`\n2-10 direct image/video URLs.`);
                }
                const album = urls.map(url => /\.(mp4|mov|webm)(\?|$)/i.test(url)
                    ? { video: { url } }
                    : { image: { url } });
                await sock.sendMessage(jid, { album }, { quoted: m });
                return;
            }

            if (action === 'channel') {
                const sub = String(rest[0] || 'info').toLowerCase();
                const channelJid = String(rest[1] || '').trim();
                if (!/^\d+@newsletter$/.test(channelJid)) {
                    return reply(`📢 *CHANNEL*\n\nUsage:\n\`${prefix}channel info <id>@newsletter\`\n\`${prefix}channel follow|unfollow <id>@newsletter\``);
                }
                if (sub === 'info') {
                    const metadata = await sock.newsletterMetadata('jid', channelJid);
                    const thread = metadata?.thread_metadata || {};
                    return reply([
                        '📢 *CHANNEL INFO*',
                        `Name: ${thread.name?.text || thread.name || 'unknown'}`,
                        `Handle: ${thread.handle ? '@' + thread.handle : 'unknown'}`,
                        `Subscribers: ${thread.subscribers_count ?? 'unknown'}`,
                        `JID: ${channelJid}`,
                    ].join('\n'));
                }
                if (sub === 'follow' || sub === 'unfollow') {
                    if (!isOwner) return reply('🔒 Owner only.');
                    if (sub === 'follow') await sock.newsletterFollow(channelJid);
                    else await sock.newsletterUnfollow(channelJid);
                    return reply(`✅ Channel ${sub === 'follow' ? 'followed' : 'unfollowed'}: ${channelJid}`);
                }
                return reply(HELP(prefix));
            }

            if (action === 'calllink') {
                if (!isOwner) return reply('🔒 Owner only.');
                const kind = String(rest[0] || 'audio').toLowerCase() === 'video' ? 'video' : 'audio';
                const token = await sock.createCallLink(kind);
                const base = kind === 'video'
                    ? 'https://call.whatsapp.com/video/'
                    : 'https://call.whatsapp.com/voice/';
                return reply(`📞 *${kind.toUpperCase()} CALL LINK*\n${base}${token}`);
            }

            if (action === 'setpp') {
                if (!isOwner) return reply('🔒 Owner only.');
                const node = quotedImageNode(m);
                if (!node) return reply(`🖼️ Reply to an image with \`${prefix}setpp\` to set the bot profile photo.`);
                const buffer = await downloadImage(node);
                await sock.updateProfilePicture(sock.user.id, buffer);
                return reply('✅ Bot profile photo updated.');
            }

            if (action === 'gcall') {
                if (!isOwner) return reply('🔒 Owner only.');
                if (!jid.endsWith('@g.us')) return reply('👥 Use .gcall inside a group.');
                // Reuse the manual-call media pipeline through the shared
                // command state is not exposed to plugins, so group calls
                // require an explicit media URL argument for now.
                const url = rest.find(value => /^https?:\/\/\S+$/i.test(value));
                if (!url) {
                    return reply(`👥 *GROUP CALL*\n\nUsage: \`${prefix}gcall <audio-or-video-url>\`\nThe call plays that media to the group and ends when it finishes.`);
                }
                if (typeof ctx.state?.dialGroup !== 'function') {
                    return reply('⚠️ Group call is unavailable in this runtime. No call was started.');
                }
                await reply('📞 Starting group call…');
                const call = await ctx.state.dialGroup(jid, url);
                return reply('✅ Group call started: ' + (call.callId || call.id || 'active'));
            }

            return reply(HELP(prefix));
        } catch (error) {
            return reply('❌ Elaina feature failed: ' + String(error?.message || error).slice(0, 240));
        }
    },
};
