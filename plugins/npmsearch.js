export default {
 name:'npm', aliases:['npmsearch'], desc:'Search npm package details', category:'tools', ownerOnly:false,
 async run({text,reply}) {
  const q=String(text||'').trim(); if(!q)return reply('Usage: .npm <package-name>');
  try { const res=await fetch('https://registry.npmjs.org/'+encodeURIComponent(q),{signal:AbortSignal.timeout(15000)}); if(!res.ok)throw new Error('Package not found (HTTP '+res.status+')'); const d=await res.json(); const ver=d['dist-tags']?.latest||'Unknown'; const repo=typeof d.repository==='string'?d.repository:d.repository?.url||'Not listed';
   return reply('📦 *NPM PACKAGE*\n\n*Name:* '+d.name+'\n*Version:* '+ver+'\n*Description:* '+(d.description||'Not available')+'\n*License:* '+(d.license||'Unknown')+'\n*Repository:* '+repo+'\n*URL:* https://www.npmjs.com/package/'+encodeURIComponent(d.name));
  } catch(e){return reply('❌ NPM search failed: '+e.message);}
 }
};