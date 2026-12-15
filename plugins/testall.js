// .testall — full Baileys feature showcase for Elaina 1.4.7 (owner-only, hidden).
// Deep research (2026-12-15): every feature across all Baileys forks, ranked by
// what Elaina 1.4.7 actually supports. Tier 1 = Elaina native, Tier 2 = AIRich
// (experimental/gated), Tier 3 = fork-only probes (EXPECTED not to render on
// Elaina — they are labelled, not claimed as working). Skipped on purpose:
// setChatTheme (would change this chat's theme), checkStatusWA/getBanDetails
// (no Elaina equivalent), newsletter create / channel status / sendStatus
// (would post publicly), VoIP call (would dial), setUsername / privacy
// updates (would change the account), sticker pack / Lottie / fake-quoted
// (fork-only / spoofing). SENT means the send did not throw — it does NOT
// mean the message rendered. Check each numbered message on your phone.
import { MB } from '@rexxhayanasi/elaina-baileys';
import crypto from 'node:crypto';

const MENU_IMG = 'https://file.dnuz.top/uxxwqq.png';
const CONNECT_IMG = 'https://file.dnuz.top/w2cqgb.jpeg';
const MENU_VOICE = 'https://file.dnuz.top/yw08qz.mpeg';
// Video tests use a REAL YouTube video (no sample URL): the bot downloads
// it at test time through its own ShaggyTech mp4 API (same path as .video),
// then sends the downloaded bytes. The API key comes from the runner env
// (SHAGGY_API_KEY) — same secret .video uses. If the key is missing the
// test fails loudly instead of sending a fake video.
const YT_MP4_API = 'https://free.shaggytech.online/api/proxy/v1/yt/mp4';
const TEST_VIDEO_URL = 'https://youtu.be/rQ56DAQRhNs'; // lelena — his own .video test video
const MAX_VIDEO_BYTES = 120 * 1024 * 1024;

async function fetchRealVideo() {
    const key = process.env.SHAGGY_API_KEY || process.env.SHAGGYTECH_API_KEY || '';
    const apiUrl = `${YT_MP4_API}?url=${encodeURIComponent(TEST_VIDEO_URL)}&api_key=${encodeURIComponent(key)}`;
    const res = await fetch(apiUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type.includes('video/') || type.includes('octet-stream')) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.toString('ascii', 4, 8) !== 'ftyp') throw new Error('Video API returned a file that is not a valid MP4.');
        return buf;
    }
    if (!res.ok) throw new Error(`Video API HTTP ${res.status}.`);
    const data = await res.json();
    const link = data?.result?.downloadUrl || data?.downloadUrl || null;
    if (!link) throw new Error(`No downloadUrl in the video API response (${data?.error || 'unknown error'}).`);
    const media = await fetch(link, {
        headers: { accept: 'video/mp4,application/octet-stream,*/*', 'user-agent': 'Mozilla/5.0 ZeroMD/1.0' },
        redirect: 'follow',
        signal: AbortSignal.timeout(180000),
    });
    if (!media.ok) throw new Error(`Video host HTTP ${media.status}.`);
    const mtype = (media.headers.get('content-type') || '').toLowerCase();
    if (mtype.startsWith('image/') || mtype.includes('text/html') || mtype.includes('json')) throw new Error(`Video host returned ${mtype} instead of a video.`);
    const buf = Buffer.from(await media.arrayBuffer());
    if (buf.length > MAX_VIDEO_BYTES) throw new Error('Video exceeds the 120 MB limit.');
    // Never send a thumbnail as a "video" (a JPEG becomes a 1-frame 0.04s clip).
    if (buf.length < 128 || buf.toString('ascii', 4, 8) !== 'ftyp') throw new Error('Downloaded file is not a valid MP4.');
    return buf;
}
const LINK_URL = 'https://github.com/WhiskeySockets/Baileys';
const FOOTER = '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
    name: 'testall',
    desc: 'Full Baileys feature showcase (Elaina 1.4.7)',
    ownerOnly: true,

    async run({ sock, jid, m, config, prefix }) {
        const ownerNum = String(config.owners?.[0] || '94707085822').replace(/[^0-9]/g, '');
        const ownerJid = `${ownerNum}@s.whatsapp.net`;
        const isGroup = jid.endsWith('@g.us');
        const results = [];
        const mark = (n, name, status, note = '') => results.push({ n, name, status, note });
        const send = async (n, name, fn, tier = '') => {
            try {
                await fn();
                mark(n, name + tier, 'sent');
            } catch (e) {
                mark(n, name + tier, 'failed', e?.message || String(e));
            }
            await sleep(800);
        };

        // ---- Tier 1: Elaina native core ----
        // TEST 3 forwards the bot's own TEST 1 message — NEVER the invoking
        // command (m). Forwarding m re-sends `.testall` as a fromMe message,
        // and the dispatcher treats every fromMe message as owner
        // (index.js:1562), so .testall would run again and again forever.
        // That loop (45 messages + a video download per run) is also the
        // likely cause of the session logout on 2026-12-15 ~00:30.
        let test1Sent = null;
        await send(1, 'Plain text + quote', async () => {
            test1Sent = await sock.sendMessage(jid, { text: 'TEST 1 — Plain text + quote' }, { quoted: m });
        });
        await send(2, 'Mentions (manual)', async () => {
            await sock.sendMessage(jid, { text: `TEST 2 — Mentions @${ownerNum}`, mentions: [ownerJid] });
        });
        await send(3, 'Forward', async () => {
            if (!test1Sent) throw new Error('no TEST 1 message to forward (test 1 failed)');
            await sock.sendMessage(jid, { forward: test1Sent });
        });
        await send(4, 'Link preview + externalAdReply', async () => {
            // Explicit URL always — Elaina substitutes its npm page when omitted.
            await sock.sendMessage(jid, {
                text: `TEST 4 — Link preview ${LINK_URL}`,
                contextInfo: { externalAdReply: { title: 'Zero MD — Testall', body: 'Baileys showcase', mediaType: 1, thumbnailUrl: MENU_IMG, sourceUrl: LINK_URL, renderLargerThumbnail: true, showAdAttribution: false } },
            });
        });
        await send(5, 'Contact vCard', async () => {
            await sock.sendMessage(jid, { contacts: { contacts: [{ displayName: 'Zero MD', vcard: 'BEGIN:VCARD\nVERSION:3.0\nN:Zero MD\nFN:Zero MD\nTEL;TYPE=CELL:+94707085822\nEND:VCARD' }] } });
        });
        await send(6, 'Location', async () => {
            await sock.sendMessage(jid, { location: { degreesLatitude: 6.9271, degreesLongitude: 79.8612, name: 'Colombo', address: 'TEST 6 — Location' } });
        });
        await send(7, 'Image', async () => {
            await sock.sendMessage(jid, { image: { url: MENU_IMG }, caption: 'TEST 7 — Image' });
        });
        let realVideo = null;
        await send(8, 'Video (real YouTube download)', async () => {
            realVideo = await fetchRealVideo();
            await sock.sendMessage(jid, { video: realVideo, caption: 'TEST 8 — Video (real YouTube download, no sample URL)', gifPlayback: true });
        });
        await send(9, 'Document', async () => {
            await sock.sendMessage(jid, { document: Buffer.from('Zero MD testall\nTEST 9 — Document\n'), fileName: 'zero-md-test.txt', mimetype: 'text/plain', caption: 'TEST 9 — Document' });
        });
        await send(10, 'Audio voice note', async () => {
            await sock.sendMessage(jid, { audio: { url: MENU_VOICE }, mimetype: 'audio/ogg; codecs=opus', ptt: true });
        });
        await send(11, 'View-once image', async () => {
            await sock.sendMessage(jid, { image: { url: CONNECT_IMG }, caption: 'TEST 11 — View-once image', viewOnce: true });
        });
        await send(12, 'PTV round video', async () => {
            if (!realVideo) throw new Error('no video downloaded (test 8 failed)');
            await sock.sendMessage(jid, { video: realVideo, ptv: true });
        });
        await send(13, 'Poll', async () => {
            await sock.sendMessage(jid, { poll: { name: 'TEST 13 — Poll', values: ['Option A', 'Option B', 'Option C'], selectableCount: 1 } });
        });
        await send(14, 'Photo poll', async () => {
            await sock.sendMessage(jid, { poll: { name: 'TEST 14 — Photo poll', values: [{ name: 'Menu art', image: { url: MENU_IMG } }, { name: 'Connect art', image: { url: CONNECT_IMG } }], selectableCount: 1 } });
        });
        await send(15, 'Album', async () => {
            await sock.sendMessage(jid, { album: [{ image: { url: MENU_IMG }, caption: 'TEST 15 — Album 1' }, { image: { url: CONNECT_IMG }, caption: 'TEST 15 — Album 2' }] });
        });
        await send(16, 'Event', async () => {
            const start = new Date(Date.now() + 86400000);
            await sock.sendMessage(jid, { event: { name: 'TEST 16 — Event', description: 'Zero MD testall event', location: 'Colombo', startDate: start, endDate: new Date(start.getTime() + 3600000) } });
        });
        await send(17, 'React + remove', async () => {
            const sent = await sock.sendMessage(jid, { text: 'TEST 17 — React target' });
            await sock.sendMessage(jid, { react: { text: '👍', key: sent.key } });
            await sleep(600);
            await sock.sendMessage(jid, { react: { text: '', key: sent.key } });
        });
        await send(18, 'Edit', async () => {
            const sent = await sock.sendMessage(jid, { text: 'TEST 18 — Edit (before)' });
            await sock.sendMessage(jid, { text: 'TEST 18 — Edit (after) ✅', edit: sent.key });
        });
        await send(19, 'Delete for everyone', async () => {
            const sent = await sock.sendMessage(jid, { text: 'TEST 19 — Delete (this message will be deleted)' });
            await sock.sendMessage(jid, { delete: sent.key });
        });
        await send(20, 'Pin + unpin', async () => {
            const sent = await sock.sendMessage(jid, { text: 'TEST 20 — Pin target (pinned then unpinned)' });
            await sock.sendMessage(jid, { pin: { type: 1, time: 86400, key: sent.key } });
            await sleep(600);
            await sock.sendMessage(jid, { pin: { type: 0, key: sent.key } });
        });
        await send(21, 'Disappearing message', async () => {
            await sock.sendMessage(jid, { text: 'TEST 21 — Disappearing (24h)' }, { ephemeralExpiration: 86400 });
        });
        await send(22, 'nativeFlow quick replies', async () => {
            await sock.sendMessage(jid, { text: 'TEST 22 — nativeFlow quick replies', footer: FOOTER, nativeFlow: [{ text: '🟢 Alive', id: `${prefix}alive` }, { text: '🏓 Ping', id: `${prefix}ping` }] });
        });
        await send(23, 'nativeFlow single_select', async () => {
            await sock.sendMessage(jid, { text: 'TEST 23 — nativeFlow single_select', footer: FOOTER, nativeFlow: [{ text: '📋 Select', sections: [{ title: 'TEST', rows: [{ title: 'Alive', id: `${prefix}alive`, description: 'Show alive' }, { title: 'Ping', id: `${prefix}ping`, description: 'Check speed' }] }] }] });
        });
        await send(24, 'Classic listMessage', async () => {
            await sock.sendMessage(jid, { text: 'TEST 24 — Classic list (renders in self-chat too)', title: 'Zero MD — Testall', footer: FOOTER, buttonText: '📋 Select', sections: [{ title: 'TEST', rows: [{ title: 'Alive', rowId: `${prefix}alive`, description: 'Show alive' }, { title: 'Ping', rowId: `${prefix}ping`, description: 'Check speed' }] }] });
        });
        await send(25, 'Legacy reply buttons', async () => {
            await sock.sendMessage(jid, { text: 'TEST 25 — Legacy reply buttons', footer: FOOTER, buttons: [{ buttonId: `${prefix}alive`, buttonText: { displayText: '🟢 Alive' }, type: 1 }, { buttonId: `${prefix}ping`, buttonText: { displayText: '🏓 Ping' }, type: 1 }] });
        });
        await send(26, 'nativeFlow CTA only', async () => {
            await sock.sendMessage(jid, { text: 'TEST 26 — nativeFlow CTA (URL + copy, no quick replies mixed)', footer: FOOTER, nativeFlow: [{ text: 'Visit Baileys', url: LINK_URL }, { text: 'Copy code', copy: 'ZERO-MD' }] });
        });
        await send(27, 'MB.Button (list card)', async () => {
            const card = new MB.Button(sock)
                .setBody('TEST 27 — MB.Button list card')
                .setFooter(FOOTER)
                .addSelection('📋 Select')
                .makeSection('TEST');
            card.makeRow('', 'Alive', 'Show alive', `${prefix}alive`);
            card.makeRow('', 'Ping', 'Check speed', `${prefix}ping`);
            await card.send(jid);
        });
        await send(28, 'MB.ButtonV2', async () => {
            const buttons = new MB.ButtonV2(sock)
                .setBody('TEST 28 — MB.ButtonV2')
                .setFooter(FOOTER)
                .addButton('🟢 Alive', `${prefix}alive`)
                .addButton('🏓 Ping', `${prefix}ping`);
            await buttons.send(jid);
        });
        await send(29, 'MB.Carousel', async () => {
            const card1 = await new MB.Button(sock).setImage(MENU_IMG).setBody('TEST 29 — Carousel card 1').addReply('Alive', `${prefix}alive`).toCard();
            const card2 = await new MB.Button(sock).setImage(CONNECT_IMG).setBody('TEST 29 — Carousel card 2').addReply('Ping', `${prefix}ping`).toCard();
            const carousel = new MB.Carousel(sock).setBody('TEST 29 — MB.Carousel (2 cards)').setFooter(FOOTER).addCard([card1, card2]);
            await carousel.send(jid);
        });
        await send(30, 'Carousel via sendMessage', async () => {
            await sock.sendMessage(jid, { text: 'TEST 30 — Carousel via sendMessage', footer: FOOTER, cards: [{ image: { url: MENU_IMG }, title: 'Menu art', caption: 'Card 1', nativeFlow: [{ text: 'Alive', id: `${prefix}alive` }] }, { image: { url: CONNECT_IMG }, title: 'Connect art', caption: 'Card 2', nativeFlow: [{ text: 'Ping', id: `${prefix}ping` }] }] });
        });
        await send(31, 'onWhatsApp probe', async () => {
            const [r] = await sock.onWhatsApp(ownerNum);
            if (!r?.exists) throw new Error('onWhatsApp says owner number does not exist');
        });
        await send(32, 'Username get (read-only)', async () => {
            if (typeof sock.getUsername !== 'function') throw new Error('sock.getUsername not present on this build');
            await sock.getUsername(ownerJid);
        });
        await send(33, 'Privacy fetch (read-only)', async () => {
            if (typeof sock.fetchPrivacySettings !== 'function') throw new Error('sock.fetchPrivacySettings not present on this build');
            await sock.fetchPrivacySettings();
        });
        await send(34, 'Presence (composing)', async () => {
            await sock.sendPresenceUpdate('composing', jid);
            await sleep(1500);
            await sock.sendPresenceUpdate('paused', jid);
        });
        if (isGroup) {
            await send(35, 'groupMetadata (read-only)', async () => {
                const meta = await sock.groupMetadata(jid);
                if (!meta?.subject) throw new Error('no group subject returned');
            });
            await send(36, 'Mention-all workaround', async () => {
                const meta = await sock.groupMetadata(jid);
                const ids = (meta.participants || []).map((p) => p.id).filter(Boolean);
                if (!ids.length) throw new Error('no participants');
                await sock.sendMessage(jid, { text: 'TEST 36 — Mention-all workaround (manual mentions)', mentions: ids });
            });
        } else {
            mark(35, 'groupMetadata (read-only)', 'skipped', 'run in a group');
            mark(36, 'Mention-all workaround', 'skipped', 'run in a group');
        }

        // ---- Tier 2: AIRich (experimental / gated) ----
        let richSent = null;
        await send(37, 'AIRich full builder', async () => {
            const rich = new MB.AIRich(sock)
                .setTitle('Zero MD — AIRich')
                .setFooter(FOOTER)
                .addText('TEST 37 — AIRich: text + code + table + image + tip + suggestions.')
                .addCode('javascript', "console.log('Zero MD')")
                .addTable([['Feature', 'Status'], ['AIRich', 'Working']])
                .addImage(MENU_IMG, { status: 'READY' })
                .addTip('This is an AIRich tip.')
                .addSuggest(['.menu', '.alive']);
            richSent = await rich.send(jid);
        }, ' [AIRich]');
        await send(38, 'AIRich sendEdit', async () => {
            if (!richSent?.key?.id) throw new Error('no AIRich message to edit (test 37 failed)');
            const rich = new MB.AIRich(sock)
                .setTitle('Zero MD — AIRich (edited)')
                .addText('TEST 38 — AIRich edit: this text was added by sendEdit.');
            await rich.sendEdit(jid, richSent.key.id, { msg: richSent });
        }, ' [AIRich]');
        await send(39, 'AIRich addMap', async () => {
            const rich = new MB.AIRich(sock)
                .setTitle('Zero MD — AIRich map')
                .addText('TEST 39 — AIRich map (phone-only on desktop it may be empty).')
                .addMap([{ latitude: 6.9271, longitude: 79.8612, title: 'Colombo', body: 'TEST 39' }]);
            await rich.send(jid);
        }, ' [AIRich]');
        await send(40, 'AIRich addWidget (A2UI)', async () => {
            const rich = new MB.AIRich(sock)
                .setTitle('Zero MD — AIRich widget')
                .addText('TEST 40 — AIRich widget (A2UI info card).')
                .addWidget({ type: 'info_card', title: 'Zero MD', body: 'TEST 40 — A2UI widget' });
            await rich.send(jid);
        }, ' [AIRich]');
        await send(41, 'A2UI bloksWidget via sendMessage', async () => {
            const widgetText = 'TEST 41 — A2UI widget (fallback text)';
            await sock.sendMessage(jid, { text: widgetText, footer: FOOTER, bloksWidget: { type: 'im_a2ui', uuid: crypto.randomUUID(), fallback: widgetText, data: JSON.stringify({ type: 'info_card', title: 'Zero MD', body: 'TEST 41 — A2UI widget' }) } });
        }, ' [A2UI]');

        // ---- Tier 3: fork-only probes (EXPECTED not to render on Elaina) ----
        await send(42, 'FORK-ONLY ai:true shorthand', async () => {
            await sock.sendMessage(jid, { text: 'TEST 42 — FORK-ONLY ai:true (expected: plain text on Elaina)', ai: true });
        }, ' [fork-only]');
        await send(43, 'FORK-ONLY richResponse shorthand', async () => {
            await sock.sendMessage(jid, { text: 'TEST 43 — FORK-ONLY richResponse (expected: plain text on Elaina)', richResponse: [{ text: 'richResponse text' }, { code: [{ highlightType: 0, codeContent: "console.log('hi')" }], language: 'javascript' }] });
        }, ' [fork-only]');
        if (isGroup) {
            await send(44, 'FORK-ONLY mentionAll:true', async () => {
                await sock.sendMessage(jid, { text: 'TEST 44 — FORK-ONLY mentionAll:true (expected: plain text, no mentions)', mentionAll: true });
            }, ' [fork-only]');
        } else {
            mark(44, 'FORK-ONLY mentionAll:true [fork-only]', 'skipped', 'run in a group');
        }
        await send(45, 'Template buttons (expected fail)', async () => {
            await sock.sendMessage(jid, { text: 'TEST 45 — Template buttons (expected: does NOT render — Business API only)', footer: FOOTER, templateButtons: [{ text: 'Reply', id: 't1' }, { text: 'Visit', url: LINK_URL }] });
        }, ' [expected-fail]');

        const sent = results.filter((r) => r.status === 'sent').length;
        const failed = results.filter((r) => r.status === 'failed');
        const skipped = results.filter((r) => r.status === 'skipped');
        const lines = results.map((r) => {
            const icon = r.status === 'sent' ? '✅' : r.status === 'failed' ? '❌' : '⏭️';
            return `${icon} ${r.n}. ${r.name}${r.note ? ` — ${r.note}` : ''}`;
        });
        const summary = `📋 *TESTALL — ${sent}/${results.length} sent*\n\n${lines.join('\n')}\n\n⚠️ *SENT means the send did not throw — it does NOT mean it rendered.* Check each numbered message on your phone (and on WA Web) and report which numbers actually rendered.\n\n• Tier 1 (1–36): Elaina native — should render.\n• Tier 2 (37–41): AIRich/A2UI — experimental, may show title-only or empty on some clients.\n• Tier 3 (42–45): fork-only / expected-fail — plain text or nothing on Elaina.\n• Skipped (${skipped.length}): group-only tests — run \`.testall\` in a group for those.\n\n${failed.length ? `❌ Failed: ${failed.map((f) => `${f.n} (${f.note})`).join(', ')}\n\n` : ''}▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱`;
        await sock.sendMessage(jid, { text: summary }, { quoted: m });
    },
};
