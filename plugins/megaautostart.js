// Zero MD — Mega Auto Session Start toggle (.megaautostart)
// Turns the supervisor's Mega auto-discovery on/off. The switch is the
// `megaAutoStart` boolean in the MongoDB `settings` collection (same
// `{key, value}` shape as index.js's Setting model); the supervisor
// re-reads it on every discovery run (every 10 minutes), so toggling
// takes effect without a restart. Default OFF.
//   .megaautostart on   — start sessions found in the Mega account
//   .megaautostart off  — stop auto-starting Mega sessions
//   .megaautostart      — show the current status
// Owner-only. No new dependency (mongoose is already one).

import mongoose from 'mongoose';

const Setting = mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({
    key: { type: String, unique: true },
    value: mongoose.Schema.Types.Mixed,
}, { collection: 'settings', autoIndex: true }));
const MEGA_AUTO_START_KEY = 'megaAutoStart';

async function readSetting() {
    try {
        if (mongoose.connection?.readyState !== 1) return null;
        const doc = await Setting.findOne({ key: MEGA_AUTO_START_KEY });
        return doc?.value === true;
    } catch {
        return null;
    }
}

export default {
    name: 'megaautostart',
    aliases: ['mega'],
    desc: 'Turn Mega Auto Session Start on/off (auto-start sessions found in the Mega account)',
    category: 'tools',
    ownerOnly: true,

    async run(ctx) {
        const { reply, isOwner, isSudo, args } = ctx;
        if (!isOwner && !isSudo) return;
        const sub = String(args?.[0] || '').toLowerCase().trim();
        if (sub === 'on' || sub === 'off') {
            const value = sub === 'on';
            try {
                if (mongoose.connection?.readyState !== 1) {
                    return reply('❌ *Mega Auto Session Start:* MongoDB is not connected, so the setting cannot be saved right now. Try again once the bot is online.');
                }
                await Setting.findOneAndUpdate(
                    { key: MEGA_AUTO_START_KEY },
                    { $set: { value } },
                    { upsert: true }
                );
                return reply(
                    `✅ *Mega Auto Session Start:* \`${value ? 'ON' : 'OFF'}\`\n\n` +
                    (value
                        ? 'New sessions found in the Mega account will be started automatically (checked every 10 minutes).'
                        : 'Mega sessions will no longer be auto-started.') +
                    '\n\n▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
                );
            } catch (e) {
                return reply('❌ *Mega Auto Session Start:* could not save the setting (' + (e?.message || e) + ').');
            }
        }
        if (sub) {
            return reply('❌ *Usage:* `.megaautostart on` or `.megaautostart off` — or just `.megaautostart` to see the current status.');
        }
        const current = await readSetting();
        const state = current === null ? 'UNKNOWN (MongoDB not connected)' : (current ? 'ON' : 'OFF');
        return reply(
            `⚙️ *Mega Auto Session Start:* \`${state}\`\n\n` +
            '`.megaautostart on` — start Mega sessions automatically\n' +
            '`.megaautostart off` — stop auto-starting them\n\n' +
            '▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
        );
    },
};
