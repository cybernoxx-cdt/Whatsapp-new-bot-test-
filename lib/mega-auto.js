// Zero MD — Mega Auto Session Start helpers (used by multi-session.js).
// Pure logic + small adapters; the supervisor owns all process state
// (sessions, children, dead set, indices, timers) and passes it in as
// dependencies, so this module can be unit-tested with stubs and never
// touches a real Mega account, MongoDB, or child process on its own.
//
// How it fits together:
//   * The pair site uploads each paired session to Mega as
//     `<phone-number>.json` and returns `shavi&<ID>#<KEY>`. The bot
//     already downloads a KNOWN session from Mega via SESSION_ID
//     (session.js `fromMega`, public link, no login). What Mega alone
//     cannot do is DISCOVERY — listing the account's files needs a
//     login. This module does that listing (via the supervisor's
//     `megaLogin`, which uses MEGA_EMAIL / MEGA_PASSWORD).
//   * The on/off switch is the `megaAutoStart` boolean in the MongoDB
//     `settings` collection (same `{key, value}` shape as index.js's
//     Setting model). Default OFF. The supervisor re-reads it on every
//     discovery run, so `.megaautostart on|off` takes effect without a
//     restart.
//   * Logout cleanup calls the pair site's DELETE /code/:number
//     endpoint (Part 1 of this feature) with X-Cleanup-Secret, so a
//     logged-out session's stale Mega file is removed and is not
//     re-discovered. Fire-and-forget, never throws, never retries.
//     The helper itself is SILENT; the supervisor batches cleanup
//     outcomes into ONE summary line.
//   * Logging is summaries only: one line per discovery run (counts,
//     no numbers) and one line per cleanup batch. A number re-paired
//     after a logout is startable again — the dead set is keyed by the
//     file's timestamp, so a NEWER file for the same number is not
//     blocked by the older dead one.

export const MEGA_SESSION_FILE_RE = /^\d+\.json$/;
export const MEGA_AUTO_START_KEY = 'megaAutoStart';
// Per-session ON/OFF (admin panel on the pair site): the key is
// `sessionEnabled:<phone-number-digits>` in the same MongoDB `settings`
// collection. A MISSING key means enabled (default true) — only an
// explicit false disables that one session, so turning one session off
// never affects the others (unlike the global megaAutoStart switch).
export const SESSION_ENABLED_KEY_PREFIX = 'sessionEnabled:';

// Read the per-session enabled flag. Default ENABLED (true) when the
// setting is missing, not a boolean, or unreadable — a DB problem must
// never kill a session. Only an explicit false disables it. Never throws.
export async function readSessionEnabled(mongoose, number) {
    try {
        const digits = String(number || '').replace(/[^0-9]/g, '');
        if (!digits) return true;
        if (!mongoose || mongoose.connection?.readyState !== 1) return true;
        const Setting = settingModel(mongoose);
        const doc = await Setting.findOne({ key: SESSION_ENABLED_KEY_PREFIX + digits });
        if (!doc || doc.value === undefined || doc.value === null) return true;
        return doc.value !== false;
    } catch {
        return true;
    }
}
export const MEGA_DISCOVERED_MIN_INDEX = 12;
export const MEGA_DISCOVERED_CAP = 10;
export const DEFAULT_PAIR_SITE_URL = 'https://shaviya-session-generator-production-a24111a5.up.railway.app';

function settingModel(mongoose) {
    return mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({
        key: { type: String, unique: true },
        value: mongoose.Schema.Types.Mixed,
    }, { collection: 'settings', autoIndex: true }));
}

// Connect to MongoDB if needed. Returns true when a connection is up.
// Never throws — a missing/unreachable MongoDB just means the feature
// stays OFF (the supervisor logs that and carries on normally).
export async function ensureMongo(mongoose, uri) {
    if (!uri) return false;
    try {
        if (mongoose?.connection?.readyState === 1) return true;
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        return mongoose?.connection?.readyState === 1;
    } catch {
        return false;
    }
}

// Read the megaAutoStart switch. Default OFF (false) when the setting
// is missing, not a boolean, or unreadable. Never throws.
export async function readMegaAutoStart(mongoose) {
    try {
        if (!mongoose || mongoose.connection?.readyState !== 1) return false;
        const Setting = settingModel(mongoose);
        const doc = await Setting.findOne({ key: MEGA_AUTO_START_KEY });
        return doc?.value === true;
    } catch {
        return false;
    }
}

function fileLink(file) {
    return new Promise((resolve, reject) => {
        try {
            file.link((error, url) => {
                if (error) reject(error instanceof Error ? error : new Error(String(error)));
                else resolve(url);
            });
        } catch (error) {
            reject(error instanceof Error ? error : new Error(String(error)));
        }
    });
}

function megaRefFromUrl(url) {
    const ref = String(url || '').replace('https://mega.nz/file/', '').trim();
    if (!/^[A-Za-z0-9_-]{8,}#[A-Za-z0-9_-]{20,}$/.test(ref)) return null;
    return ref;
}

// One discovery run. `deps` is supplied by the supervisor:
//   getSetting()                  -> Promise<boolean> (megaAutoStart, default false)
//   megaLogin()                   -> Promise<storage> (megajs Storage, logged in)
//   isNumberTaken(number, ts)     -> boolean (secret slot / already spawned /
//                                    dead file same-or-newer than `ts`)
//   isSessionEnabled(number)      -> Promise<boolean> (per-session ON/OFF,
//                                    default true; a session whose
//                                    `sessionEnabled:<number>` setting is
//                                    explicitly false is skipped, not started.
//                                    Optional — when omitted every session
//                                    is treated as enabled.)
//   runningMegaSessions         -> [{number, index}] currently-running
//                                    Mega-discovered sessions (index >= 12).
//                                    Optional — when given, discovery also
//                                    ENFORCES state on them (see below).
//   stopSession(index, number, reason)
//                                  -> void, supervisor stops that worker
//                                    and cleans up so it is not restarted.
//                                    Optional — only used with
//                                    runningMegaSessions.
//   absentNumbers               -> Set of digits, optional, persisted by
//                                    the supervisor across discovery runs.
//                                    A running session whose file is absent
//                                    is only stopped on the SECOND
//                                    consecutive absence (see below).
//
// Enforcement (why discovery also stops sessions): turning a session OFF
// in the admin panel, or deleting it there, must stop a session that is
// ALREADY running — not just prevent the next start. A running worker
// is skipped by isNumberTaken, so the spawn loop alone never touches
// it. After the spawn loop, every running Mega session is therefore
// checked against the same two rules: if its sessionEnabled flag is
// explicitly false it is stopped (reason 'disabled'); if its Mega file
// is gone it is stopped (reason 'file-gone'). The supervisor's
// stopSession owns the kill + cleanup and must make sure the worker is
// not restarted. Stopped sessions are counted in the result/summary.
// A re-enable (or a re-pair) lets the next discovery start it again,
// because the stop removed it from the running set.
//
// File-gone safety: a single transient empty/partial Mega listing must
// NEVER mass-kill healthy sessions. So the file-gone check is skipped
// entirely when the listing is empty (files.length === 0), and a
// session is only stopped on the SECOND consecutive run in which its
// file is absent (tracked in `absentNumbers`). A file that reappears
// clears its absence. The `disabled` check has no such delay — an
// explicit OFF in the panel stops the session on the next run.
//   allocateIndex()               -> number | null (next free index >= 12, or null at cap)
//   spawnSession(session)         -> void (supervisor pushes + launches the worker;
//                                    session carries {index, raw, number, timestamp})
//   log(message)                  -> void
// Never throws; every failure is logged and the run ends quietly.
//
// Duplicate files: Mega allows several files with the SAME name in one
// folder, so a number re-paired before the pair site's delete-on-repair
// fix (1b0f16c) can have several `<number>.json` files — the old ones
// stale, the newest one current. `children` order is NOT newest-first,
// so taking the first file for a number can start a DEAD session (the
// worker launches but never connects — the "752" case, 2026-12-15).
// This run therefore keeps only the NEWEST file per number (by the
// megajs `timestamp`, seconds since epoch; missing/0 counts as oldest)
// and counts the older ones as duplicates. Logging is ONE summary line
// per run — no line per number.
export async function discoverMegaSessions(deps) {
    const { getSetting, megaLogin, isNumberTaken, allocateIndex, spawnSession, log, isSessionEnabled, runningMegaSessions, stopSession, absentNumbers } = deps;
    const say = typeof log === 'function' ? log : () => {};
    let on = false;
    try {
        on = await getSetting();
    } catch (error) {
        say(`[MEGA-AUTO] Could not read the megaAutoStart setting: ${error?.message || error}. Staying OFF for this run.`);
        return { discovered: 0, started: 0, skipped: 0, duplicates: 0, linkFailed: 0, disabled: 0, stopped: 0, stoppedDisabled: 0, stoppedFileGone: 0, on: false };
    }
    if (!on) {
        say('[MEGA-AUTO] Mega Auto Session Start is OFF (megaAutoStart not enabled).');
        return { discovered: 0, started: 0, skipped: 0, duplicates: 0, linkFailed: 0, disabled: 0, stopped: 0, stoppedDisabled: 0, stoppedFileGone: 0, on: false };
    }
    let storage;
    try {
        storage = await megaLogin();
    } catch (error) {
        say(`[MEGA-AUTO] Mega login failed: ${error?.message || error}. Check MEGA_EMAIL / MEGA_PASSWORD.`);
        return { discovered: 0, started: 0, skipped: 0, duplicates: 0, linkFailed: 0, disabled: 0, stopped: 0, stoppedDisabled: 0, stoppedFileGone: 0, on: true, error: error?.message || String(error) };
    }
    try {
        const children = storage?.root?.children || [];
        const files = children.filter((f) => f && MEGA_SESSION_FILE_RE.test(String(f.name || '')));
        // Newest file per number; older duplicates are ignored (counted).
        const newestByNumber = new Map();
        let duplicates = 0;
        for (const file of files) {
            const number = String(file.name).replace(/\.json$/, '');
            const ts = Number(file.timestamp || 0) || 0;
            const existing = newestByNumber.get(number);
            if (!existing) {
                newestByNumber.set(number, { file, ts });
            } else if (ts > existing.ts) {
                newestByNumber.set(number, { file, ts });
                duplicates++;
            } else {
                duplicates++;
            }
        }
        let started = 0, skipped = 0, linkFailed = 0, capHit = false, disabled = 0;
        for (const [number, { file, ts }] of newestByNumber) {
            if (isNumberTaken(number, ts)) {
                skipped++;
                continue;
            }
            // Per-session ON/OFF (admin panel): a session turned off there
            // is skipped here and never started, while the other sessions
            // are unaffected. Default enabled when the check is absent or
            // errors — a missing/unreadable setting must not kill a session.
            if (typeof isSessionEnabled === 'function') {
                let enabled = true;
                try {
                    enabled = await isSessionEnabled(number);
                } catch {
                    enabled = true;
                }
                if (enabled === false) {
                    disabled++;
                    continue;
                }
            }
            let ref = null;
            try {
                const url = await fileLink(file);
                ref = megaRefFromUrl(url);
            } catch {
                linkFailed++;
                continue;
            }
            if (!ref) {
                linkFailed++;
                continue;
            }
            const index = allocateIndex();
            if (index === null || index === undefined) {
                capHit = true;
                break;
            }
            spawnSession({ index, raw: 'shavi&' + ref, number, timestamp: ts });
            started++;
        }
        // ONE summary line for the whole run — no line per number.
        const parts = [`[MEGA-AUTO] Mega: ${files.length} file(s)`, `${started} started`, `${skipped} skipped`];
        if (disabled) parts.push(`${disabled} disabled (off in admin panel)`);
        if (duplicates) parts.push(`${duplicates} duplicate(s) ignored`);
        if (linkFailed) parts.push(`${linkFailed} link failed`);
        if (capHit) parts.push('cap reached');
        // Enforcement: stop running Mega sessions that were turned OFF in
        // the admin panel or whose Mega file is gone (deleted there). The
        // spawn loop above only starts new sessions; a running worker is
        // invisible to it (isNumberTaken), so without this a toggle-OFF or
        // a delete would never stop a session that is already up.
        // File-gone safety: an empty listing (files.length === 0) is a
        // transient Mega failure, not proof every file is gone — skip the
        // file-gone check entirely then. Otherwise a session is only
        // stopped on the SECOND consecutive run its file is absent
        // (tracked in absentNumbers); a file that reappears clears it.
        // The disabled check has no such delay — an explicit OFF stops
        // the session on the next run.
        let stopped = 0, stoppedDisabled = 0, stoppedFileGone = 0;
        if (Array.isArray(runningMegaSessions) && typeof stopSession === 'function') {
            const absent = absentNumbers instanceof Set ? absentNumbers : null;
            for (const running of runningMegaSessions) {
                const digits = String(running?.number || '').replace(/[^0-9]/g, '');
                if (!digits) continue;
                let enabled = true;
                if (typeof isSessionEnabled === 'function') {
                    try { enabled = await isSessionEnabled(digits); } catch { enabled = true; }
                }
                if (enabled === false) {
                    try { stopSession(running.index, digits, 'disabled'); stopped++; stoppedDisabled++; } catch {}
                    if (absent) absent.delete(digits);
                    continue;
                }
                if (files.length === 0) continue;
                if (!newestByNumber.has(digits)) {
                    if (absent && !absent.has(digits)) {
                        absent.add(digits);
                        continue;
                    }
                    try { stopSession(running.index, digits, 'file-gone'); stopped++; stoppedFileGone++; } catch {}
                    if (absent) absent.delete(digits);
                } else if (absent) {
                    absent.delete(digits);
                }
            }
        }
        if (stopped) parts.push(`${stopped} stopped (${stoppedDisabled} disabled, ${stoppedFileGone} file gone)`);
        say(parts.join(' | ') + '.');
        return { discovered: files.length, started, skipped, duplicates, linkFailed, disabled, stopped, stoppedDisabled, stoppedFileGone, on: true };
    } finally {
        try { storage?.close?.(); } catch { /* already closed */ }
    }
}

// Delete a logged-out session's Mega file via the pair site.
// Fire-and-forget: 10s timeout, never throws, never retries. SILENT —
// it logs nothing; the supervisor batches outcomes into ONE summary
// line. Returns {skipped:true} when the cleanup is not configured.
export async function triggerMegaCleanup(number, opts = {}) {
    const digits = String(number || '').replace(/[^0-9]/g, '');
    const pairSiteUrl = String(opts.pairSiteUrl || '').replace(/\/+$/, '');
    const cleanupSecret = String(opts.cleanupSecret || '');
    const fetchFn = opts.fetchFn || globalThis.fetch;
    if (!digits) return { skipped: true, reason: 'no-number' };
    if (!pairSiteUrl || !cleanupSecret) return { skipped: true, reason: 'not-configured' };
    const url = `${pairSiteUrl}/code/${encodeURIComponent(digits)}`;
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        let res;
        try {
            res = await fetchFn(url, {
                method: 'DELETE',
                headers: { 'X-Cleanup-Secret': cleanupSecret },
                signal: controller.signal,
            });
        } finally {
            clearTimeout(timer);
        }
        const status = res?.status;
        const ok = res?.ok === true || (Number(status) >= 200 && Number(status) < 300);
        return { called: true, status, ok };
    } catch (error) {
        return { called: true, error: error?.message || String(error) };
    }
}
