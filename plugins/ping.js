// .ping — check bot response speed

export default {
    name: 'ping',
    aliases: ['speed'],
    desc: 'Check bot response speed',
    ownerOnly: false,

    async run({ sock, jid, m, config }) {
        // One message, edited in place to the result — the original
        // behaviour. No "Pinging..." text: the message arrives and is
        // edited to show the ping. The edit renders correctly now that
        // replies go to the PN Alt JID (run #845's "Waiting" was the
        // LID-addressed edit); if the edit ever throws, the fallback
        // sends the result as a new message.
        const t = Date.now();
        const sent = await sock.sendMessage(jid, { text: '🏓' }, { quoted: m });
        const ms = Date.now() - t;
        const result = `🏓 *Pong!*\n⚡ Speed: *${ms} ms*\n\n${config.texts.footer}`;
        try {
            await sock.sendMessage(jid, { text: result, edit: sent.key });
        } catch {
            await sock.sendMessage(jid, { text: result }, { quoted: m });
        }
    },
};
