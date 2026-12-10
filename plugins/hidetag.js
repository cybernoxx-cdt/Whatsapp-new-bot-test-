export default {
 name:'hidetag', aliases:['tagall','mentionall'], desc:'Mention all current group participants with a message', category:'group', ownerOnly:false,
 async run({sock,jid,m,text,isOwner,reply}) {
  if(!String(jid).endsWith('@g.us'))return reply('❌ Group chats only.');if(!isOwner)return reply('❌ Owner only.');
  const meta=await sock.groupMetadata(jid);const members=(meta.participants||[]).map(p=>p.id).filter(Boolean);if(!members.length)return reply('No participants found.');
  const body=String(text||'').trim()||'Attention everyone!';if(body.length>1000)return reply('Message is too long (max 1000 characters).');
  await sock.sendMessage(jid,{text:'📢 '+body,mentions:members},{quoted:m});
 }
};