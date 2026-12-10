import { sendMenuMedia } from '../lib/menu-media.js';

// Zero MD command menu grouped by plugin category.
export default {
    name: 'menu',
    aliases: ['help', 'commands'],
    desc: 'Show all commands',
    ownerOnly: false,

    async run({ config, prefix, state, sock, jid, m }) {
        const plugins = (state.plugins || [])
            .filter(plugin => !plugin.hidden && plugin.name !== 'menu' && plugin.name !== 'cinesubz2');
        const groups = new Map();
        for (const plugin of plugins) {
            const category = String(plugin.category || 'general').toLowerCase();
            if (!groups.has(category)) groups.set(category, []);
            groups.get(category).push(plugin.name);
        }
        const categoryLabels = {
            menu: '🧩 Interactive & Menu',
            download: '📥 Download',
            tools: '🛠️ Tools',
            fun: '🎭 Fun',
            group: '👥 Group',
            owner: '👑 Owner',
            general: '🔌 General'
        };
        const commands = [...groups.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([category, names]) => {
                const heading = categoryLabels[category] || ('🔹 ' + category.toUpperCase());
                return '*' + heading + '*\n' + names.sort((a, b) => a.localeCompare(b))
                    .map(name => '▫️ `' + prefix + name + '`').join('\n');
            }).join('\n\n');

        const caption = [
            '👋 Hey ' + (m?.pushName || m?.verifiedBizName || 'there') + '!',
            '✨ *' + config.botName + ' Command Menu*',
            '',
            '*📞 Auto call*',
            '▫️ `' + prefix + 'call on` — enable auto call',
            '▫️ `' + prefix + 'call off` — disable auto call',
            '▫️ `' + prefix + 'call` — check status',
            '▫️ `' + prefix + 'call-menu` — call menu',
            '',
            '*🎬 CineSubz*',
            '▫️ `' + prefix + 'cz` — CineSubz (Classic)',
            '▫️ `' + prefix + 'cz2` — CineSubz 2 (New API)',
            '',
            commands,
            '',
            '> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱',
        ].join('\n');

        await sendMenuMedia(sock, jid, m, caption);
    },
};
