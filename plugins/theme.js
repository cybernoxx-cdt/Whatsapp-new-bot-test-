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
    blue: '🔵 Default Blue',
    emerald: '💚 Emerald',
    pink: '💗 Pink',
    'blue-tonal': '🔹 Blue Tonal',
    'emerald-tonal': '🟢 Emerald Tonal',
    red: '❤️ Red',
    'royal-blue': '💙 Royal Blue',
    purple: '💜 Tyrian Purple',
    green: '🟩 WhatsApp Green',
};

async function applyTheme(sock, jid, themeId) {
    if (typeof sock.setChatTheme === 'function') {
        await sock.setChatTheme(jid, themeId);
        return;
    }

    // Compatibility fallback for builds where the helper is not exposed.
    await sock.relayMessage(jid, {
        protocolMessage: {
            type: 34,
            chatThemeSetting: {
                settingTimestampMs: Date.now(),
                colorSchemeId: themeId,
            },
        },
    }, {
        additionalAttributes: { type: 'media' },
    });
}

export default {
    name: 'theme',
    aliases: ['chattheme'],
    category: 'tools',
    desc: 'Choose a WhatsApp chat theme with reply buttons',
    ownerOnly: false,

    async run({ sock, jid, m, args, prefix, reply }) {
        const choice = String(args[0] || '').toLowerCase().replace(/_/g, '-');

        if (choice && THEMES[choice]) {
            await applyTheme(sock, jid, THEMES[choice]);
            await reply(
                '✅ *Chat theme updated!*\n' +
                '🎨 Theme: *' + LABELS[choice] + '*\n\n' +
                '> ✦ GOD VOIP MD'
            );
            return;
        }

        if (choice) {
            await reply(
                '❌ Unknown theme.\n\n' +
                '*Available:* ' + Object.keys(THEMES).join(', ') +
                '\n\nExample: ' + prefix + 'theme royal-blue'
            );
            return;
        }

        const body =
            '🎨 *GOD VOIP MD — CHAT THEMES*\n\n' +
            'Tap a button below to apply a theme to this chat.\n\n' +
            'Other themes: ' + Object.keys(THEMES).filter(k => !['blue', 'emerald', 'pink'].includes(k)).join(' • ') +
            '\n\nUse ' + prefix + 'theme <name> for the other themes.';

        const buttons = [
            { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '🔵 Blue', id: prefix + 'theme blue' }) },
            { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '💚 Emerald', id: prefix + 'theme emerald' }) },
            { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: '💗 Pink', id: prefix + 'theme pink' }) },
        ];

        try {
            await new Button(sock)
                .setBody(body)
                .setFooter('✦ GOD VOIP MD')
                .reply('🔵 Blue', prefix + 'theme blue')
                .reply('💚 Emerald', prefix + 'theme emerald')
                .reply('💗 Pink', prefix + 'theme pink')
                .send(jid, { quoted: m });
        } catch (error) {
            // Keep the command usable if the fluent builder is unavailable.
            await sock.sendMessage(jid, {
                text: body,
                footer: '✦ GOD VOIP MD',
                interactiveButtons: buttons,
            }, { quoted: m });
        }
    },
};
