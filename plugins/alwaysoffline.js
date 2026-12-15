// .alwaysoffline — Always Offline / Invisible Mode, SHAVIYA-XMD style.
//
// Ported from SHAVIYA-XMD `plugins/always-offline.js` (CommonJS `cmd()`
// framework) into Zero MD's ESM plugin shape. What it keeps from SHAVIYA:
//   * presence updates ONLY — no account privacy change. The old Zero MD
//     code called updateLastSeenPrivacy('all') + updateOnlinePrivacy(
//     'match_last_seen') on every connect and pulsed 'available' for 15s
//     after each incoming message, which made last-seen / online flip one
//     by one. That is all removed (see index.js): the account's privacy
//     settings stay exactly as set on the phone.
//   * a re-assert on every incoming message (index.js messages.upsert,
//     throttled to one per 30s) so the bot never flips to online while
//     active — SHAVIYA's per-message hook, adapted to Elaina: Elaina's
//     sendPresenceUpdate ignores the JID for 'unavailable'/'available'
//     (src/Socket/chats.js — those types always send the global presence
//     node), so the assert is global, which is what we want.
//   * `.alwaysoffline on | off | status` (aliases .aoffline, .offlinemode).
//
// What differs from SHAVIYA (Zero MD conventions):
//   * State lives in the bot's MongoDB `settings` collection, key
//     `alwaysOffline:<SESSION_KEY>` (per session, same key the old inline
//     code used, so the saved setting carries over) — not SHAVIYA's
//     separate `bot_offline_state` collection, and no file fallback (the
//     bot's Setting model already has a ./data/settings.json fallback).
//   * Default is ON (SHAVIYA defaults OFF). The setting is read by
//     index.js loadSettings() and written by setAlwaysOffline(); this
//     plugin only calls state.setAlwaysOffline / reads state.alwaysOffline.
//   * Owner-only, like every Zero MD control command. Success is the
//     status reply itself.
export default {
    name: 'alwaysoffline',
    aliases: ['aoffline', 'offlinemode'],
    category: 'owner',
    ownerOnly: true,
    description: 'Always Offline / Invisible mode (MongoDB saved, default ON)',
    async run(ctx) {
        const { sock, args, reply, state } = ctx;
        const arg = String(args?.[0] || '').trim().toLowerCase();
        if (arg === 'on') {
            await state.setAlwaysOffline(true);
            await sock.sendPresenceUpdate('unavailable').catch(() => {});
            return reply(
                '👻 *Always Offline Mode — ON*\n\n'
                + '✅ `Saved to MongoDB`\n'
                + '✅ `Stays ON after restart`\n\n'
                + '_Bot will now appear Offline / Invisible in all chats._'
            );
        }
        if (arg === 'off') {
            await state.setAlwaysOffline(false);
            await sock.sendPresenceUpdate('available').catch(() => {});
            return reply(
                '✅ *Always Offline Mode — OFF*\n\n'
                + '✅ `Saved to MongoDB`\n'
                + '✅ `Stays OFF after restart`\n\n'
                + '_Bot will now appear with normal Online status._'
            );
        }
        const on = state.alwaysOffline === true;
        return reply(
            '👻 *Always Offline Mode*\n\n'
            + `📡 *Current Status:* ${on ? '`👻 ON` — Offline / Invisible' : '`🟢 OFF` — Normal Online'}\n\n`
            + '*Usage:*\n'
            + '`.alwaysoffline on` — Enable offline mode\n'
            + '`.alwaysoffline off` — Disable offline mode\n'
            + '`.alwaysoffline` — Check current status\n\n'
            + '💡 _State saved to MongoDB — survives restarts_'
        );
    },
};
