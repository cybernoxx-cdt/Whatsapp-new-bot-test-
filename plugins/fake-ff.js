export default {
 name:'fakeff', aliases:['fff','ffcard'], desc:'Generate a clearly labelled mock Free Fire profile card', category:'games', ownerOnly:false,
 async run({text,reply,sock,jid,m}) {
  const username=String(text||'').trim().slice(0,40);if(!username)return reply('Usage: .fakeff <display name>');
  const token=process.env.WHITE_SHADOW_API_TOKEN||process.env.FF_API_TOKEN;if(!token)return reply('⚠️ WHITE_SHADOW_API_TOKEN is not configured in the bot environment.');
  try{const r=await fetch('https://whiteshadow-x-api.onrender.com/api/tools/fake-ff?username='+encodeURIComponent(username)+'&apitoken='+encodeURIComponent(token),{signal:AbortSignal.timeout(60000)});if(!r.ok)throw new Error('API HTTP '+r.status);const type=(r.headers.get('content-type')||'').toLowerCase();if(!type.startsWith('image/'))throw new Error('API did not return an image');const b=Buffer.from(await r.arrayBuffer());if(!b.length||b.length>8*1024*1024)throw new Error('Image size invalid');await sock.sendMessage(jid,{image:b,caption:'🎮 *MOCK FREE FIRE CARD*\nDisplay name: '+username+'\n\n⚠️ This is a generated mock card, not an official account record.'},{quoted:m});
  }catch(e){return reply('❌ Card generation failed: '+e.message);}
 }
};