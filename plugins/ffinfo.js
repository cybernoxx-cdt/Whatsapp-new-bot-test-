export default {
 name: 'ffsearch',
 aliases: ['ffinfo', 'ffuid'],
 desc: 'Look up a Free Fire player profile by UID',
 category: 'search',
 ownerOnly: false,

 async run({ sock, jid, m, text, reply }) {
  const uid = String(text || '').trim();
  if (!/^\d{5,20}$/.test(uid)) {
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
    '╭━━━〔 🎮 𝗙𝗥𝗘𝗘 𝗙𝗜𝗥𝗘 𝗣𝗟𝗔𝗬𝗘𝗥 𝗜𝗡𝗙𝗢 〕━━━╮',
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
   const imageItems = [];
   const addImage = (url, caption) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
    if (imageItems.some(item => item.url === url)) return;
    imageItems.push({ url, caption });
   };

   addImage(visuals.avatar_url, '🖼️ Player Avatar');
   addImage(visuals.head_pic_url, '🧑 Head');
   addImage(visuals.banner_url, '🎨 Profile Banner');
   addImage(pet.icon_url, '🐾 Pet');
   addImage(br.icon_url, '🏆 BR Rank');
   addImage(cs.icon_url, '⚔️ CS Rank');
   clothes.forEach((item, index) => addImage(item?.icon, '👕 Equipped Clothes ' + (index + 1) + ' • ID: ' + safe(item?.id)));
   weapons.forEach((item, index) => addImage(item?.icon, '🔫 Weapon Skin ' + (index + 1) + ' • ID: ' + safe(item?.id)));   
   if (imageItems.length) {
    lines.push('', '🖼️ *PROFILE ALBUM:* ' + imageItems.length + ' images');
   }

   await reply(lines.join('\n'));

   if (imageItems.length) {
    const albumCaption = '🎮 *FREE FIRE PROFILE ALBUM*\n'
     + '👤 ' + safe(account.nickname) + '\n'
     + '🆔 UID: ' + safe(data.uid, uid) + '\n'
     + '🌍 ' + safe(account.region) + ' • Level ' + safe(account.level)
     + '\n\n> ✦ Zero MD';
    imageItems[0].caption = albumCaption + '\n\n' + imageItems[0].caption;

    const downloaded = await Promise.all(imageItems.slice(0, 15).map(async item => {
     try {
      const imageResponse = await fetch(item.url, {
       headers: { Accept: 'image/*', 'User-Agent': 'Mozilla/5.0 ZeroMD/1.0' },
       signal: AbortSignal.timeout(12000),
      });
      if (!imageResponse.ok) {
       console.warn('[FFINFO] Skipping image:', imageResponse.status, item.url);
       return null;
      }
      const type = imageResponse.headers.get('content-type') || '';
      if (!type.toLowerCase().startsWith('image/')) return null;
      const bytes = Buffer.from(await imageResponse.arrayBuffer());
      if (!bytes.length || bytes.length > 8 * 1024 * 1024) return null;
      return { image: bytes, caption: item.caption };
     } catch (imageError) {
      console.warn('[FFINFO] Image download failed:', imageError?.message || imageError);
      return null;
     }
    }));
    const readyImages = downloaded.filter(Boolean);

    if (readyImages.length === 1) {
     await sock.sendMessage(jid, { image: readyImages[0].image, caption: readyImages[0].caption }, { quoted: m });
    } else if (readyImages.length > 1) {
     await sock.sendMessage(jid, { album: readyImages }, { quoted: m });
    } else {
     await reply('⚠️ Player details loaded, but the image host did not provide any valid profile images.');
    }
   }
   return;
  } catch (error) {
   const message = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    ? 'API request timed out. Please try again shortly.'
    : (error?.message || 'Unknown error');
   return reply('❌ Free Fire lookup failed: ' + message);
  }
 }
};
