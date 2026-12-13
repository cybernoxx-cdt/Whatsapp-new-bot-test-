// Chat theme settings for Elaina Baileys.
//
// Elaina has no sock.setChatTheme()/setChatThemeColor() helpers (those were
// @dnuzi/baileys additions), but its WAProto carries the full
// ProtocolMessage.CHAT_THEME_SETTING (type 34) + ChatThemeSetting payload.
// scripts/patch-chat-theme.mjs adds the required `chat_theme` mediatype to
// Elaina's relay path at install time.
import { proto } from '@rexxhayanasi/elaina-baileys';

export function buildChatThemeMessage(setting, now = Date.now()) {
    const type = proto?.Message?.ProtocolMessage?.Type?.CHAT_THEME_SETTING;
    if (type === undefined) {
        throw new Error('Elaina WAProto does not expose CHAT_THEME_SETTING.');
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
    if (typeof sock?.relayMessage !== 'function') {
        throw new Error('sock.relayMessage is unavailable; cannot send chat theme setting.');
    }
    await sock.relayMessage(targetJid, buildChatThemeMessage(setting), {});
}
