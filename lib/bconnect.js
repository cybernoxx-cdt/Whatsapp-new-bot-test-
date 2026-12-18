// Per-session connect-notice switch (shared by index.js + plugins/bconnect.js).
// Every time the bot (re)starts, each connected session sends a
// "⚙️ Zero MD — Connected" ButtonV2 card to its own inbox. The main owner
// can turn that card on/off PER SESSION with .bconnect. The choice is
// saved in MongoDB (settings.connectNotice:<number>) so it survives
// restarts and applies on every session. When MongoDB is down the same
// key falls back to ./data/settings.json, the same file index.js
// loadSettings() uses. DEFAULT ON: no stored row means the card is sent.
// A hung MongoDB query must never block connect or a command: every
// settings query gets a 3s timeout, and reads fail OPEN (card sent).
import mongoose from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';

const clean = (v) => String(v || '').replace(/[^0-9]/g, '');

export const ALIVE_TTL_MS = 2 * 60 * 1000; // heartbeat within 2 min = alive
const SETTINGS_FILE = './data/settings.json';
const CACHE_TTL_MS = 10 * 1000;
const DB_TIMEOUT_MS = 3000;

const withTimeout = (promise, ms, label) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' timed out after ' + ms + 'ms')), ms)),
]);

// The Setting model (same schema/collection as index.js + antidelete.js).
// Test seam: setSettingModel() lets a mock test inject an in-memory
// model; passing null restores the real one.
let injectedModel = null;
export function setSettingModel(model) { injectedModel = model; }
function getSettingModel() {
    if (injectedModel) return injectedModel;
    return mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({
        key: { type: String, unique: true },
        value: mongoose.Schema.Types.Mixed,
    }, { collection: 'settings', autoIndex: true }));
}

const dbOn = () => mongoose.connection.readyState === 1;

export function connectNoticeKey(number) {
    return `connectNotice:${clean(number)}`;
}

export function sessionAliveKey(number) {
    return `sessionAlive:${clean(number)}`;
}

// --- local-file fallback (same file as index.js loadSettings) ---
function readLocal(key) {
    try {
        if (!fs.existsSync(SETTINGS_FILE)) return undefined;
        const j = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
        return j?.[key];
    } catch { return undefined; }
}

function writeLocal(key, value) {
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
    const current = fs.existsSync(SETTINGS_FILE)
        ? JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8') || '{}') : {};
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ ...current, [key]: value }, null, 2));
}

// --- per-number notice cache (10s TTL) ---
const noticeCache = new Map(); // number -> { value, checkedAt }

export function clearNoticeCache() { noticeCache.clear(); }

// Read this session's connect-notice setting. DEFAULT ON: a missing row
// (or any read error) means the card is sent — fail open, today's behaviour.
export async function readConnectNotice(number, force = false) {
    const n = clean(number);
    if (!n) return true;
    const cached = noticeCache.get(n);
    if (!force && cached && Date.now() - cached.checkedAt < CACHE_TTL_MS) return cached.value;
    let value = true;
    try {
        if (dbOn()) {
            const row = await withTimeout(
                getSettingModel().findOne({ key: connectNoticeKey(n) }),
                DB_TIMEOUT_MS, 'Connect notice load',
            );
            if (row) value = row.value !== false;
        } else {
            const local = readLocal(connectNoticeKey(n));
            if (local !== undefined) value = local !== false;
        }
    } catch (e) {
        console.log('[BCONNECT] Connect notice read failed, defaulting ON:', e?.message || e);
        value = true;
    }
    noticeCache.set(n, { value, checkedAt: Date.now() });
    return value;
}

// The gate index.js calls before sending the connect card. Returns true
// when the card should be sent. Never throws.
export async function shouldSendConnectNotice(number) {
    try {
        return await readConnectNotice(number);
    } catch {
        return true;
    }
}

export async function writeConnectNotice(number, enabled) {
    const n = clean(number);
    if (!n || n.length < 10 || n.length > 15) return { ok: false, reason: 'invalid' };
    const value = !!enabled;
    if (dbOn()) {
        try {
            await withTimeout(
                getSettingModel().findOneAndUpdate(
                    { key: connectNoticeKey(n) }, { value }, { upsert: true },
                ),
                DB_TIMEOUT_MS, 'Connect notice save',
            );
            noticeCache.set(n, { value, checkedAt: Date.now() });
            return { ok: true };
        } catch (e) {
            console.log('[BCONNECT] MongoDB save failed, using local file:', e?.message || e);
        }
    }
    try {
        writeLocal(connectNoticeKey(n), value);
        noticeCache.set(n, { value, checkedAt: Date.now() });
        return { ok: true };
    } catch {
        return { ok: false, reason: 'save_failed' };
    }
}

// Connected sessions, from the sessionAlive:* heartbeats index.js writes
// every 60s (value = Date.now()). Alive = heartbeat within ALIVE_TTL_MS.
// Returns [{ number, aliveAt }] sorted by number. Never throws.
export async function listAliveSessions() {
    let rows = [];
    try {
        if (dbOn()) {
            const found = await withTimeout(
                getSettingModel().find({ key: /^sessionAlive:/ }).lean(),
                DB_TIMEOUT_MS, 'Alive sessions list',
            );
            rows = Array.isArray(found) ? found : [];
        }
    } catch (e) {
        console.log('[BCONNECT] Alive sessions list failed:', e?.message || e);
        rows = [];
    }
    const now = Date.now();
    return rows
        .map((r) => ({
            number: clean(String(r?.key || '').replace(/^sessionAlive:/, '')),
            aliveAt: Number(r?.value) || 0,
        }))
        .filter((s) => s.number.length >= 10 && s.number.length <= 15)
        .filter((s) => now - s.aliveAt < ALIVE_TTL_MS)
        .sort((a, b) => a.number.localeCompare(b.number));
}
