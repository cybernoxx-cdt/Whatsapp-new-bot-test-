export default {
 name:'alwaysoffline',
 aliases:['aoffline','offlinemode'],
 desc:'Always offline: hide online, show last seen',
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
     ? '👻 *Always Offline: ON*\nOnline status is hidden, last seen is shown. It stays ON after restart.'
     : '🟢 *Always Offline: OFF*\nOnline status is now shown.');
   } catch(e) { return reply('❌ Could not save setting: '+e.message); }
  }
  return reply('👻 *Always Offline:* '+(state?.alwaysOffline!==false?'ON':'OFF')+'\n🔐 Stored separately for this connected session.');
 }
};