// .gtheme — Zero MD group chat wallpaper (stock image) manager
// Group-only: sets the GROUP wallpaper for everyone via CHAT_THEME_SETTING
// (lib/chat-theme.js). WhatsApp clients render the "changed the chat theme
// for everyone" system message themselves. The bot must be a group admin,
// otherwise clients silently ignore the setting.

import { applyChatTheme, stockImageSetting, clearThemeSetting } from '../lib/chat-theme.js';

// Stock wallpaper ids seen working in the wild (screenshot-verified names).
// Short names map to the full stock id; a full wallpaper_* id can be typed directly.
const WALLPAPERS = {
    'copper-blue': { id: 'wallpaper_copper_blue', label: 'Copper Blue' },
    'sunset-icebergs': { id: 'wallpaper_sunset_icebergs_greenland', label: 'Sunset Icebergs (Greenland)' },
    'kauai-shore': { id: 'wallpaper_kauai_shore_hawaii', label: 'Kauai Shore (Hawaii)' },
    'beach-palm': { id: 'wallpaper_beach_palm_trees', label: 'Beach Palm Trees' },
};

function resolveWallpaper(input) {
    const raw = String(input || '').trim().toLowerCase().replace(/_/g, '-');
    if (!raw) return null;
    if (WALLPAPERS[raw]) return WALLPAPERS[raw];
    const full = 'wallpaper-' + raw;
    const hit = Object.values(WALLPAPERS).find(w => w.id.replace(/_/g, '-') === full);
    if (hit) return hit;
    // Full id typed directly, or a numeric stock id like wallpaper_1
    if (/^wallpaper-[a-z0-9-]+$/.test(full)) return { id: full.replace(/-/g, '_'), label: full };
    return null;
}

function listText(prefix) {
    const lines = Object.entries(WALLPAPERS).map(([key, w]) => `• \`${w.id}\` — ${w.label} (short: ${prefix}gtheme wallpaper ${key})`);
    return '🖼️ *Zero MD — GROUP WALLPAPERS*\n\n' + lines.join('\n') +
        '\n\n*Usage:*\n' + prefix + 'gtheme wallpaper <name>\n' + prefix + 'gtheme wallpaper reset\n\n' +
        'Example: ' + prefix + 'gtheme wallpaper copper-blue\n' +
        'A full stock id also works: ' + prefix + 'gtheme wallpaper wallpaper_copper_blue\n\n' +
        'ℹ️ An unknown wallpaper id is silently ignored by WhatsApp, so use a name from this list.\n\n> ✦ Zero MD';
}

async function isBotAdmin(sock, groupJid) {
    try {
        const meta = await sock.groupMetadata(groupJid);
        const me = String(sock.user?.id || '').split(':')[0];
        const part = (meta?.participants || []).find(p => {
            const id = String(p?.id || '').split(':')[0];
            const alt = String(p?.phoneNumber || '').split(':')[0];
            return id === me || alt === me;
        });
        return part?.admin === 'admin' || part?.admin === 'superadmin';
    } catch {
        return null; // unknown — let the attempt go through
    }
}

export default {
    name: 'gtheme',
    aliases: ['grouptheme', 'gw'],
    category: 'group',
    desc: 'Change the group chat wallpaper for everyone (stock images)',
    ownerOnly: true,

    async run({ sock, jid, m, args = [], prefix, reply }) {
        if (!String(jid || '').endsWith('@g.us')) {
            await reply('❌ This command works in groups only.');
            return;
        }
        const input = [...args].map(v => String(v));
        const action = String(input.shift() || '').toLowerCase().replace(/_/g, '-');

        try {
            if (!action || action === 'list' || action === 'menu' || action === 'help') {
                await reply(listText(prefix));
                return;
            }

            if (action === 'wallpaper') {
                const name = String(input.shift() || '').toLowerCase();
                if (!name || name === 'list') {
                    await reply(listText(prefix));
                    return;
                }
                if (name === 'reset' || name === 'clear' || name === 'default') {
                    await applyChatTheme(sock, jid, clearThemeSetting());
                    await reply('✅ *Group theme cleared*\nThe group wallpaper was reset to default.\n\n> ✦ Zero MD');
                    return;
                }
                const wp = resolveWallpaper(name);
                if (!wp) {
                    await reply('❌ Unknown wallpaper. Use ' + prefix + 'gtheme wallpaper list to see the available wallpapers.');
                    return;
                }
                const admin = await isBotAdmin(sock, jid);
                if (admin === false) {
                    await reply('❌ The bot must be a group admin to change the group wallpaper. Please make the bot an admin first.');
                    return;
                }
                await applyChatTheme(sock, jid, stockImageSetting(wp.id));
                await reply('✅ *Group wallpaper setting sent*\n🖼️ ' + wp.label + '\n`' + wp.id + '`\n\nWhatsApp will show "changed the chat theme for everyone" in the group.\n\n> ✦ Zero MD');
                return;
            }

            await reply('❌ Unknown option.\n\n' + listText(prefix));
        } catch (error) {
            console.error('[GTHEME] Failed:', error);
            await reply('❌ Group wallpaper update failed: ' + (error?.message || 'Unknown error'));
        }
    },
};
