// udmodz migration smoke tests — offline only, no WhatsApp connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '@udmodz0/baileys';
import { Button } from '@udmodz0/baileys/lib/Utils/MessageBuilder.js';
import { patchAudioStickerProto } from '../lib/audio-sticker-proto.js';
import { buildCallOptions } from '../lib/udmodz-voip.js';
import { buildChatThemeMessage, presetSetting, colorSetting, applyChatTheme } from '../lib/chat-theme.js';

// Field 134 (audioStickerMessage wrapper) is NOT in udmodz's proto; the patch
// restores it so the audio-sticker test exercises the real patched behavior.
patchAudioStickerProto(B.proto);

test('udmodz exports used by the bot exist', () => {
    for (const name of [
        'useMultiFileAuthState', 'DisconnectReason', 'makeCacheableSignalKeyStore',
        'generateWAMessage', 'downloadContentFromMessage', 'downloadMediaMessage',
        'prepareWAMessageMedia', 'initAuthCreds', 'proto', 'makeVoipClient',
        'Voip', 'jidNormalizedUser', 'normalizeMessageContent', 'getContentType',
    ]) {
        assert.ok(B[name] !== undefined, name);
    }
    assert.equal(typeof B.default, 'function');
    // Button is NOT re-exported from the main entry; it lives in
    // lib/Utils/MessageBuilder.js (deep import, verified in the published package).
    assert.equal(typeof Button, 'function');
    assert.ok(Array.isArray(B.CHAT_THEMES) && B.CHAT_THEMES.length > 0);
});

test('call options map file+kind to udmodz Voip media', () => {
    const audio = buildCallOptions('/tmp/a.ogg', 'audio');
    assert.equal(audio.media, '/tmp/a.ogg');
    assert.equal(audio.resolution, '480p');
    assert.equal(audio.options.autoEndCall, true);
    const video = buildCallOptions('/tmp/v.mp4', 'video');
    assert.deepEqual(video.media, { video: '/tmp/v.mp4' });
    assert.equal(video.resolution, '480p');
    assert.equal(video.options.autoEndCall, true);
});

test('chat theme message encodes as CHAT_THEME_SETTING', () => {
    const msg = buildChatThemeMessage(presetSetting('Emerald@Minimal'), 1234);
    assert.equal(msg.protocolMessage.type, B.proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING);
    const bytes = B.proto.Message.encode(B.proto.Message.fromObject(msg)).finish();
    const decoded = B.proto.Message.decode(bytes);
    assert.equal(decoded.protocolMessage.chatThemeSetting.colorSchemeId, 'Emerald@Minimal');
    const color = buildChatThemeMessage(colorSetting({
        backgroundLightArgb: 0xFFFFFFFF, backgroundDarkArgb: 0xFF111111, isDoodleEnabled: true,
    }), 1234);
    const colorBytes = B.proto.Message.encode(B.proto.Message.fromObject(color)).finish();
    const colorDecoded = B.proto.Message.decode(colorBytes);
    assert.equal(colorDecoded.protocolMessage.chatThemeSetting.solidColor.isDoodleEnabled, true);
});

test('applyChatTheme uses native setChatTheme for presets, raw relay otherwise', async () => {
    const nativeCalls = [];
    const sockNative = {
        setChatTheme: async (jid, theme) => { nativeCalls.push([jid, theme]); },
        relayMessage: async () => { nativeCalls.push(['relay']); },
    };
    await applyChatTheme(sockNative, '123@s.whatsapp.net', presetSetting('Emerald@Minimal'));
    assert.deepEqual(nativeCalls, [['123@s.whatsapp.net', { colorSchemeId: 'Emerald@Minimal' }]]);
    const relayCalls = [];
    const sockRaw = {
        relayMessage: async (jid, msg, opts) => { relayCalls.push([jid, msg, opts]); },
    };
    await applyChatTheme(sockRaw, '123@s.whatsapp.net', { stockImage: { stockImageId: 'x', dimLevel: 0.1 } });
    assert.equal(relayCalls.length, 1);
    assert.equal(relayCalls[0][2].additionalAttributes.type, 'media');
    assert.equal(relayCalls[0][1].protocolMessage.type, B.proto.Message.ProtocolMessage.Type.CHAT_THEME_SETTING);
});

test('audio sticker proto layers encode with the field-134 patch', () => {
    const msg = {
        audioStickerMessage: {
            message: {
                stickerMessage: {
                    mimetype: 'image/webp',
                    audioMessage: { mimetype: 'audio/ogg; codecs=opus', ptt: true, seconds: 3 },
                },
            },
        },
    };
    // Stock decode drops the unknown field-134 wrapper, so nothing is
    // asserted about decoded.audioStickerMessage — that is a known
    // limitation of the stock decoder, not a failure.
    const obj = B.proto.Message.fromObject(msg);
    assert.ok(obj.audioStickerMessage, 'patched fromObject preserves the wrapper');
    const bytes = B.proto.Message.encode(obj).finish();
    assert.ok(
        Buffer.from(bytes).toString('utf8').includes('audio/ogg; codecs=opus'),
        'audio payload survived inside the wrapper',
    );
    assert.ok(
        Buffer.from(bytes).includes(Buffer.from([0xB2, 0x08])),
        'field-134 tag bytes (tag 1074) present in the encoded output',
    );
});

test('button menu builder accepts 10 quick replies', () => {
    const fakeSock = { relayMessage: async () => {} };
    const menu = new Button(fakeSock).setTitle('Menu').setBody('Pick');
    for (let i = 0; i < 10; i++) menu.addReply('Cat ' + i, '.menu cat' + i);
    assert.equal(menu._buttons.length, 10);
    assert.ok(menu._buttons.every(button => button.name === 'quick_reply'));
});
