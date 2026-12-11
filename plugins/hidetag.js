// Hidetag — owner / bot number only, silent for everyone else.
export default {
 name:'hidetag', aliases:['htag'], desc:'Mention all group participants silently', category:'group', ownerOnly:true, silent:true,
 async run({sock,jid,m,text,isOwner,reply}) {
  if(!isOwner)return;
  if(!String(jid).endsWith('@g.us'))return reply('❌ Group chats only.');
  const meta=await sock.groupMetadata(jid);
  const members=(meta.participants||[]).map(p=>p.id).filter(Boolean);
  if(!members.length)return reply('No participants found.');
  const body=String(text||'').trim()||'📢 *Attention Everyone!*';
  if(body.length>1000)return reply('Message is too long (max 1000 characters).');
  await sock.sendMessage(jid,{text:body,mentions:members},{quoted:m});
 }
};
