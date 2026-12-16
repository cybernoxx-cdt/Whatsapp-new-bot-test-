export default {
 name:'allcmds', aliases:['allcommands','cmdlist'], desc:'Show complete command list', category:'menu', hidden:true, ownerOnly:false,
 async run({state,prefix,reply,config}) {
  const plugins=(state.plugins||[]).filter(p=>p?.name&&!p.hidden&&!['menu','allcmds'].includes(p.name));
  const groups=new Map();
  for(const p of plugins){const cat=String(p.category||'general').toLowerCase();if(!groups.has(cat))groups.set(cat,[]);groups.get(cat).push(p);}
  const labels={ai:'🤖 AI & Chat',download:'🎬 Movies & Downloads',movies:'🎬 Movies',tools:'🛠️ Tools',media:'🎧 Media & Audio',sticker:'🎨 Stickers',fun:'🎭 Fun',group:'👥 Group Management',owner:'👑 Owner Controls',search:'🔎 Search',utility:'🧰 Utilities',main:'⚙️ Main',general:'📌 General','adult 18+':'🔞 ADULT 18+'};
  const lines=[];
  for(const [cat,list] of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))){
   lines.push('*'+(labels[cat]||cat.toUpperCase())+'*');
   for(const p of list.sort((a,b)=>a.name.localeCompare(b.name))){
    const aliases=(p.aliases||[]).map(a=>'`'+prefix+a+'`').join(', ');
    lines.push('▫️ `'+prefix+p.name+'`'+(aliases?'  ('+aliases+')':'')+' — '+(p.desc||'No description'));
   }
   lines.push('');
  }
  const pages=[];let page='👋 *Hey! '+config.botName+' — All Commands*\n📦 *'+plugins.length+' plugins*\n\n';
  for(const line of lines){
   if(page.length+line.length+1>3200){pages.push(page);page='';}
   page+=line+'\n';
  }
  if(page.trim())pages.push(page+'> ▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱');
  for(let i=0;i<pages.length;i++) await reply((pages.length>1?'*PAGE '+(i+1)+'/'+pages.length+'*\n':'')+pages[i]);
 }
};