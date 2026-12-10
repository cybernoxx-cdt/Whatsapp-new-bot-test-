export default {
 name:'ffsearch', aliases:['ffinfo','ffuid'], desc:'Look up public Free Fire player profile by UID', category:'search', ownerOnly:false,
 async run({text,reply}) {
  const uid=String(text||'').trim(); if(!/^\d{5,20}$/.test(uid))return reply('Usage: .ffsearch <numeric UID>');
  const token=process.env.WHITE_SHADOW_API_TOKEN||process.env.FF_API_TOKEN; if(!token)return reply('⚠️ WHITE_SHADOW_API_TOKEN is not configured in the bot environment.');
  try{const r=await fetch('https://whiteshadow-x-api.onrender.com/api/tools/ff-search?uid='+encodeURIComponent(uid)+'&apitoken='+encodeURIComponent(token),{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error('API HTTP '+r.status);const d=await r.json();const p=d?.data?.player;if(!d?.status||!p)return reply('No player data found for UID '+uid+'.');
   return reply('🎮 *FREE FIRE PLAYER*\n\n👤 *Nickname:* '+(p.nickname||'N/A')+'\n🆔 *UID:* '+(p.accountId||uid)+'\n🌍 *Region:* '+(d.data.meta?.region||'N/A')+'\n📶 *Level:* '+(p.level??'N/A')+'\n🏆 *BR Rank:* '+(p.rank||'N/A')+'\n🎯 *CS Rank:* '+(p.csRank||'N/A')+'\n❤️ *Likes:* '+(p.liked??'N/A')+'\n🏠 *Guild:* '+(p.guild?.guildName||'None'));
  }catch(e){return reply('❌ Free Fire lookup failed: '+e.message);}
 }
};