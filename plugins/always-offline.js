export default {
 name:'alwaysoffline',
 aliases:['aoffline','offlinemode'],
 desc:'Set always-offline presence, stored separately for each MongoDB session',
 category:'owner',
 ownerOnly:true,
 async run({sock,text,reply,state}) {
  const arg=String(text||'status').trim().toLowerCase();
  if(!['on','off','status',''].includes(arg)) return reply('Usage: .alwaysoffline on | off | status');
  if(arg==='on'||arg==='off') {
   if(typeof state?.setAlwaysOffline!=='function') return reply('❌ Session settings are not available.');
   try {
    const enabled=await state.setAlwaysOffline(arg==='on');
    return reply(enabled
     ? '👻 *Always Offline: ON*\\nSaved to MongoDB for this WhatsApp session only. It will remain ON after restart.'
     : '🟢 *Always Offline: OFF*\\nSaved to MongoDB for this WhatsApp session only.');
   } catch(e) { return reply('❌ Could not save this session setting to MongoDB: '+e.message); }
  }
  return reply('👻 *Always Offline:* '+(state?.alwaysOffline!==false?'ON':'OFF')+'\\n🔐 Stored separately for this connected session.');
 }
};