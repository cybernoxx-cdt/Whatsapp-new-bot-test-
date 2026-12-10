// .owner — owner contact plus advanced native-flow actions.

export default {
    name: 'owner',
    aliases: ['creator'],
    desc: 'Show owner contact and quick actions',
    ownerOnly: true,

    async run({ sock, jid, m, config, prefix }) {
        const number = String(config.number || '').replace(/[^0-9]/g, '');
        if (!number) {
            await sock.sendMessage(jid, { text: '⚠️ Owner number is not configured.' }, { quoted: m });
            return;
        }

        const waLink = config.ownerUrl || `https://wa.me/${number}`;
        const vcard = [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `FN:${config.ownerName}`,
            `ORG:${config.botName};`,
            `TEL;type=CELL;type=VOICE;waid=${number}:+${number}`,
            'END:VCARD',
        ].join('\\n');

        await sock.sendMessage(
            jid,
            { contacts: { displayName: config.ownerName, contacts: [{ vcard }] } },
            { quoted: m },
        );

        await sock.sendMessage(jid, {
            text: [
                `╭━━━〔 👑 ${config.botName} · OWNER 〕━━━╮`,
                '',
                `👤 *Owner:* ${config.ownerName}`,
                `🛠️ *Developer:* ${config.developerName || 'Shavendra Dampriya'}`,
                `📱 *Number:* +${number}`,
                '',
                '*Choose an action below:*',
                '',
                config.texts.footer,
            ].join('\\n'),
            footer: `Developed By ${config.developerName || 'Shavendra Dampriya'}`,
            nativeFlow: [
                { text: '📋 Copy Owner Number', copy: `+${number}` },
                { text: '🔗 Copy WhatsApp Link', copy: waLink },
                { text: '💬 Open WhatsApp', url: waLink },
                { text: '🏓 Ping Test', id: `${prefix}ping` },
                ...(config.repoUrl ? [{ text: '🌐 Open GitHub', url: config.repoUrl }] : []),
            ],
        }, { quoted: m });
    },
};
