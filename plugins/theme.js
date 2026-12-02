// .theme — native WhatsApp chat theme manager for GOD VOIP MD
// Uses @dnuzi/baileys v0.1.6 native chat-theme helpers and native-flow list menus.

const THEMES = {
    blue: { id: 'Default-Blue@Minimal', label: '🔵 Default Blue' },
    'blue-tonal': { id: 'Default-Blue@Tonal@Minimal', label: '🔹 Default Blue Tonal' },
    emerald: { id: 'Emerald@Minimal', label: '💚 Emerald' },
    'emerald-tonal': { id: 'Emerald@Tonal@Minimal', label: '🟢 Emerald Tonal' },
    pink: { id: 'Pink@Minimal', label: '💗 Pink' },
    red: { id: 'Red@Minimal', label: '❤️ Red' },
    'royal-blue': { id: 'Royal-Blue@Minimal', label: '💙 Royal Blue' },
    purple: { id: 'Tyrian-Purple@Minimal', label: '💜 Tyrian Purple' },
    green: { id: 'WhatsApp-Green@Minimal', label: '🟩 WhatsApp Green' },
};

const chatColors = new Map();
const DEFAULT_LIGHT = 0xFFFFFFFF;
const DEFAULT_DARK = 0xFF111111;

function parseArgb(input) {
    const value = String(input || '').trim();
    const match = value.match(/^(?:#|0x)?([0-9a-f]{8})$/i);
    return match ? Number.parseInt(match[1], 16) >>> 0 : null;
}

function normalizeTarget(value) {
    const raw = String(value || '').trim();
    if (!raw) return null;
    if (/^\d{5,20}@(s\.whatsapp\.net|g\.us|lid)$/.test(raw)) return raw;
    const digits = raw.replace(/^\+/, '');
    if (/^\d{7,16}$/.test(digits)) return digits + '@s.whatsapp.net';
    return null;
}

function isTargetToken(value) {
    return Boolean(normalizeTarget(value));
}

async function applyPreset(sock, targetJid, themeId) {
    if (typeof sock.setChatTheme !== 'function') {
        throw new Error('setChatTheme() is unavailable. Check the installed @dnuzi/baileys version.');
    }
    await sock.setChatTheme(targetJid, themeId);
}

async function applyColor(sock, targetJid, light, dark, doodle) {
    if (typeof sock.setChatThemeColor !== 'function') {
        throw new Error('setChatThemeColor() is unavailable. Check the installed @dnuzi/baileys version.');
    }
    const settings = {
        backgroundLightArgb: light >>> 0,
        backgroundDarkArgb: dark >>> 0,
        isDoodleEnabled: Boolean(doodle),
    };
    await sock.setChatThemeColor(targetJid, settings);
    chatColors.set(targetJid, { light: settings.backgroundLightArgb, dark: settings.backgroundDarkArgb, doodle: settings.isDoodleEnabled });
}

function commandId(prefix, targetJid, action) {
    return prefix + 'theme ' + targetJid + ' ' + action;
}

async function sendThemeMenu(sock, jid, quoted, prefix, targetJid) {
    const presetRows = Object.entries(THEMES).map(([key, theme]) => ({
        title: theme.label,
        description: theme.id,
        id: commandId(prefix, targetJid, 'preset ' + key),
    }));

    const doodleRows = [
        { title: '〰️ Doodle ON', description: 'Show WhatsApp wallpaper doodles', id: commandId(prefix, targetJid, 'doodle on') },
        { title: '◻️ Doodle OFF', description: 'Use a plain chat background', id: commandId(prefix, targetJid, 'doodle off') },
    ];

    await sock.sendMessage(jid, {
        text: '🎨 *GOD VOIP MD — CHAT THEME MANAGER*\n\n' +
            '*Target:* ' + targetJid + '\n' +
            'Select a preset or change the doodle setting below.\n\n' +
            'Custom color: ' + prefix + 'theme ' + targetJid + ' color #AARRGGBB\n' +
            'Example: ' + prefix + 'theme ' + targetJid + ' color #FFFF0000',
        footer: '✦ GOD VOIP MD',
        nativeFlow: [
            { text: '🎨 Select Theme', sections: [{ title: 'Official WhatsApp Presets', rows: presetRows }] },
            { text: '〰️ Doodle Setting', sections: [{ title: 'Wallpaper Doodles', rows: doodleRows }] },
        ],
    }, { quoted });
}

export default {
    name: 'theme',
    aliases: ['chattheme'],
    category: 'tools',
    desc: 'Targeted chat theme presets, custom ARGB colors and doodle controls',
    ownerOnly: false,

    async run({ sock, jid, m, args = [], prefix, reply }) {
        const input = [...args].map(value => String(value));
        let targetJid = jid;

        // Target can be supplied as a phone number/JID, a mentioned user, or a replied-to user.
        if (isTargetToken(input[0])) {
            targetJid = normalizeTarget(input.shift());
        } else if (m?.mentionedJid?.[0]) {
            targetJid = m.mentionedJid[0];
        } else if (m?.quoted?.sender) {
            targetJid = m.quoted.sender;
        }

        const action = String(input.shift() || '').toLowerCase().replace(/_/g, '-');
        const subAction = String(input.shift() || '').toLowerCase().replace(/_/g, '-');

        try {
            if (!action) {
                await sendThemeMenu(sock, jid, m, prefix, targetJid);
                return;
            }

            if (action === 'preset') {
                const theme = THEMES[subAction];
                if (!theme) {
                    await reply('❌ Unknown preset. Use ' + prefix + 'theme to open the selection menu.');
                    return;
                }
                await applyPreset(sock, targetJid, theme.id);
                await reply('✅ *Theme setting sent*\n🎨 ' + theme.label + '\n🎯 Target: ' + targetJid +
                    '\n\n> ✦ GOD VOIP MD');
                return;
            }

            if (THEMES[action]) {
                await applyPreset(sock, targetJid, THEMES[action].id);
                await reply('✅ *Theme setting sent*\n🎨 ' + THEMES[action].label +
                    '\n🎯 Target: ' + targetJid + '\n\n> ✦ GOD VOIP MD');
                return;
            }

            if (['color', 'custom', 'argb'].includes(action)) {
                const light = parseArgb(subAction);
                const dark = parseArgb(input[0]) ?? light;
                if (light === null) {
                    await reply('🎨 *Custom ARGB Background*\n\nUse 8-digit ARGB: ' +
                        prefix + 'theme ' + targetJid + ' color #FFFF0000\n\nFormat: #AARRGGBB');
                    return;
                }
                const previous = chatColors.get(targetJid);
                await applyColor(sock, targetJid, light, dark, previous?.doodle ?? true);
                await reply('✅ *Custom theme setting sent*\n🎨 Light: 0x' +
                    light.toString(16).toUpperCase().padStart(8, '0') +
                    '\n🌙 Dark: 0x' + dark.toString(16).toUpperCase().padStart(8, '0') +
                    '\n🎯 Target: ' + targetJid + '\n\n> ✦ GOD VOIP MD');
                return;
            }

            if (action === 'doodle') {
                if (!['on', 'off'].includes(subAction)) {
                    await reply('Use: ' + prefix + 'theme ' + targetJid + ' doodle on|off');
                    return;
                }
                const previous = chatColors.get(targetJid);
                await applyColor(sock, targetJid, previous?.light ?? DEFAULT_LIGHT,
                    previous?.dark ?? DEFAULT_DARK, subAction === 'on');
                await reply('✅ *Doodle ' + subAction.toUpperCase() + '*\n🎯 Target: ' + targetJid);
                return;
            }

            await reply('❌ Unknown option. Use ' + prefix + 'theme to open the native selection menu.');
        } catch (error) {
            console.error('[THEME] Failed:', error);
            await reply('❌ Theme update failed: ' + (error?.message || 'Unknown error'));
        }
    },
};
