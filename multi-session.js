// Zero MD - isolated multi-session process supervisor
// Supports SESSION_ID as slot 1 and SESSION_ID_1 ... SESSION_ID_10 as slots 2 ... 11.

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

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
// `pluginCount` is captured from the first worker's "Plugins loaded"
// line (that per-session line is suppressed) and shown in the single
// status summary instead.
let pluginCount = 0;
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
        // Exit code 78 is emitted directly by index.js for terminal WhatsApp
        // authentication failures. This is more reliable than parsing child logs,
        // which can be split across stdout chunks or lost during process shutdown.
        if (authBlocked || code === 78) {
            if (!authReason) authReason = 'WhatsApp rejected/revoked this linked session (terminal authentication failure)';
            status.set(session.index, 'logged_out');
            terminalReason.set(session.index, authReason);
            logSession(session.index, '⛔ Restart disabled: ' + authReason + '. Stop any other runner using this WhatsApp account, then manually restart this workflow. Do not relink unless WhatsApp explicitly shows the device was logged out.');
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

function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(statusTimer);
    clearInterval(workerWatchdog);
    console.log(`🛑 Multi-session manager received ${signal}; stopping all workers...`);
    for (const child of children.values()) child.kill(signal);
    // A worker that ignores SIGTERM (or is stuck in a native call) must
    // not linger: a lingering worker keeps its WhatsApp socket alive and
    // fights the replacement run over the same session (401 stream
    // conflict / auto-logout). Force-kill anything still alive after 3s.
    setTimeout(() => {
        for (const child of children.values()) {
            try { child.kill('SIGKILL'); } catch {}
        }
        process.exit(0);
    }, 3000).unref();
    // Fallback exit if the SIGKILL timer itself is somehow delayed.
    setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const session of sessions) launch(session);
reportStatus();

