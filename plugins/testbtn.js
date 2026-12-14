// .testbtn — owner-only diagnostic: which button/interactive shapes render
// in THIS chat? Sends one labelled message per candidate shape, so a single
// live run answers the self-chat test matrix. No shape here is assumed to
// work — a silent drop IS a result. Tell Muse which letters (A–E) rendered
// (buttons visible/tappable) and which never arrived, and the winning shape
// gets wired into the menu. Remove this plugin once the menu shape is decided.
//
// Verified against installed @udmodz0/baileys 7.0.4 source
// (src/Utils/MessageBuilder.ts): Button/ButtonV2/Carousel live in that
// module only — they are NOT exported from the package main entry, so the
// site's `import { Button } from '@udmodz0/baileys'` does NOT work. Deep
// import is required (same reason .menu broke in run #838). No separate
// package is needed: the builders ship inside @udmodz0/baileys itself.
import { ButtonV2 } from '@udmodz0/baileys/lib/Utils/MessageBuilder.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FOOTER = 'Zero MD button test';

export default {
    name: 'testbtn',
    desc: 'Owner-only diagnostic: test which button shapes render in this chat',
    category: 'tools',
    ownerOnly: true,

    async run({ sock, jid, m }) {
        const results = [];
        const report = async (letter, ok, detail) => {
            results.push(`${letter}: ${ok ? 'sent' : 'FAILED'}${detail ? ' — ' + detail : ''}`);
        };

        // A — CTA-only interactive (cta_copy). Docs say CTA buttons are
        // "tappable everywhere", including self-chat where quick_reply is
        // greyed out. Tap copies the command; paste + send runs it.
        try {
            await sock.sendMessage(jid, {
                text: 'TEST A — CTA copy button',
                footer: FOOTER,
                nativeFlow: [{ text: '📋 Copy .menu download', copy: '.menu download' }],
            }, { quoted: m });
            await report('A', true);
        } catch (error) {
            await report('A', false, String(error?.message || error).slice(0, 120));
        }
        await sleep(900);

        // B — Legacy reply buttons via ButtonV2 (buttonsMessage, NOT
        // interactiveMessage). Classic format; claimed to render "reliably
        // everywhere". Taps arrive as buttonsResponseMessage and the
        // dispatcher already routes selectedButtonId to commands.
        try {
            await new ButtonV2(sock)
                .setBody('TEST B — Legacy reply buttons (ButtonV2)')
                .setFooter(FOOTER)
                .addButton('🏓 Ping', '.ping')
                .addButton('🟢 Alive', '.alive')
                .send(jid);
            await report('B', true);
        } catch (error) {
            await report('B', false, String(error?.message || error).slice(0, 120));
        }
        await sleep(900);

        // C — Native single_select list (the current menu shape, control).
        // Expected to drop in the self-chat; must render in normal chats.
        try {
            await sock.sendMessage(jid, {
                text: 'TEST C — Native single_select (current menu shape)',
                footer: FOOTER,
                nativeFlow: [{
                    text: '📋 Select',
                    sections: [{
                        title: 'Test',
                        rows: [
                            { title: 'Movies & Downloads', id: '.menu download' },
                            { title: 'Alive', id: '.alive' },
                        ],
                    }],
                }],
            }, { quoted: m });
            await report('C', true);
        } catch (error) {
            await report('C', false, String(error?.message || error).slice(0, 120));
        }
        await sleep(900);

        // D — Poll (different container entirely; untested in self-chat).
        try {
            await sock.sendMessage(jid, {
                poll: {
                    name: 'TEST D — Poll (does it render?)',
                    values: ['.menu download', '.alive'],
                    selectableCount: 1,
                },
            }, { quoted: m });
            await report('D', true);
        } catch (error) {
            await report('D', false, String(error?.message || error).slice(0, 120));
        }
        await sleep(900);

        // E — Native single_select sent to the bot's own LID JID instead of
        // the PN JID (addressing variable). Skipped when no LID is known or
        // it matches the current chat.
        const lidJid = String(sock?.user?.lidJid || sock?.user?.lid || '').toLowerCase().replace(/:\d+(?=@)/, '');
        const normJid = String(jid || '').toLowerCase().replace(/:\d+(?=@)/, '');
        if (lidJid && lidJid.includes('@lid') && lidJid !== normJid) {
            try {
                await sock.sendMessage(lidJid, {
                    text: 'TEST E — Native single_select to LID JID',
                    footer: FOOTER,
                    nativeFlow: [{
                        text: '📋 Select',
                        sections: [{
                            title: 'Test',
                            rows: [{ title: 'Alive', id: '.alive' }],
                        }],
                    }],
                });
                await report('E', true, 'sent to LID JID');
            } catch (error) {
                await report('E', false, String(error?.message || error).slice(0, 120));
            }
            await sleep(900);
        } else {
            await report('E', false, 'no separate LID JID known, skipped');
        }

        // F — Classic single-select list (listMessage, NOT interactiveMessage).
        // The fork's generateWAMessageContent builds it from a top-level
        // `sections` prop (messages.ts ~1358). One message, every category
        // as a row; taps arrive as listResponseMessage, which the dispatcher
        // already routes (index.js:1448). This is the shape being wired into
        // the self-chat menu — confirm it renders here first.
        try {
            await sock.sendMessage(jid, {
                text: 'TEST F — Classic list (listMessage, does it render?)',
                title: '✨ Zero MD – Command Center',
                footer: FOOTER,
                buttonText: '📋 Select a category',
                sections: [
                    {
                        title: 'COMMAND CATEGORIES',
                        rows: [
                            { title: '📚 All Commands', rowId: '.menu all', description: 'Show every command' },
                            { title: '📞 Call Control', rowId: '.menu call', description: 'Call commands' },
                            { title: '🤖 AI & Chat', rowId: '.menu ai', description: 'AI commands' },
                            { title: '🎬 Movies & Downloads', rowId: '.menu download', description: 'Download commands' },
                            { title: '🎭 Fun & Stickers', rowId: '.menu fun', description: 'Fun commands' },
                            { title: '📌 General', rowId: '.menu general', description: 'General commands' },
                            { title: '👥 Group Management', rowId: '.menu group', description: 'Group commands' },
                            { title: '🎧 Media & Audio', rowId: '.menu media', description: 'Media commands' },
                            { title: '👑 Owner Controls', rowId: '.menu owner', description: 'Owner commands' },
                            { title: '🔎 Search', rowId: '.menu search', description: 'Search commands' },
                            { title: '🛠️ Tools', rowId: '.menu tools', description: 'Tool commands' },
                        ],
                    },
                    {
                        title: 'QUICK ACTIONS',
                        rows: [
                            { title: '🟢 Alive', rowId: '.alive', description: 'Show the bot alive card' },
                            { title: '🏓 Ping', rowId: '.ping', description: 'Check the bot speed' },
                        ],
                    },
                ],
            }, { quoted: m });
            await report('F', true);
        } catch (error) {
            await report('F', false, String(error?.message || error).slice(0, 120));
        }
        await sleep(900);

        await sock.sendMessage(jid, {
            text: '✅ Button test done.\n\n' + results.join('\n') + '\n\nScreenshot which of A–F rendered (buttons visible/tappable) and which never arrived, and tell Muse the letters — the shape that renders gets wired into the menu.',
        }, { quoted: m });
    },
};
