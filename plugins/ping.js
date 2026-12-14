// .ping — check bot response speed

export default {
    name: 'ping',
    aliases: ['speed'],
    desc: 'Check bot response speed',
    ownerOnly: false,

    async run({ sock, jid, m, config }) {
        // No message edit here: run #845 showed an edited reply from a
        // linked device renders as "Waiting for this message" on the
        // phone (it cannot apply the edit to the linked device's message
        // in the self-chat). Two plain messages instead.
        const t = Date.now();
        await sock.sendMessage(jid, { text: '🏓 Pinging...' }, { quoted: m });
        const ms = Date.now() - t;
        const result = `🏓 *Pong!*\n⚡ Speed: *${ms} ms*\n\n${config.texts.footer}`;
        await sock.sendMessage(jid, { text: result }, { quoted: m });
    },
};
