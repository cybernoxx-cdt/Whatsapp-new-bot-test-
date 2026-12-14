// Elaina migration smoke tests — offline only, no WhatsApp connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '@rexxhayanasi/elaina-baileys';
import { buildCallOptions } from '../lib/elaina-voip.js';
import { buildChatThemeMessage, presetSetting, colorSetting } from '../lib/chat-theme.js';

test('elaina exports used by the bot exist', () => {
    for (const name of [
        'useMultiFileAuthState', 'DisconnectReason', 'makeCacheableSignalKeyStore',
        'generateWAMessage', 'downloadContentFromMessage', 'downloadMediaMessage',
        'prepareWAMessageMedia', 'initAuthCreds', 'proto', 'MB', 'makeVoipClient',
        'useMongoAuthState', 'jidNormalizedUser', 'normalizeMessageContent', 'getContentType',
    ]) {
        assert.ok(B[name] !== undefined, name);
    }
    assert.equal(typeof B.default, 'function');
    assert.equal(typeof B.MB.Button, 'function');
});

test('call options use playlist and end when queue empties', () => {
    const audio = buildCallOptions('/tmp/a.ogg', 'audio');
    assert.deepEqual(audio.playlist, ['/tmp/a.ogg']);
    assert.equal(audio.video, false);
    assert.equal(audio.endWhenQueueEmpty, true);
    assert.equal(audio.durationMs, 0);
    const video = buildCallOptions('/tmp/v.mp4', 'video');
    assert.equal(video.video, true);
    assert.deepEqual(video.videoPlaylist, ['/tmp/v.mp4']);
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

test('audio sticker proto layers encode natively', () => {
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
    const bytes = B.proto.Message.encode(B.proto.Message.fromObject(msg)).finish();
    const decoded = B.proto.Message.decode(bytes);
    assert.equal(
        decoded.audioStickerMessage.message.stickerMessage.audioMessage.mimetype,
        'audio/ogg; codecs=opus',
    );
});

test('button menu builder accepts 10 quick replies', () => {
    const fakeSock = { relayMessage: async () => {} };
    const menu = new B.MB.Button(fakeSock).setTitle('Menu').setBody('Pick');
    for (let i = 0; i < 10; i++) menu.addReply('Cat ' + i, '.menu cat' + i);
    assert.equal(menu._buttons.length, 10);
    assert.ok(menu._buttons.every(button => button.name === 'quick_reply'));
});
