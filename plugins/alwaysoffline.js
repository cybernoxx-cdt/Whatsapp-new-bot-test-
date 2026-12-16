// .alwaysoffline — Presence-silent mode, SHAVIYA-XMD style.
//
// The account must behave exactly like a normal WhatsApp with NO bot
// installed: the owner's phone alone drives presence (online only when
// the owner opens WhatsApp on the phone). So when this mode is ON the bot
// emits NO <presence> stanza at all — not 'available', not 'unavailable'.
// The old 'unavailable' re-asserts are gone: they fought the phone's
// natural presence (a bot 'unavailable' fired after the phone's
// 'available' overrode it), and the library's bare presence node on a
// push-name change (Elaina src/Socket/socket.js creds.update handler —
// a <presence> with NO type, i.e. 'available') is a leak the app cannot
// intercept. What the app CAN do — and does (index.js) — is emit zero
// presence stanzas itself while silent: sendPresence() is a no-op,
// the per-message re-assert hook is removed, and the exported
// sendPresenceUpdate is neutralised on every (re)connect.
// markOnlineOnConnect stays false, so the library's own internal
// on-connect presence is 'unavailable', never 'available'.
//   * Presence-silence ONLY — no account privacy change. The old Zero MD
//     code called updateLastSeenPrivacy('all') + updateOnlinePrivacy(
//     'match_last_seen') on every connect, which flipped the account's
//     last-seen / online privacy one by one. Those calls are gone: the
//     account's privacy settings stay exactly as set on the phone.
//   * `.alwaysoffline on | off | status` (aliases .aoffline, .offlinemode).
//   * SHAVIYA's `react: '👻'` on the command (a 👻 react on invocation).
//   * Presence is applied once per on/off toggle, inside
//     state.setAlwaysOffline (index.js applyPresence, gated by the
//     presence-silence check) — no duplicate direct sendPresenceUpdate
//     call here. ON = silent (no presence stanzas); OFF = normal
//     Baileys presence ('available' on connect / toggle).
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
        const { sock, args, reply, state, jid, m } = ctx;
        // SHAVIYA's `react: '👻'` — acknowledge the command on invocation.
        try { await sock.sendMessage(jid, { react: { text: '👻', key: m.key } }); } catch {}
        const arg = String(args?.[0] || '').trim().toLowerCase();
        if (arg === 'on') {
            // setAlwaysOffline saves the setting; presence-silence means
            // no presence stanza is sent on toggle (index.js sendPresence
            // is a no-op while silent) — the account behaves like a
            // normal WhatsApp with no bot: the owner's phone alone
            // drives presence.
            await state.setAlwaysOffline(true);
            return reply(
                '👻 *Always Offline Mode — ON*\n\n'
                + '✅ `Saved to MongoDB`\n'
                + '✅ `Stays ON after restart`\n\n'
                + '_Bot sends no presence at all — the account behaves like a normal WhatsApp with no bot installed. Online only when you open WhatsApp on your phone._'
            );
        }
        if (arg === 'off') {
            await state.setAlwaysOffline(false);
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
            + `📡 *Current Status:* ${on ? '`👻 ON` — Presence-silent (no bot presence; phone drives Online)' : '`🟢 OFF` — Normal Online'}\n\n`
            + '*Usage:*\n'
            + '`.alwaysoffline on` — Enable presence-silent mode\n'
            + '`.alwaysoffline off` — Disable (normal presence)\n'
            + '`.alwaysoffline` — Check current status\n\n'
            + '💡 _State saved to MongoDB — survives restarts_'
        );
    },
};
