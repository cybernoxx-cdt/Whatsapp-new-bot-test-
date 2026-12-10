const states=new WeakMap();
export default {
 name:'alwaysoffline', aliases:['aoffline','offlinemode'], desc:'Toggle offline presence for this connected bot session', category:'owner', ownerOnly:true,
 async run({sock,text,reply}) {
  const arg=String(text||'status').trim().toLowerCase();let enabled=states.get(sock)===true;
  if(arg==='on'){enabled=true;states.set(sock,true);await sock.sendPresenceUpdate('unavailable').catch(()=>{});return reply('👻 *Always Offline: ON*\nPresence is set to unavailable for this running session.');}
  if(arg==='off'){states.set(sock,false);await sock.sendPresenceUpdate('available').catch(()=>{});return reply('🟢 *Always Offline: OFF*\nNormal presence restored.');}
  if(!['status',''].includes(arg))return reply('Usage: .alwaysoffline on | off | status');
  return reply('👻 *Always Offline:* '+(enabled?'ON':'OFF')+'\nThis setting is in-memory and resets when the bot restarts.');
 }
};