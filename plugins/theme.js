// .theme — interactive WhatsApp chat theme picker
import { Button } from '@dnuzi/baileys';

const THEMES = {
    blue: 'Default-Blue@Minimal',
    'blue-tonal': 'Default-Blue@Tonal@Minimal',
    emerald: 'Emerald@Minimal',
    'emerald-tonal': 'Emerald@Tonal@Minimal',
    pink: 'Pink@Minimal',
    red: 'Red@Minimal',
    'royal-blue': 'Royal-Blue@Minimal',
    purple: 'Tyrian-Purple@Minimal',
    green: 'WhatsApp-Green@Minimal',
};

const LABELS = {
    blue: '🔵 Default Blue', emerald: '💚 Emerald', pink: '💗 Pink',
    'blue-tonal': '🔹 Blue Tonal', 'emerald-tonal': '🟢 Emerald Tonal',
    red: '❤️ Red', 'royal-blue': '💙 Royal Blue',
    purple: '💜 Tyrian Purple', green: '🟩 WhatsApp Green',
};

const chatColors = new Map();
const DEFAULT_LIGHT = 0xFFFFFFFF;
const DEFAULT_DARK = 0xFF111111;

function parseArgb(input) {
    const value = String(input || '').trim();
    if (/^#[0-9a-f]{8}$/i.test(value)) return Number.parseInt(value.slice(1), 16) >>> 0;
    if (/^0x[0-9a-f]{8}$/i.test(value)) return Number.parseInt(value.slice(2), 16) >>> 0;
    if (/^[0-9a-f]{8}$/i.test(value)) return Number.parseInt(value, 16) >>> 0;
    return null;
}

async function applyPreset(sock, jid, themeId) {
    if (typeof sock.setChatTheme !== 'function') throw new Error('setChatTheme() is unavailable in this Baileys build.');
    await sock.setChatTheme(jid, themeId);
}

async function applyColor(sock, jid, light, dark, doodle) {
    if (typeof sock.setChatThemeColor !== 'function') throw new Error('setChatThemeColor() is unavailable in this Baileys build.');
    await sock.setChatThemeColor(jid, {
        backgroundLightArgb: light >>> 0,
        backgroundDarkArgb: dark >>> 0,
        isDoodleEnabled: doodle,
    });
    chatColors.set(jid, { light: light >>> 0, dark: dark >>> 0, doodle });
}

export default {
    name: 'theme',
    aliases: ['chattheme'],
    category: 'tools',
    desc: 'Preset themes, custom ARGB backgrounds and doodle controls',
    ownerOnly: false,

    async run({ sock, jid, m, args, prefix, reply }) {
        const choice = String(args[0] || '').toLowerCase().replace(/_/g, '-');

        try {
            if (['color', 'custom', 'argb'].includes(choice)) {
                const argb = parseArgb(args[1]);
                if (argb === null) {
                    await reply('🎨 *Custom ARGB Background*\n\nUse an 8-digit ARGB value:\n' +
                        prefix + 'theme color #FFFF0000\n' +
                        prefix + 'theme color 0xFF112233\n\nFormat: #AARRGGBB');
                    return;
                }
                const previous = chatColors.get(jid);
                await applyColor(sock, jid, argb, argb, previous?.doodle ?? true);
                await reply('✅ *Custom background applied!*\n🎨 ARGB: 0x' +
                    argb.toString(16).toUpperCase().padStart(8, '0') + '\n\n> ✦ GOD VOIP MD');
                return;
            }

            if (choice === 'doodle') {
                const state = String(args[1] || '').toLowerCase();
                if (!['on', 'off'].includes(state)) {
                    await reply('Use: ' + prefix + 'theme doodle on\nOr: ' + prefix + 'theme doodle off');
                    return;
                }
                const previous = chatColors.get(jid);
                await applyColor(sock, jid, previous?.light ?? DEFAULT_LIGHT,
                    previous?.dark ?? DEFAULT_DARK, state === 'on');
                await reply('✅ Chat doodle pattern: *' + state.toUpperCase() + '*');
                return;
            }

            if (choice && THEMES[choice]) {
                await applyPreset(sock, jid, THEMES[choice]);
                await reply('✅ *Chat theme updated!*\n🎨 Theme: *' + LABELS[choice] + '*\n\n> ✦ GOD VOIP MD');
                return;
            }

            if (choice) {
                await reply('❌ Unknown theme option.\n\n*Preset themes:* ' +
                    Object.keys(THEMES).join(', ') + '\n*Custom:* ' + prefix +
                    'theme color #AARRGGBB\n*Doodle:* ' + prefix + 'theme doodle on/off');
                return;
            }

            const body = '🎨 *GOD VOIP MD — CHAT THEMES*\n\n' +
                'Choose a preset theme below.\n\n' +
                '🖌️ Custom ARGB: ' + prefix + 'theme color #FFFF0000\n' +
                '〰️ Doodle ON/OFF: ' + prefix + 'theme doodle on/off\n\n' +
                'Other presets: ' + Object.keys(THEMES)
                    .filter(k => !['blue', 'emerald', 'pink'].includes(k)).join(' • ');

            await new Button(sock)
                .setBody(body)
                .setFooter('✦ GOD VOIP MD')
                .reply('🔵 Blue', prefix + 'theme blue')
                .reply('💚 Emerald', prefix + 'theme emerald')
                .reply('💗 Pink', prefix + 'theme pink')
                .send(jid, { quoted: m });
        } catch (error) {
            console.error('[THEME] Failed:', error);
            await reply('❌ Theme update failed: ' + (error?.message || 'Unknown error'));
        }
    },
};
