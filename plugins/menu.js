import { sendMenuMedia } from '../lib/menu-media.js';

const LABELS = {
  ai:'🤖 AI & Chat', download:'🎬 Movies & Downloads', movies:'🎬 Movies',
  tools:'🛠️ Tools', media:'🎧 Media & Audio', sticker:'🎨 Stickers',
  games:'🎮 Games', fun:'🎭 Fun', group:'👥 Group Management',
  owner:'👑 Owner Controls', search:'🔎 Search', utility:'🧰 Utilities',
  main:'⚙️ Main', general:'📌 General'
};
const commandLine = (p,prefix) => '▫️ `'+prefix+p.name+'`'+((p.aliases||[]).length?'  ('+p.aliases.map(a=>'`'+prefix+a+'`').join(', ')+')':'')+' — '+(p.desc||'No description');
export default {
  name:'menu', aliases:['help','commands'], desc:'Show categorized Zero MD command menu', category:'menu', ownerOnly:false,
  async run({config,prefix,state,sock,jid,m}) {
    const plugins=state.plugins||[];
    const groups=new Map();
    for(const p of plugins) {
      if(!p?.name||p.hidden||['menu','allcmds','xnxx'].includes(p.name)) continue;
      const cat=String(p.category||'general').toLowerCase();
      if(!groups.has(cat)) groups.set(cat,[]);
      groups.get(cat).push(p);
    }
    const caller=m?.pushName||m?.verifiedBizName||'there';
    const header=[
      '👋 Hey '+caller+'!',
      '✨ *'+config.botName+' — Command Center*',
      '',
      '*📞 CALL CONTROL*',
      '▫️ `'+prefix+'call on` — Enable auto call',
      '▫️ `'+prefix+'call off` — Disable auto call',
      '▫️ `'+prefix+'call` — Check call status',
      '',
      '📚 Full command list: `'+prefix+'allcmds`',
      '',
      '> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'
    ].join('\n');
    await sendMenuMedia(sock,jid,m,header,{gif:false});
    for(const [cat,list] of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))) {
      const lines=list.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>commandLine(p,prefix));
      const chunks=[];
      let current='*'+(LABELS[cat]||cat.toUpperCase())+'*';
      for(const line of lines) {
        if(current.length+line.length+1>3200) { chunks.push(current); current='*'+(LABELS[cat]||cat.toUpperCase())+'* (continued)'; }
        current+='\n'+line;
      }
      if(current) chunks.push(current);
      for(const chunk of chunks) await sock.sendMessage(jid,{text:chunk},{quoted:m});
    }
  }
};