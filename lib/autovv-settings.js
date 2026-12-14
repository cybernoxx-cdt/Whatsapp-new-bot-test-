// Auto view-once forwarding setting (default ON).
//
// Storage mirrors plugins/antidelete.js exactly: the shared MongoDB
// `settings` collection when connected, otherwise ./data/autovv.json.
// The setting survives bot restarts (MongoDB). Reads are cached for 10s.
import mongoose from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';

const KEY = 'autovv:enabled';
const SETTINGS_FILE = path.resolve('data/autovv.json');
const Setting = mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({
    key: { type: String, unique: true },
    value: mongoose.Schema.Types.Mixed,
}, { collection: 'settings', autoIndex: true }));

let cache = { value: true, checkedAt: 0 };

export async function isAutoVvEnabled(force = false) {
    if (!force && Date.now() - cache.checkedAt < 10000) return cache.value;
    try {
        if (mongoose.connection.readyState === 1) {
            const row = await Setting.findOne({ key: KEY }).lean();
            cache = { value: row ? row.value !== false : true, checkedAt: Date.now() };
            return cache.value;
        }
        if (fs.existsSync(SETTINGS_FILE)) {
            const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
            cache = { value: data.enabled !== false, checkedAt: Date.now() };
            return cache.value;
        }
    } catch (error) {
        console.log('[AUTOVV] Settings read failed:', error?.message || error);
    }
    cache = { value: true, checkedAt: Date.now() };
    return true;
}

export async function setAutoVvEnabled(value) {
    if (mongoose.connection.readyState === 1) {
        await Setting.findOneAndUpdate(
            { key: KEY },
            { $set: { value: !!value } },
            { upsert: true, new: true }
        );
    } else {
        fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ enabled: !!value }, null, 2));
    }
    cache = { value: !!value, checkedAt: Date.now() };
}
