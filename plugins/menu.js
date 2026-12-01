import { sendMenuMedia } from '../lib/menu-media.js';

// Original GOD VOIP MD command menu (no interactive buttons).
export default {
    name: 'menu',
    aliases: ['help', 'commands'],
    desc: 'Show all commands',
    ownerOnly: false,

    async run({ config, prefix, state, sock, jid, m }) {
        const plugins = (state.plugins || [])
            .filter(plugin => !plugin.hidden && plugin.name !== 'menu' && plugin.name !== 'cinesubz2');
        const commands = plugins
            .map(plugin => plugin.name)
            .sort((a, b) => a.localeCompare(b))
            .map(name => '▫️ `' + prefix + name + '`');

        const caption = [
            '📋 *' + config.botName + ' — Menu*',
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
            '*🔌 Plugins*',
            commands.join('\n'),
            '',
            '> ✦ ' + config.botName,
        ].join('\n');

        await sendMenuMedia(sock, jid, m, caption);
    },
};
