// .testall — owner-only showcase: every rich feature the bot can send,
// one numbered test per shape. Each send is wrapped in try/catch, so a
// shape that throws is reported as FAILED instead of killing the run.
// A silent drop is also a result — check the chat, not just the summary.
//
// NOTE: interactiveMessage shapes (native Button, native list, carousel,
// AIRich, rich shorthand, A2UI widget, HTML card) are silently dropped by
// WhatsApp in the SELF-CHAT — run .testall in the OWNER DM or a GROUP for
// the full showcase. The classic list, ButtonV2 and poll render everywhere.
//
// All shapes verified against installed @udmodz0/baileys 7.0.4 source:
// - AIRich / Button / ButtonV2 / Carousel live ONLY in
//   src/Utils/MessageBuilder.ts — deep import required (not exported from
//   the package main entry).
// - Rich shorthand: src/Utils/rich-message-utils.ts prepareRichResponseMessage
//   ({contentText, code, language, table, title, footerText, headerText,
//   aiDisclaimer, ai, richResponse: [{text}|{code,language}|{table,title}]}).
// - Classic list: messages.ts ~1358 (top-level `sections`).
// - Album: messages.ts ~1272 (needs 2+ media). Event: ~1154. Poll: ~1180.
// - PTV is NOT tested here (no video asset in the bot); chat theme is NOT
//   tested (it would change this chat's theme).
import { AIRich, Button, ButtonV2 } from '@udmodz0/baileys/lib/Utils/MessageBuilder.js';
import { sendCarousel, carouselCard } from '../lib/carousel.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FOOTER = 'Zero MD — .testall';
const MENU_IMG = 'https://file.dnuz.top/uxxwqq.png';
const CONNECT_IMG = 'https://file.dnuz.top/w2cqgb.jpeg';

export default {
    name: 'testall',
    desc: 'Owner-only: showcase every rich feature the bot can send',
    category: 'tools',
    ownerOnly: true,

    async run({ sock, jid, m }) {
        const results = [];
        const step = async (n, label, fn) => {
            try {
                await fn();
                results.push(`${n}. ${label}: sent`);
            } catch (error) {
                results.push(`${n}. ${label}: FAILED — ${String(error?.message || error).slice(0, 100)}`);
            }
            await sleep(900);
        };

        // 1 — AI badge + disclaimer (rich shorthand).
        await step(1, 'AI badge + disclaimer', async () => {
            await sock.sendMessage(jid, {
                text: 'TEST 1 — AI badge reply (ai: true)',
                ai: true,
                aiDisclaimer: 'AI can make mistakes. Check important info.',
            }, { quoted: m });
        });

        // 2 — Native code block (rich shorthand).
        await step(2, 'Native code block', async () => {
            await sock.sendMessage(jid, {
                contentText: 'TEST 2 — Native code block',
                code: 'const hello = "Zero MD";\nconsole.log(hello);',
                language: 'javascript',
                title: 'Zero MD code',
            }, { quoted: m });
        });

        // 3 — Native table (rich shorthand). First row is the heading.
        await step(3, 'Native table', async () => {
            await sock.sendMessage(jid, {
                contentText: 'TEST 3 — Native table',
                table: [
                    ['Feature', 'Status'],
                    ['Menu', '✅ Working'],
                    ['Buttons', '✅ Working'],
                    ['Classic list', '✅ Working'],
                ],
                title: 'Zero MD features',
            }, { quoted: m });
        });

        // 4 — Mixed rich response (text + code + table in one message).
        await step(4, 'Rich response (mixed)', async () => {
            await sock.sendMessage(jid, {
                richResponse: [
                    { text: 'TEST 4 — Rich response: text, code and table in one message' },
                    { code: 'sock.sendMessage(jid, { text: "hello" })', language: 'javascript' },
                    { table: [['Shape', 'Renders'], ['List', '✅'], ['Buttons', '✅']], title: 'Shapes' },
                ],
            }, { quoted: m });
        });

        // 5 — AIRich builder (live-editing rich message).
        await step(5, 'AIRich builder', async () => {
            await new AIRich(sock)
                .addText('TEST 5 — AIRich builder: text, code, table, image and tip in one card')
                .addCode('javascript', 'const zero = "MD";')
                .addTable([['Feature', 'Status'], ['AIRich', '✅']])
                .addImage(MENU_IMG, { width: 300, height: 300 })
                .addTip('Tap a category in the menu to explore the bot.')
                .send(jid);
        });

        // 6 — Native buttons (Button builder, interactiveMessage).
        await step(6, 'Native buttons (Button)', async () => {
            await new Button(sock)
                .setTitle('Zero MD')
                .setBody('TEST 6 — Native buttons (Button builder)')
                .setFooter(FOOTER)
                .addReply('🟢 Alive', '.alive')
                .addReply('🏓 Ping', '.ping')
                .send(jid);
        });

        // 7 — Native single_select list (sendMessage nativeFlow).
        await step(7, 'Native single_select list', async () => {
            await sock.sendMessage(jid, {
                text: 'TEST 7 — Native single_select list',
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
        });

        // 8 — Carousel cards (lib/carousel.js shorthand).
        await step(8, 'Carousel cards', async () => {
            await sendCarousel(sock, jid, {
                body: 'TEST 8 — Carousel cards (tap a card button)',
                footer: FOOTER,
                cards: [
                    carouselCard({ image: { url: MENU_IMG }, caption: 'Zero MD menu', buttonText: '🟢 Alive', buttonId: '.alive' }),
                    carouselCard({ image: { url: CONNECT_IMG }, caption: 'Zero MD connect', buttonText: '🏓 Ping', buttonId: '.ping' }),
                ],
            }, m);
        });

        // 9 — Classic list (renders everywhere, incl. self-chat).
        await step(9, 'Classic list', async () => {
            await sock.sendMessage(jid, {
                text: 'TEST 9 — Classic list (listMessage)',
                title: '✨ Zero MD – Command Center',
                footer: FOOTER,
                buttonText: '📋 Select a category',
                sections: [{
                    title: 'TEST',
                    rows: [
                        { title: 'Movies & Downloads', rowId: '.menu download', description: 'Download commands' },
                        { title: 'Alive', rowId: '.alive', description: 'Show the bot alive card' },
                        { title: 'Ping', rowId: '.ping', description: 'Check the bot speed' },
                    ],
                }],
            }, { quoted: m });
        });

        // 10 — Legacy reply buttons (ButtonV2, renders everywhere).
        await step(10, 'Legacy reply buttons (ButtonV2)', async () => {
            await new ButtonV2(sock)
                .setBody('TEST 10 — Legacy reply buttons (ButtonV2)')
                .setFooter(FOOTER)
                .addButton('🟢 Alive', '.alive')
                .addButton('🏓 Ping', '.ping')
                .send(jid);
        });

        // 11 — Poll.
        await step(11, 'Poll', async () => {
            await sock.sendMessage(jid, {
                poll: {
                    name: 'TEST 11 — Poll (does it render?)',
                    values: ['.menu download', '.alive', '.ping'],
                    selectableCount: 1,
                },
            }, { quoted: m });
        });

        // 12 — Album (2 images, one message group).
        await step(12, 'Album (2 images)', async () => {
            await sock.sendMessage(jid, {
                album: [{ image: { url: MENU_IMG } }, { image: { url: CONNECT_IMG } }],
            }, { quoted: m });
        });

        // 13 — Event message.
        await step(13, 'Event message', async () => {
            const start = new Date(Date.now() + 60 * 60 * 1000);
            const end = new Date(Date.now() + 2 * 60 * 60 * 1000);
            await sock.sendMessage(jid, {
                event: {
                    name: 'TEST 13 — Zero MD Test Event',
                    description: 'A test event from the .testall showcase.',
                    startDate: start,
                    endDate: end,
                    location: 'WhatsApp',
                },
            }, { quoted: m });
        });

        // 14 — HTML card (sendHTML on the socket; falls back to {html}).
        await step(14, 'HTML card', async () => {
            const html = '<div style="padding:16px;font-family:sans-serif"><h2>Zero MD</h2><p>TEST 14 — HTML card from .testall.</p><p>Menu • Alive • Ping</p></div>';
            if (typeof sock.sendHTML === 'function') {
                await sock.sendHTML(jid, html, { title: 'Zero MD Test', quoted: m });
            } else {
                await sock.sendMessage(jid, { html }, { quoted: m });
            }
        });

        // 15 — A2UI widget (interactiveMessage.bloksWidget, best effort).
        await step(15, 'A2UI widget', async () => {
            await sock.sendMessage(jid, {
                text: 'TEST 15 — A2UI widget',
                widget: {
                    items: [{ type: 'text', text: 'Zero MD — A2UI widget test' }],
                    fallback: 'Zero MD — A2UI widget test (fallback text)',
                },
            }, { quoted: m });
        });

        // 16 — Mention all.
        await step(16, 'Mention all', async () => {
            await sock.sendMessage(jid, {
                text: 'TEST 16 — Mention all (mentionAll: true)',
                mentionAll: true,
            }, { quoted: m });
        });

        await sock.sendMessage(jid, {
            text: '✅ .testall done.\n\n' + results.join('\n') + '\n\nNotes:\n• Tests 6–8, 14–15 are interactiveMessage — they drop in the self-chat. Run .testall in the owner DM or a group for the full showcase.\n• Tests 9–11 render everywhere (incl. self-chat).\n• PTV not tested (no video asset in the bot). Chat theme not tested (it would change this chat’s theme).\n• Screenshot which numbers rendered and tell Muse.',
        }, { quoted: m });
    },
};
