import { sendMenuMedia } from '../lib/menu-media.js';

const LABELS = { ai:'🤖 AI & Chat', download:'🎬 Movies & Downloads', movies:'🎬 Movies', tools:'🛠️ Tools', media:'🎧 Media & Audio', sticker:'🎨 Stickers', games:'🎮 Games', fun:'🎭 Fun', group:'👥 Group Management', owner:'👑 Owner Controls', search:'🔎 Search', utility:'🧰 Utilities', main:'⚙️ Main', general:'📌 General' };
export default {
  name:'menu', aliases:['help','commands'], desc:'Show categorized Zero MD command menu', category:'menu', ownerOnly:false,
  async run({config,prefix,state,sock,jid,m}) {
    const plugins=state.plugins||[]; const groups=new Map();
    for(const p of plugins){ if(!p?.name||p.hidden||['menu','allcmds','xnxx'].includes(p.name)) continue; const cat=String(p.category||'general').toLowerCase(); if(!groups.has(cat)) groups.set(cat,[]); groups.get(cat).push(p); }
    const body=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([cat,list])=>'*'+(LABELS[cat]||cat.toUpperCase())+'*\n'+list.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'▫️ `'+prefix+p.name+'`'+((p.aliases||[]).length?'  ('+p.aliases.map(a=>'`'+prefix+a+'`').join(', ')+')':'')+' — '+(p.desc||'No description')).join('\n')).join('\n\n');
    const caller=m?.pushName||m?.verifiedBizName||'there';
    const caption=['👋 Hey '+caller+'!','✨ *'+config.botName+' — Command Center*','', '*📞 CALL CONTROL*','▫️ `'+prefix+'call on` — Enable auto call','▫️ `'+prefix+'call off` — Disable auto call','▫️ `'+prefix+'call` — Check call status','',body,'','📚 Full command list: `'+prefix+'allcmds`','', '> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'].join('\n');
    await sendMenuMedia(sock,jid,m,caption,{gif:false});

  }
};