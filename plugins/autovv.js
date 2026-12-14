// .autovv — turn automatic view-once forwarding to the owner inbox on/off.
// Default is ON. The setting is saved in MongoDB (lib/autovv-settings.js)
// so it survives bot restarts.
import { isAutoVvEnabled, setAutoVvEnabled } from '../lib/autovv-settings.js';

const FOOTER = '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱';

export default {
    name: 'autovv',
    aliases: ['vvauto'],
    desc: 'Turn automatic view-once forwarding to the owner inbox on or off (default ON)',
    category: 'tools',
    ownerOnly: true,

    async run({ reply, args }) {
        const arg = String(args?.[0] || '').toLowerCase().trim();
        if (arg === 'on' || arg === 'off') {
            const next = arg === 'on';
            await setAutoVvEnabled(next);
            return reply(
                `👁️ *Auto View-Once:* ${next ? 'ON ✅' : 'OFF ❌'}\n\n` +
                (next
                    ? 'Incoming view-once media will be forwarded to your inbox automatically.'
                    : 'Incoming view-once media will NOT be forwarded automatically. Reply to a view-once with .vv to recover it manually.') +
                `\n\n${FOOTER}`
            );
        }
        const current = await isAutoVvEnabled(true);
        return reply(
            `👁️ *Auto View-Once:* ${current ? 'ON ✅' : 'OFF ❌'}\n\n` +
            '• *.autovv on* — forward incoming view-once media to your inbox automatically\n' +
            '• *.autovv off* — stop automatic forwarding (manual .vv still works)' +
            `\n\n${FOOTER}`
        );
    },
};
