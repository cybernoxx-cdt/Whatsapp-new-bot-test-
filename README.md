# ▱ ▰ 𝗭𝗈𝗋𝗈 𝗠𝖣 ▰ ▱

> **Runtime:** Node.js 22 · `@udmodz0/baileys@7.0.4` (exact pin — re-test call handling before changing versions).
> **Calls:** udmodz VoIP (`Voip` playlist wrapper) — one active call per linked device/session; `.acall` / `.vcall` / `.gcall` play converted media via playlist and end when it finishes. Incoming one-to-one auto-answer is best-effort via the adapter in `lib/udmodz-voip.js` and needs a live test after deploy.
> **MongoDB:** `MONGODB_URI` is required for session persistence on GitHub Actions; without it the bot cannot save its session and will need re-pairing after every restart. Existing multi-file session format is kept (restored to disk, mirrored back to MongoDB) — no session-format migration.
> **Env:** copy `.env.example` to `.env` and fill in the required secrets — never commit real secrets. Optional `PAIRING_CODE` (exactly 8 characters) requests a custom pairing code locally.

WhatsApp VoIP bot using `@udmodz0/baileys` 7.0.4 (ESM, native-flow button menus, LID/PN-aware owner checks).

## Install & run

```bash
npm ci
npm run security-check
npm start            # node multi-session.js
```

On GitHub Actions the workflow installs with `npm ci`, checks syntax, runs `npm test`, runs the security check, validates the required secrets, then starts the bot with crash recovery (a new runner replaces the old one every 5 hours; `cancel-in-progress: true`).

## How it connects (udmodz)

- `makeWASocket` with `useMultiFileAuthState`, `fetchLatestBaileysVersion`, and the udmodz anti-ban middleware (`antiban`, on by default — it serialises sends with jitter).
- Sessions pair as a web-class companion; the pair site (separate repo) offers Pair Code + QR.
- `sock.user.id` is the connected account; owner checks resolve LID → phone number first, so the owner's DM is recognised on both addressing domains.
- On connect, the bot sends a styled CONNECTION SUCCESS card (image + Menu / Alive buttons) to the session's own inbox **and** to the owner numbers, once per process start.
- `.menu` is a native single-select list (categories + Alive / Ping quick replies) sent with plain `sock.sendMessage({ image, caption, footer, nativeFlow })` — the documented udmodz shape. If the image card fails it falls back to text + buttons, then plain text.

## Commands

- `.menu` — native categorized menu (Call, AI, Downloads, Fun, General, Group, Media, Owner, Search, Tools). `.menu <category>` / `.menu all`.
- `.alive` / `.ping` — status card / latency.
- `.features` — full feature list.
- `.tourl` — reply to a normal WhatsApp audio/video message. The bot downloads the media and stores it locally as the latest call media for the current runtime.
- `.acall 94771234567` — place an audio call using the latest `.tourl` media. The selected file must contain an audio stream.
- `.vcall 94771234567` — place a video call using the latest `.tourl` media. The selected file must contain a video stream.
- `.acall 94771234567 https://...` — optional direct media URL.
- `.vcall 94771234567 https://...` — optional direct video URL.
- `.gcall <media-url>` — in a group, dials the members (parallel 1-to-1 calls via udmodz `callMany`; owner).
- `.self` — owner-only command mode.
- `.public` — public mode for non-owner, non-owner-only commands. VOIP dialing and owner-only plugins remain protected.
- `.call on|off`, `.call-menu`, `.c-ping`, `.vv`.
- `.song <name>` / `.video <name>` / `.yt <name>` — carousel search select, then Audio / Voice Note / Document (song) or quality → Playable / Document (video). Progress is ⏳ then ✅, no downloading messages.
- `.cz <movie>` / `.cz2` — Cinesubz carousel search, poster + details + season selector in one message.
- `.tiktok <query|url>` / `.fb <url>` — carousel detail card with Video / Audio / Voice Note / Document straight from the one card.
- `.wallpaper <query>` / `.4k <query>` — 4K wallpapers as Photo + Document (same bytes, no quality drop).
- `.vv` — reply to a view-once (or one of 🤣🤨🙂😍😶) to recover it into the bot session's own inbox. No auto-forward, no reacts.
- `.upstatus` — reply to a photo/video to upload it as the bot account's WhatsApp Status. Success is a ✅ react only; failures reply with a short error.
- `.check <number>` — registration-endpoint ban check (Active / Banned, low-confidence fallback when throttled).
- `.sa2` / `.saudio` — sound stickers (audio inside a sticker). Both proto layers (field 26 + field 134) are restored by `lib/audio-sticker-proto.js` because udmodz's proto defines neither.
- `.gtheme wallpaper <name>|list|reset` — group wallpaper for everyone (bot must be group admin).
- `.dino` / `.flappy` / `.cargame` / `.jet` / `.snake` / `.game2048` / `.tictactoe` / `.cricket` / `.stack` / `.pingpong` — HTML rich-message games (`.menu2`).

## Media behavior

The latest `.tourl` media is kept in `./tmp` and passed to the VoIP library as a local file. Calls do not depend on a DNUZ public URL, so DNUZ anonymous-download HTTP 403 errors do not affect the `.tourl` → `.acall` / `.vcall` flow.

Only one latest media file is kept. Uploading another `.tourl` media replaces it. The local media cache belongs to the current runtime and is not guaranteed to survive a fresh GitHub Actions runner/redeployment; run `.tourl` again after a restart.

Audio call limits follow the library's documented 20 MB audio limit. Video calls are transcoded to a call-friendly H.264 MP4 and limited to 50 MB. `.vcall` refuses audio-only files instead of silently downgrading to an audio call.

## Modes

- Default mode is `self`.
- `.public` allows non-owner users to use non-owner-only plugins and public information commands.
- `.self` returns to owner-only access.
- `.acall`, `.vcall`, `.tourl`, and owner-only plugins remain owner-only in both modes.

## Runtime secrets

- `BOT_NUMBER` or `OWNER_NUMBER`
- `MONGODB_URI`
- `SESSION_ID` (optional supported session string)
- `SESSION_KEY` (optional)
- `DEFAULT_AUDIO_URL` / `DEFAULT_VIDEO_URL` (optional for incoming-call media)
- `PREFIX` (optional)

No DNUZ API key is required for local `.tourl` call media.

## Run checks

```bash
npm run security-check
npm test
```

Never commit WhatsApp session credentials, API keys, database connection strings, or pairing codes.

## Multi-call limit

Configure `config.voip.maxConcurrentCalls` in `config.js` (supported range: 1–5; default: 2). The same value controls the VoIP engine capacity and the maximum number of recipients accepted by each `.vcall` / `.acall` command. Duplicate numbers are rejected, and per-recipient call failures are reported independently.

## Call updates

- udmodz supports one active call per linked device, so calls are serialized per session regardless of `CALL_LIMIT`.
- `.acall 9477xxxxxxx,9476xxxxxxx [link]` / `.vcall ...` dial many numbers at once; media is converted only once.
- Any audio link/file (mp3, m4a, wav, no extension...) is auto-converted to `.ogg` (Opus); any video to `.mp4` (H.264). Type is detected from the real content, not the URL.

## Multi-session setup (GitHub Actions)

The workflow supports up to 11 isolated WhatsApp accounts. `SESSION_ID` is slot 1; `SESSION_ID_1` is slot 2; `SESSION_ID_2` is slot 3, continuing through `SESSION_ID_10` for slot 11. Each account runs in its own Node.js process, auth directory, and MongoDB session key. Optional `BOT_NUMBER_2` ... `BOT_NUMBER_11` secrets set the number for each additional account; otherwise the primary bot number is used. Never put the same WhatsApp account in more than one slot. Existing sessions must be linked/registered already because pairing codes are not printed in Actions logs.

The workflow logs the configured session count and each session's connection status. A missing session secret is skipped; a malformed session reports an error for that account.

## Session reliability notes

- Every Baileys Signal-key mutation is mirrored from the multi-file auth store into that session's own MongoDB record. Saving only on `creds.update` is insufficient because Signal keys also change while messages are received and sent.
- Before opening a WhatsApp socket, each worker asks the supervisor to reserve the linked account identity. A second session export for an already-reserved WhatsApp account is blocked before it can create a competing socket.
- A server-side WhatsApp logout or revoked session cannot be reversed by bot code. Stop other runners/devices using that account and link a fresh session only if WhatsApp confirms that the device was logged out.

## Layout

- `index.js` — socket, connection/update handling, command dispatch, self-mode gate.
- `multi-session.js` — supervisor: one worker process per session slot.
- `plugins/` — one file per command (or command family).
- `lib/` — shared helpers: `udmodz-voip.js` (VoIP adapter), `carousel.js` (carousel cards), `menu-media.js` (menu image/voice + native menu send), `audio-sticker-proto.js` (sound-sticker proto patch), `chat-theme.js` (native `setChatTheme`), `html-rich.js` (HTML rich-message games/menu), `download.js`, `unwrap.js`, `plugin-session.js`, `plugin-utils.js`, `reconnect-policy.js`, `media-convert.js`, `media-store.js`, `cinesubz-delivery.js`, `catalog-plugin.js`, `constants.js`, `menu-voice-data.js`.
- `scripts/security-check.mjs` — defensive checks run by CI before the bot starts.
- `.github/workflows/run-bot.yml` — install → syntax + tests + security check → config validation → start with crash recovery.
