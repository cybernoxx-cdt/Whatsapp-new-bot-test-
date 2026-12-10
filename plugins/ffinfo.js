export default {
 name: 'ffsearch',
 aliases: ['ffinfo', 'ffuid'],
 desc: 'Look up a Free Fire player profile by UID',
 category: 'search',
 ownerOnly: false,

 async run({ text, reply }) {
  const uid = String(text || '').trim();
  if (!/^\\d{5,20}$/.test(uid)) {
   return reply('Usage: .ffinfo <Free Fire UID>');
  }

  const token = process.env.WHITE_SHADOW_API_TOKEN || process.env.FF_API_TOKEN;
  if (!token) {
   return reply('⚠️ WHITE_SHADOW_API_TOKEN is not configured in the bot environment.');
  }

  const safe = (value, fallback = 'N/A') =>
   value === undefined || value === null || value === '' ? fallback : String(value);

  const date = (value) => {
   if (!value) return 'N/A';
   const parsed = new Date(value);
   return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString().replace('T', ' ').replace('.000Z', ' UTC').replace('Z', ' UTC');
  };

  try {
   const url = new URL('https://whiteshadow-x-api.onrender.com/api/tools/ff-search');
   url.searchParams.set('uid', uid);
   url.searchParams.set('apitoken', token);

   const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
   if (!response.ok) {
    throw new Error('API returned HTTP ' + response.status);
   }

   const payload = await response.json();
   const data = payload?.result;

   if (payload?.success !== true || data?.success !== true || !data?.account) {
    return reply('❌ No Free Fire profile found for UID ' + uid + '.');
   }

   const account = data.account;
   const rank = data.rank || {};
   const br = rank.br || {};
   const cs = rank.cs || {};
   const clan = data.clan || {};
   const captain = clan.captain || {};
   const pet = data.pet || {};
   const equipped = data.equipped || {};
   const clothes = Array.isArray(equipped.clothes) ? equipped.clothes : [];
   const weapons = Array.isArray(equipped.weapon_skins) ? equipped.weapon_skins : [];

   const lines = [
    '🎮 *FREE FIRE PLAYER INFO*',
    '',
    '👤 *Nickname:* ' + safe(account.nickname),
    '🆔 *UID:* ' + safe(data.uid, uid),
    '🌍 *Region:* ' + safe(account.region) + ' (' + safe(account.server, 'Unknown server') + ')',
    '⭐ *Level:* ' + safe(account.level),
    '✨ *EXP:* ' + safe(account.exp),
    '❤️ *Likes:* ' + safe(account.liked),
    '🏅 *Badge Count:* ' + safe(account.badgeCount),
    '🎟️ *Elite Pass:* ' + (account.hasElitePass ? 'Yes' : 'No'),
    '🗣️ *Language:* ' + safe(account.language),
    '📝 *Signature:* ' + safe(account.signature),
    '',
    '🏆 *RANK DETAILS*',
    '🔫 *BR Rank:* ' + safe(br.tier) + (br.points !== undefined ? ' (' + br.points + ' points)' : ''),
    '⚔️ *CS Rank:* ' + safe(cs.tier) + (cs.stars !== undefined ? ' (' + cs.stars + ' stars)' : ''),
    '',
    '🏰 *GUILD DETAILS*',
    '📛 *Name:* ' + safe(clan.name, 'No guild'),
    '🆔 *Guild ID:* ' + safe(clan.id),
    '📊 *Level:* ' + safe(clan.level),
    '👥 *Members:* ' + safe(clan.memberCount) + '/' + safe(clan.capacity),
    '👑 *Captain:* ' + safe(captain.nickname),
    '',
    '🐾 *PET DETAILS*',
    '🆔 *Pet ID:* ' + safe(pet.id),
    '⭐ *Pet Level:* ' + safe(pet.level),
    '✨ *Pet EXP:* ' + safe(pet.exp),
    '🛡️ *Credit Score:* ' + safe(data.creditScore),
    '🎟️ *Prime Level:* ' + safe(data.elitePass?.primeLevel),
    '',
    '👕 *Equipped Items*',
    '👔 *Clothes:* ' + clothes.length,
    '🔫 *Weapon Skins:* ' + weapons.length,
    '',
    '📅 *Account Created:* ' + date(account.createAt),
    '🕒 *Last Login:* ' + date(account.lastLoginAt),
    '🔄 *Fetched:* ' + date(data.fetchedAt)
   ];

   const visuals = data.visuals || {};
   const links = [
    visuals.avatar_url ? '🖼️ *Avatar:* ' + visuals.avatar_url : '',
    visuals.head_pic_url ? '🧑 *Head:* ' + visuals.head_pic_url : '',
    visuals.banner_url ? '🎨 *Banner:* ' + visuals.banner_url : '',
    pet.icon_url ? '🐾 *Pet Icon:* ' + pet.icon_url : '',
    br.icon_url ? '🏆 *BR Rank Icon:* ' + br.icon_url : '',
    cs.icon_url ? '⚔️ *CS Rank Icon:* ' + cs.icon_url : ''
   ].filter(Boolean);

   if (links.length) {
    lines.push('', '*PROFILE IMAGES*', ...links);
   }

   return reply(lines.join('\\n'));
  } catch (error) {
   const message = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    ? 'API request timed out. Please try again shortly.'
    : (error?.message || 'Unknown error');
   return reply('❌ Free Fire lookup failed: ' + message);
  }
 }
};
