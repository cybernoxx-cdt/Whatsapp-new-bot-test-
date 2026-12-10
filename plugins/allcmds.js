export default {
 name:'allcmds', aliases:['allcommands','cmdlist'], desc:'Show complete command list', category:'menu', hidden:true, ownerOnly:false,
 async run({state,prefix,reply,config}) {
  const plugins=(state.plugins||[]).filter(p=>p?.name&&!p.hidden&&!['menu','allcmds','xnxx'].includes(p.name)); const groups=new Map();
  for(const p of plugins){const cat=String(p.category||'general').toLowerCase();if(!groups.has(cat))groups.set(cat,[]);groups.get(cat).push(p);}
  const labels={ai:'🤖 AI & Chat',download:'🎬 Movies & Downloads',movies:'🎬 Movies',tools:'🛠️ Tools',media:'🎧 Media & Audio',sticker:'🎨 Stickers',games:'🎮 Games',fun:'🎭 Fun',group:'👥 Group Management',owner:'👑 Owner Controls',search:'🔎 Search',utility:'🧰 Utilities',main:'⚙️ Main',general:'📌 General'};
  const sections=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([cat,list])=>'*'+(labels[cat]||cat.toUpperCase())+'*\n'+list.sort((a,b)=>a.name.localeCompare(b.name)).map(p=>'▫️ `'+prefix+p.name+'`'+((p.aliases||[]).length?'  ('+p.aliases.map(a=>'`'+prefix+a+'`').join(', ')+')':'')+' — '+(p.desc||'No description')).join('\n'));
  let page='👋 *Hey! '+config.botName+' — All Commands*\n📦 *'+plugins.length+' commands*\n\n'; const pages=[];
  for(const section of sections){if(page.length+section.length>3300){pages.push(page);page='';}page+=section+'\n\n';} if(page)pages.push(page+'> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
  for(let i=0;i<pages.length;i++) await reply((pages.length>1?'*PAGE '+(i+1)+'/'+pages.length+'*\n':'')+pages[i]);
 }
};