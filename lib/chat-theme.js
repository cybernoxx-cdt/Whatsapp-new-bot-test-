// Chat theme settings for @udmodz0/baileys.
//
// udmodz has native sock.setChatTheme(jid, theme) / setChatThemeColor(jid,
// {...}) + CHAT_THEMES (Socket/messages-send.ts) — sent via relayMessage
// with additionalAttributes: {type:'media'}. The old postinstall patch
// script is deleted: udmodz needs no patch.
// For stockImage / clearTheme (not accepted by udmodz setChatTheme), the raw
// protocolMessage (type 34) relay path is kept, with the same
// additionalAttributes: {type:'media'} udmodz's own implementation uses.
import { proto } from '@udmodz0/baileys';

export function buildChatThemeMessage(setting, now = Date.now()) {
    const type = proto?.Message?.ProtocolMessage?.Type?.CHAT_THEME_SETTING;
    if (type === undefined) {
        throw new Error('Baileys WAProto does not expose CHAT_THEME_SETTING.');
    }
    return {
        protocolMessage: {
            type,
            chatThemeSetting: {
                settingTimestampMs: now,
                ...setting,
            },
        },
    };
}

export function presetSetting(themeId) {
    if (!themeId) throw new Error('Theme preset id is required.');
    return { colorSchemeId: String(themeId) };
}

export function stockImageSetting(stockImageId, dimLevel = 0.1) {
    if (!stockImageId) throw new Error('Stock wallpaper id is required.');
    return { stockImage: { stockImageId: String(stockImageId), dimLevel } };
}

export function clearThemeSetting() {
    return { clearTheme: true };
}

export function colorSetting({ backgroundLightArgb, backgroundDarkArgb, isDoodleEnabled }) {
    return {
        solidColor: {
            backgroundLightArgb: backgroundLightArgb >>> 0,
            backgroundDarkArgb: backgroundDarkArgb >>> 0,
            isDoodleEnabled: Boolean(isDoodleEnabled),
        },
    };
}

export async function applyChatTheme(sock, targetJid, setting) {
    if (!sock || !targetJid || !setting) throw new Error('sock, targetJid and setting are required.');
    // Native path for presets and solid colors (udmodz setChatTheme).
    const theme = setting.colorSchemeId || setting.solidColor
        ? (setting.colorSchemeId ? { colorSchemeId: setting.colorSchemeId } : { solidColor: setting.solidColor })
        : null;
    if (theme && typeof sock.setChatTheme === 'function') {
        await sock.setChatTheme(targetJid, theme);
        return;
    }
    // stockImage / clearTheme (and sockets without setChatTheme): raw
    // protocolMessage relay, exactly as udmodz's own setChatTheme does it.
    if (typeof sock?.relayMessage !== 'function') {
        throw new Error('sock.relayMessage is unavailable; cannot send chat theme setting.');
    }
    await sock.relayMessage(targetJid, buildChatThemeMessage(setting), { additionalAttributes: { type: 'media' } });
}
