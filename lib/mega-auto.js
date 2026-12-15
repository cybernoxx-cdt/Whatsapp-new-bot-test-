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

export const MEGA_SESSION_FILE_RE = /^\d+\.json$/;
export const MEGA_AUTO_START_KEY = 'megaAutoStart';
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
//   getSetting()            -> Promise<boolean> (megaAutoStart, default false)
//   megaLogin()             -> Promise<storage> (megajs Storage, logged in)
//   isNumberTaken(number)   -> boolean (secret slot / already spawned / dead)
//   allocateIndex()         -> number | null (next free index >= 12, or null at cap)
//   spawnSession(session)   -> void (supervisor pushes + launches the worker)
//   log(message)            -> void
// Never throws; every failure is logged and the run ends quietly.
export async function discoverMegaSessions(deps) {
    const { getSetting, megaLogin, isNumberTaken, allocateIndex, spawnSession, log } = deps;
    const say = typeof log === 'function' ? log : () => {};
    let on = false;
    try {
        on = await getSetting();
    } catch (error) {
        say(`[MEGA-AUTO] Could not read the megaAutoStart setting: ${error?.message || error}. Staying OFF for this run.`);
        return { discovered: 0, started: 0, on: false };
    }
    if (!on) {
        say('[MEGA-AUTO] Mega Auto Session Start is OFF (megaAutoStart not enabled).');
        return { discovered: 0, started: 0, on: false };
    }
    let storage;
    try {
        storage = await megaLogin();
    } catch (error) {
        say(`[MEGA-AUTO] Mega login failed: ${error?.message || error}. Check MEGA_EMAIL / MEGA_PASSWORD.`);
        return { discovered: 0, started: 0, on: true, error: error?.message || String(error) };
    }
    try {
        const children = storage?.root?.children || [];
        const files = children.filter((f) => f && MEGA_SESSION_FILE_RE.test(String(f.name || '')));
        say(`[MEGA-AUTO] Found ${files.length} Mega session file(s).`);
        let started = 0;
        for (const file of files) {
            const number = String(file.name).replace(/\.json$/, '');
            if (isNumberTaken(number)) {
                say(`[MEGA-AUTO] Skipping ${number}: already configured, already running, or logged out.`);
                continue;
            }
            let ref = null;
            try {
                const url = await fileLink(file);
                ref = megaRefFromUrl(url);
            } catch (error) {
                say(`[MEGA-AUTO] Skipping ${number}: could not get its Mega link (${error?.message || error}).`);
                continue;
            }
            if (!ref) {
                say(`[MEGA-AUTO] Skipping ${number}: Mega returned an unexpected file link.`);
                continue;
            }
            const index = allocateIndex();
            if (index === null || index === undefined) {
                say(`[MEGA-AUTO] Mega session cap (${MEGA_DISCOVERED_CAP}) reached; skipping the remaining file(s).`);
                break;
            }
            spawnSession({ index, raw: 'shavi&' + ref, number });
            started++;
            say(`[MEGA-AUTO] Started Mega session ${number} as Session ${index}.`);
        }
        return { discovered: files.length, started, on: true };
    } finally {
        try { storage?.close?.(); } catch { /* already closed */ }
    }
}

// Delete a logged-out session's Mega file via the pair site.
// Fire-and-forget: 10s timeout, logs the result, never throws, never
// retries. Returns {skipped:true} when the cleanup is not configured.
export async function triggerMegaCleanup(number, opts = {}) {
    const digits = String(number || '').replace(/[^0-9]/g, '');
    const say = typeof opts.log === 'function' ? opts.log : () => {};
    const pairSiteUrl = String(opts.pairSiteUrl || '').replace(/\/+$/, '');
    const cleanupSecret = String(opts.cleanupSecret || '');
    const fetchFn = opts.fetchFn || globalThis.fetch;
    if (!digits) return { skipped: true, reason: 'no-number' };
    if (!pairSiteUrl || !cleanupSecret) {
        say(`[MEGA-AUTO] Cleanup skipped for ${digits}: PAIR_SITE_URL / PAIR_CLEANUP_SECRET not configured.`);
        return { skipped: true, reason: 'not-configured' };
    }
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
        say(`[MEGA-AUTO] Cleanup for ${digits}: pair site answered ${res?.status}.`);
        return { called: true, status: res?.status };
    } catch (error) {
        say(`[MEGA-AUTO] Cleanup for ${digits} failed: ${error?.message || error}.`);
        return { called: true, error: error?.message || String(error) };
    }
}
