// Zero MD - isolated multi-session process supervisor
// Supports SESSION_ID as slot 1 and SESSION_ID_1 ... SESSION_ID_10 as slots 2 ... 11.

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { readMegaAutoStart, readSessionEnabled, ensureMongo, discoverMegaSessions, triggerMegaCleanup, MEGA_DISCOVERED_CAP, MEGA_DISCOVERED_MIN_INDEX, DEFAULT_PAIR_SITE_URL } from './lib/mega-auto.js';

const MAX_SESSIONS = Math.max(1, Math.min(11, Number(process.env.MAX_SESSIONS || 11)));
const baseNumber = process.env.BOT_NUMBER || process.env.OWNER_NUMBER || '94707085822';
if (!baseNumber) { console.error('❌ BOT_NUMBER (or OWNER_NUMBER) is not set. Set it as a GitHub Secret if you want to override the default.'); process.exit(1); }
const baseKey = process.env.SESSION_KEY || 'god-voip-md';
const sessions = [];
const seenSessionFingerprints = new Map();

// Explicit slot mapping:
// SESSION_ID is slot 1; SESSION_ID_1 is slot 2; SESSION_ID_2 is slot 3, etc.
// BOT_NUMBER follows the same slot numbering (BOT_NUMBER_2 for SESSION_ID_1).
const SLOT_DEFS = Array.from({ length: 11 }, (_, k) => {
    const index = k + 1;
    return {
        index,
        sessionEnv: index === 1 ? 'SESSION_ID' : `SESSION_ID_${index - 1}`,
        numberEnv: index === 1 ? 'BOT_NUMBER' : `BOT_NUMBER_${index}`,
    };
});
for (const slot of SLOT_DEFS.slice(0, MAX_SESSIONS)) {
    const i = slot.index;
    const raw = process.env[slot.sessionEnv] || '';
    if (!String(raw || '').trim()) continue;
    const normalized = String(raw).normalize('NFKC').trim();
    const fingerprint = crypto.createHash('sha256').update(normalized).digest('hex');
    if (seenSessionFingerprints.has(fingerprint)) {
        const dupSlot = seenSessionFingerprints.get(fingerprint);
        console.error(`❌ [Session ${i}] Duplicate session export detected (same as ${dupSlot === 1 ? 'SESSION_ID' : 'SESSION_ID_' + (dupSlot - 1)}). Each slot must contain a different WhatsApp account's own session export; duplicate credentials can cause decrypt/connection conflicts.`);
        continue;
    }
    seenSessionFingerprints.set(fingerprint, i);
    sessions.push({
        index: i,
        raw: normalized,
        number: process.env[slot.numberEnv] || baseNumber,
    });
}

if (!sessions.length) {
    console.error('❌ No session configured. Add SESSION_ID (and optionally SESSION_ID_1, SESSION_ID_2, etc.) GitHub Secrets.');
    process.exit(1);
}

console.log(`╭─「 Zero MD MULTI-SESSION 」─
│ Configured sessions: ${sessions.length}/${MAX_SESSIONS}
│ Session slots: ${sessions.map(s => s.index).join(', ')}
│ Process isolation: enabled
╰───────────────────────────────`);

const children = new Map();
const status = new Map(sessions.map(s => [s.index, 'starting']));
const restartCounts = new Map(sessions.map(s => [s.index, 0]));
const terminalReason = new Map();
const connectedAccounts = new Map();
const startedAt = new Map();
const lastHeartbeat = new Map();
// Mega auto-discovery state. Mega-discovered sessions get indices from
// 12 up (secret slots are 1-11). `deadMegaTimestamps` maps a number to
// the timestamp of the Mega file whose session logged out, so a later
// discovery poll never re-starts THAT file — but a NEWER file for the
// same number (a re-pair after the logout) is startable, because its
// timestamp is greater than the dead one. `megaSpawnedNumbers` is the
// dedup set for sessions already started from Mega this process lifetime.
// `pluginCount` is captured from the first worker's "Plugins loaded"
// line (that per-session line is suppressed) and shown in the single
// status summary instead. `pendingCleanup` batches logout-cleanup
// outcomes into ONE summary line (see recordCleanupOutcome).
const deadMegaTimestamps = new Map();
const megaSpawnedNumbers = new Set();
// Numbers whose Mega file was absent in the previous discovery run
// (for the file-gone enforcement: a session is only stopped on the
// SECOND consecutive absence, so one transient empty listing cannot
// mass-kill healthy sessions). Persisted across runs in this process.
const megaAbsentNumbers = new Set();
// Indices stopped by the admin panel (toggle OFF or delete) via the
// discovery enforcement pass. The worker's exit handler checks this
// set and does NOT restart them — otherwise killing the worker would
// just respawn the session the owner just turned off. A re-enable (or
// a re-pair) lets the next discovery start the number again, because
// the stop removed it from `sessions` and `megaSpawnedNumbers`.
const stoppedByAdmin = new Set();
let nextMegaIndex = MEGA_DISCOVERED_MIN_INDEX;
let pluginCount = 0;
const pendingCleanup = { cleaned: 0, failed: 0, skipped: 0 };
let cleanupSummaryTimer = null;

function recordCleanupOutcome(result) {
    if (!result) return;
    if (result.skipped) pendingCleanup.skipped++;
    else if (result.error || result.ok === false) pendingCleanup.failed++;
    else pendingCleanup.cleaned++;
    if (cleanupSummaryTimer) return;
    cleanupSummaryTimer = setTimeout(() => {
        cleanupSummaryTimer = null;
        const parts = [];
        if (pendingCleanup.cleaned) parts.push(`${pendingCleanup.cleaned} cleaned`);
        if (pendingCleanup.failed) parts.push(`${pendingCleanup.failed} failed`);
        if (pendingCleanup.skipped) parts.push(`${pendingCleanup.skipped} skipped`);
        pendingCleanup.cleaned = 0;
        pendingCleanup.failed = 0;
        pendingCleanup.skipped = 0;
        if (parts.length) console.log(`[MEGA-AUTO] Mega cleanup: ${parts.join(', ')}.`);
    }, 5000);
    cleanupSummaryTimer.unref?.();
}
const workerWatchdog = setInterval(() => {
    const now = Date.now();
    for (const [index, child] of children) {
        const last = lastHeartbeat.get(index) || startedAt.get(index) || now;
        if (now - last > 150000 && child.exitCode === null && child.signalCode === null) {
            logSession(index, '🚨 Worker heartbeat missing for 150s; killing hung worker so it can restart.');
            child.kill('SIGKILL');
            lastHeartbeat.set(index, now);
        }
    }
}, 30000);
workerWatchdog.unref();
let shuttingDown = false;

function logSession(index, message) {
    console.log(`[Session ${index}] ${message}`);
}

// ================= MEGA AUTO SESSION START =================
// The pair site uploads each paired session to Mega as
// `<phone-number>.json`. When the `megaAutoStart` switch (MongoDB
// `settings` collection, toggled by the `.megaautostart` plugin) is ON,
// this supervisor logs into that Mega account, lists those files, and
// starts any it has not seen before — no SESSION_ID secret and no
// workflow change needed for a new session. Default OFF. If MongoDB
// is unreachable or MEGA_EMAIL / MEGA_PASSWORD are missing, the
// feature stays OFF and the bot carries on with its secret slots only.
// The setting is re-read on every run, so toggling takes effect
// without a restart. The bot's MongoDB `Session` model (persisting a
// RUNNING session's updated auth state) is untouched — this only
// changes DISCOVERY.
async function getMegaSetting() {
    const uri = process.env.MONGODB_URI || '';
    if (!uri) return false;
    try {
        const { default: mongoose } = await import('mongoose');
        const connected = await ensureMongo(mongoose, uri);
        if (!connected) return megaAutoStartFallback();
        const value = await readMegaAutoStart(mongoose);
        cacheMegaAutoStart(value);
        return value;
    } catch (error) {
        console.log('[MEGA-AUTO] Could not read the megaAutoStart setting:', error?.message || error, '; using fallback.');
        return megaAutoStartFallback();
    }
}

// Fallback for megaAutoStart when MongoDB is unreachable (bad auth,
// network drop): without it, discovery never runs and every Mega
// session stays down even though the secret slots recovered. Order:
// the MEGA_AUTOSTART env var if set, else the last-known-good value
// cached to runtime/mega-autostart.json, else ON — the owner's
// auto-start is on and the sessions should keep running while Mongo
// is down (the admin panel cannot be used then anyway). Loud log so
// the fallback is visible in the run.
function megaAutoStartFallback() {
    const env = String(process.env.MEGA_AUTOSTART || '').trim().toLowerCase();
    if (['1', 'true', 'on', 'yes'].includes(env)) {
        console.log('[MEGA-AUTO] MongoDB unreachable; Mega Auto Session Start ON (MEGA_AUTOSTART env).');
        return true;
    }
    if (['0', 'false', 'off', 'no'].includes(env)) {
        console.log('[MEGA-AUTO] MongoDB unreachable; Mega Auto Session Start OFF (MEGA_AUTOSTART env).');
        return false;
    }
    try {
        const cached = JSON.parse(fs.readFileSync(path.resolve('runtime', 'mega-autostart.json'), 'utf8'));
        if (typeof cached?.megaAutoStart === 'boolean') {
            console.log('[MEGA-AUTO] MongoDB unreachable; Mega Auto Session Start ' + (cached.megaAutoStart ? 'ON' : 'OFF') + ' (cached).');
            return cached.megaAutoStart;
        }
    } catch {}
    console.log('[MEGA-AUTO] MongoDB unreachable and no cached setting; Mega Auto Session Start ON (default — fix the MongoDB password to restore the panel toggle).');
    return true;
}

function cacheMegaAutoStart(value) {
    try {
        fs.mkdirSync(path.resolve('runtime'), { recursive: true });
        fs.writeFileSync(path.resolve('runtime', 'mega-autostart.json'), JSON.stringify({ megaAutoStart: !!value, at: Date.now() }));
    } catch {}
}

// Per-session ON/OFF (admin panel on the pair site): a session whose
// `sessionEnabled:<number>` setting is explicitly false is not started
// by Mega discovery. Default enabled — a missing setting or an
// unreachable MongoDB never kills a session.
async function isMegaSessionEnabled(number) {
    const uri = process.env.MONGODB_URI || '';
    if (!uri) return true;
    try {
        const { default: mongoose } = await import('mongoose');
        const connected = await ensureMongo(mongoose, uri);
        if (!connected) return true;
        return await readSessionEnabled(mongoose, number);
    } catch {
        return true;
    }
}

function megaLogin() {
    const email = (process.env.MEGA_EMAIL || '').trim();
    const password = process.env.MEGA_PASSWORD || '';
    if (!email || !password) return Promise.reject(new Error('MEGA_EMAIL / MEGA_PASSWORD are not set.'));
    return import('megajs').then(({ Storage }) => new Promise((resolve, reject) => {
        let settled = false;
        const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36';
        const storage = new Storage({ email, password, userAgent }, (error) => {
            if (settled) return;
            if (error) { settled = true; reject(error instanceof Error ? error : new Error(String(error))); }
            else { settled = true; resolve(storage); }
        });
        storage.on('error', (error) => {
            if (!settled) { settled = true; reject(error instanceof Error ? error : new Error(String(error))); }
        });
    }));
}

// Stop a running Mega-discovered session because the admin panel
// turned it OFF or deleted it (discovery enforcement pass). Kills the
// worker, removes the session from the running set so discovery can
// start it again if it is re-enabled or re-paired, and marks the index
// in `stoppedByAdmin` so the worker's exit handler does NOT restart
// it and does NOT trigger Mega cleanup. Never throws. The `number` is
// the session's phone digits; `reason` is 'disabled' or 'file-gone'.
function stopMegaSession(index, number, reason) {
    const digits = String(number || '').replace(/[^0-9]/g, '');
    const at = sessions.findIndex(s => s.index === index);
    if (at === -1) return;
    const session = sessions[at];
    sessions.splice(at, 1);
    if (digits) megaSpawnedNumbers.delete(digits);
    status.delete(index);
    restartCounts.delete(index);
    lastHeartbeat.delete(index);
    startedAt.delete(index);
    stoppedByAdmin.add(index);
    const child = children.get(index);
    if (child && child.exitCode === null && child.signalCode === null) {
        try { child.kill('SIGTERM'); } catch {}
    }
    logSession(index, `🛑 Session stopped from admin panel (${reason === 'disabled' ? 'turned off' : 'session file deleted'}).`);
    reportStatus();
}

async function runMegaDiscovery() {
    if (shuttingDown) return;
    try {
        await discoverMegaSessions({
            getSetting: getMegaSetting,
            isSessionEnabled: isMegaSessionEnabled,
            megaLogin,
            isNumberTaken: (number, fileTs) => {
                const digits = String(number || '').replace(/[^0-9]/g, '');
                if (!digits) return true;
                if (megaSpawnedNumbers.has(digits)) return true;
                // Dead file: only block the SAME or an OLDER file. A
                // newer file for this number is a re-pair after the
                // logout, so it is startable — drop the dead entry.
                if (deadMegaTimestamps.has(digits)) {
                    const deadTs = Number(deadMegaTimestamps.get(digits) || 0) || 0;
                    if (Number(fileTs || 0) <= deadTs) return true;
                    deadMegaTimestamps.delete(digits);
                }
                return sessions.some(s => String(s.number || '').replace(/[^0-9]/g, '') === digits);
            },
            allocateIndex: () => {
                const megaCount = sessions.filter(s => s.index >= MEGA_DISCOVERED_MIN_INDEX).length;
                if (megaCount >= MEGA_DISCOVERED_CAP) return null;
                while (sessions.some(s => s.index === nextMegaIndex) || children.has(nextMegaIndex) || terminalReason.has(nextMegaIndex)) nextMegaIndex++;
                return nextMegaIndex++;
            },
            spawnSession: (session) => {
                megaSpawnedNumbers.add(String(session.number || '').replace(/[^0-9]/g, ''));
                sessions.push(session);
                status.set(session.index, 'starting');
                restartCounts.set(session.index, 0);
                launch(session);
            },
            log: (message) => console.log(message),
            // Enforcement: the running Mega sessions, so discovery can
            // stop any that were turned OFF or deleted in the admin panel.
            runningMegaSessions: sessions
                .filter(s => s.index >= MEGA_DISCOVERED_MIN_INDEX)
                .map(s => ({ number: String(s.number || '').replace(/[^0-9]/g, ''), index: s.index })),
            stopSession: (index, number, reason) => stopMegaSession(index, number, reason),
            absentNumbers: megaAbsentNumbers,
        });
    } catch (error) {
        console.log('[MEGA-AUTO] Discovery run failed:', error?.message || error);
    }
}

function launch(session) {
    if (shuttingDown || children.has(session.index) || terminalReason.has(session.index)) return;
    const dir = path.resolve('sessions', `session-${session.index}`);
    const tmpDir = path.resolve('runtime', `session-${session.index}`, 'tmp');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(tmpDir, { recursive: true });

    const allSessionNumbers = [...new Set(sessions.map(item => String(item.number || '').replace(/[^0-9]/g, '')).filter(Boolean))];
    const configuredOwners = String(process.env.OWNER_NUMBERS || process.env.OWNER_NUMBER || '')
        .split(/[ ,;]+/).map(value => value.replace(/[^0-9]/g, '')).filter(Boolean);
    const ownerNumbers = [...new Set([...allSessionNumbers, ...configuredOwners])].join(',');
    const env = {
        ...process.env,
        SESSION_ID: session.raw,
        SESSION_KEY: `${baseKey}-${session.index}`,
        SESSION_DIR: dir,
        TMP_DIR: tmpDir,
        BOT_NUMBER: session.number,
        OWNER_NUMBERS: ownerNumbers,
        SESSION_INDEX: String(session.index),
        DISABLE_SERVER: session.index === sessions[0].index ? 'false' : 'true',
    };

    logSession(session.index, 'Starting worker...');
    const child = spawn(process.execPath, ['index.js'], { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
    children.set(session.index, child);

    // The worker must identify its linked WhatsApp account before makeWASocket().
    // Reserve identities here so two different session exports for one account
    // can never connect simultaneously and invalidate each other.
    child.on('message', message => {
        if (message?.type !== 'session-preflight') return;
        const fingerprint = String(message.fingerprint || '').toLowerCase();
        if (!/^[a-f0-9]{16}$/.test(fingerprint)) {
            child.send?.({ type: 'session-preflight-result', allowed: false });
            return;
        }
        const existing = connectedAccounts.get(fingerprint);
        if (existing && existing !== session.index) {
            authBlocked = true;
            authReason = 'Duplicate WhatsApp account is already reserved by Session ' + existing;
            status.set(session.index, 'logged_out');
            logSession(session.index, '⛔ Duplicate account identity detected before socket startup; this session will not connect.');
            child.send?.({ type: 'session-preflight-result', allowed: false, reason: authReason });
            return;
        }
        connectedAccounts.set(fingerprint, session.index);
        child.send?.({ type: 'session-preflight-result', allowed: true });
    });
    startedAt.set(session.index, Date.now());
    lastHeartbeat.set(session.index, Date.now());
    status.set(session.index, 'starting');

    let stdoutBuffer = '';
    let stderrBuffer = '';
    let authBlocked = false;
    let authReason = '';
    const consume = (chunk, isError = false) => {
        const key = isError ? 'stderr' : 'stdout';
        let buffer = key === 'stderr' ? stderrBuffer + chunk.toString() : stdoutBuffer + chunk.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        if (key === 'stderr') stderrBuffer = buffer;
        else stdoutBuffer = buffer;
        for (const line of lines) {
            if (!line.trim()) continue;
            // Harmless Emscripten warning from the WASM/wrtc native layer
            // (Atomics.wait note) — not an error, just log noise.
            if (/Blocking on the main thread is very dangerous/i.test(line)) continue;
            // "Plugins loaded: N (...)" is printed by EVERY worker — one
            // line per session. Capture the count once for the single
            // status summary and do not print the per-session line.
            const pluginMatch = line.match(/Plugins loaded:\s*(\d+)/);
            if (pluginMatch) {
                const n = Number(pluginMatch[1]);
                if (n > 0) pluginCount = n;
                continue;
            }
            if (line.includes('BOT_HEARTBEAT')) {
                lastHeartbeat.set(session.index, Date.now());
                continue;
            }
            if (/AUTH_CONFLICT|Logged out|loggedOut|statusCode.?401|configured session is invalid|No usable auth session found|registered=false/i.test(line)) {
                authBlocked = true;
                authReason = /AUTH_CONFLICT/i.test(line)
                    ? 'WhatsApp stream conflict; credentials preserved and worker paused'
                    : (/Logged out|loggedOut|statusCode.?401/i.test(line) ? 'WhatsApp logged this device out' : 'Session credentials are invalid or unavailable');
                status.set(session.index, 'logged_out');
            }
            // A different SESSION_ID export can still belong to the same WhatsApp
            // account. Never let two isolated workers fight over one linked account.
            const fingerprintMatch = line.match(/BOT_ACCOUNT_FINGERPRINT=([a-f0-9]{16})/i);
            if (fingerprintMatch) {
                const fingerprint = fingerprintMatch[1].toLowerCase();
                const existing = connectedAccounts.get(fingerprint);
                if (existing && existing !== session.index) {
                    authBlocked = true;
                    authReason = 'Duplicate WhatsApp account is already active in Session ' + existing;
                    status.set(session.index, 'logged_out');
                    logSession(session.index, '⛔ Duplicate WhatsApp account detected; stopping this worker to prevent socket conflicts. Keep this account configured in only one SESSION_ID slot.');
                    child.kill('SIGTERM');
                    return;
                }
                connectedAccounts.set(fingerprint, session.index);
            }
            if (line.includes('BOT_STATE=whatsapp_connected')) status.set(session.index, 'connected');
            else if (line.includes('BOT_STATE=online')) status.set(session.index, 'online');
            else if (line.includes('BOT_STATE=reconnecting')) status.set(session.index, 'reconnecting');
            else if (/\bConnected:/i.test(line)) status.set(session.index, 'connected');
            else if (/VoIP listening/i.test(line)) status.set(session.index, 'online');
            if (/connection.*close|logged out|invalid.*session|No usable auth/i.test(line)) {
                if (status.get(session.index) !== 'online') status.set(session.index, 'reconnecting');
            }
            (isError ? console.error : console.log)(`[Session ${session.index}] ${line}`);
        }
    };

    child.stdout.on('data', chunk => consume(chunk, false));
    child.stderr.on('data', chunk => consume(chunk, true));
    child.on('error', error => logSession(session.index, `Worker process error: ${error.message}`));
    child.on('exit', (code, signal) => {
        children.delete(session.index);
        lastHeartbeat.delete(session.index);
        status.set(session.index, 'stopped');
        if (shuttingDown) return;
        // Stopped by the admin panel (toggle OFF or delete) via the
        // discovery enforcement pass: do NOT restart, do NOT trigger
        // Mega cleanup (the file is either still there for a toggle, or
        // already deleted by the panel). A re-enable/re-pair lets the
        // next discovery start the number again.
        if (stoppedByAdmin.has(session.index)) {
            stoppedByAdmin.delete(session.index);
            reportStatus();
            return;
        }
        // Exit code 78 is emitted directly by index.js for terminal WhatsApp
        // authentication failures. This is more reliable than parsing child logs,
        // which can be split across stdout chunks or lost during process shutdown.
        if (authBlocked || code === 78) {
            if (!authReason) authReason = 'WhatsApp rejected/revoked this linked session (terminal authentication failure)';
            status.set(session.index, 'logged_out');
            terminalReason.set(session.index, authReason);
            logSession(session.index, '⛔ Restart disabled: ' + authReason + '. Stop any other runner using this WhatsApp account, then manually restart this workflow. Do not relink unless WhatsApp explicitly shows the device was logged out.');
            // Mega cleanup: this session logged out, so its Mega file is
            // stale. Remember the file's timestamp so a later discovery
            // poll never re-starts THAT file — a newer re-pair for the
            // same number is still startable — and ask the pair site to
            // delete the file so a future re-pair starts clean.
            // Fire-and-forget, never throws, never retries. Do NOT
            // delete the file if another live session uses the same
            // number — it may be a re-pair whose file is the live one.
            // No per-number log line: outcomes are batched into ONE
            // "[MEGA-AUTO] Mega cleanup: ..." summary line.
            const loggedOutDigits = String(session.number || '').replace(/[^0-9]/g, '');
            if (loggedOutDigits) deadMegaTimestamps.set(loggedOutDigits, Number(session.timestamp || 0) || 0);
            const otherLiveSameNumber = loggedOutDigits && sessions.some(s => s.index !== session.index && String(s.number || '').replace(/[^0-9]/g, '') === loggedOutDigits && !terminalReason.has(s.index));
            if (otherLiveSameNumber) {
                recordCleanupOutcome({ skipped: true, reason: 'live-same-number' });
            } else if (loggedOutDigits) {
                triggerMegaCleanup(loggedOutDigits, {
                    pairSiteUrl: process.env.PAIR_SITE_URL || DEFAULT_PAIR_SITE_URL,
                    cleanupSecret: process.env.PAIR_CLEANUP_SECRET || '',
                }).then(recordCleanupOutcome, (error) => recordCleanupOutcome({ error: error?.message || String(error) }));
            }
            reportStatus();
            if (terminalReason.size >= sessions.length) {
                console.error('⛔ All configured sessions are blocked by authentication/stream conflicts. Exiting with code 78 so the workflow does not restart-loop.');
                clearInterval(statusTimer);
                clearInterval(workerWatchdog);
                process.exit(78);
            }
            return;
        }
        const uptime = Date.now() - (startedAt.get(session.index) || Date.now());
        const previous = restartCounts.get(session.index) || 0;
        const count = uptime >= 300000 ? 1 : previous + 1;
        restartCounts.set(session.index, count);
        const delay = Math.min(60000, 5000 * (2 ** Math.min(count - 1, 4)));
        logSession(session.index, `Worker exited (code=${code}, signal=${signal || 'none'}); restart #${count} in ${Math.ceil(delay / 1000)}s`);
        setTimeout(() => launch(session), delay);
    });
}

let lastReportedSummary = '';
function reportStatus() {
    const counts = { starting: 0, connected: 0, online: 0, reconnecting: 0, stopped: 0, logged_out: 0 };
    for (const value of status.values()) counts[value] = (counts[value] || 0) + 1;
    // A worker reaches `online` only after WhatsApp's `Connected` event and
    // successful VoIP initialization. Count it in BOTH cumulative readiness
    // totals; the old mutually-exclusive counter incorrectly showed 0 connected.
    const whatsappConnected = counts.connected + counts.online;
    const summary = `📊 Sessions: ${sessions.length} configured | ${counts.online} VoIP-ready | ${whatsappConnected} WhatsApp-connected | ${counts.reconnecting} reconnecting | ${counts.starting} starting | ${counts.logged_out} logged-out/invalid | ${counts.stopped} stopped${pluginCount ? ` | ${pluginCount} plugins` : ''}`;
    if (summary !== lastReportedSummary) {
        console.log(summary);
        lastReportedSummary = summary;
    }
}
const statusTimer = setInterval(reportStatus, 60000);
statusTimer.unref();

// Mega auto-discovery: re-check every 10 minutes (env
// MEGA_DISCOVERY_INTERVAL_MS, default 600000), re-reading the
// megaAutoStart setting each time so toggling takes effect without a
// restart. The run itself is async and never throws.
const MEGA_DISCOVERY_INTERVAL_MS = Math.max(60000, Number(process.env.MEGA_DISCOVERY_INTERVAL_MS || 600000));
const megaDiscoveryTimer = setInterval(() => { void runMegaDiscovery(); }, MEGA_DISCOVERY_INTERVAL_MS);
megaDiscoveryTimer.unref();

function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(statusTimer);
    clearInterval(megaDiscoveryTimer);
    if (cleanupSummaryTimer) clearTimeout(cleanupSummaryTimer);
    clearInterval(workerWatchdog);
    console.log(`🛑 Multi-session manager received ${signal}; stopping all workers...`);
    for (const child of children.values()) child.kill(signal);
    setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const session of sessions) launch(session);
reportStatus();

// One Mega discovery run on startup (then every 10 minutes above).
void runMegaDiscovery();
