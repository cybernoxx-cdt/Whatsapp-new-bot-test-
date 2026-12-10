import sharp from 'sharp';
import { getMenuImage } from '../lib/menu-media.js';

const ORDER = ['call','ai','download','fun','games','general','group','media','owner','search','tools'];
const LABELS = {
  call:'📞 CALL CONTROL', ai:'🤖 AI & Chat', download:'🎬 Movies & Downloads',
  fun:'🎭 Fun', games:'🎮 Games', general:'📌 General',
  group:'👥 Group Management', media:'🎧 Media & Audio',
  owner:'👑 Owner Controls', search:'🔎 Search', tools:'🛠️ Tools'
};
const ALIASES = {
  chatbot:'ai', movie:'download', movies:'download', downloader:'download',
  game:'games', groups:'group', admin:'group', moderation:'group',
  settings:'owner', audio:'media', sticker:'fun', tool:'tools',
  utility:'tools', utilities:'tools', voip:'call', main:'general', info:'general'
};
const HIDDEN = new Set(['menu','allcmds','xnxx','hentai','porn','adult','nsfw']);

function categoryOf(p) {
  const raw=String(p.category||'general').toLowerCase().trim();
  if (LABELS[raw]) return raw;
  if (ALIASES[raw]) return ALIASES[raw];
  const n=String(p.name||'').toLowerCase();
  if (/call|vcall|acall/.test(n)) return 'call';
  if (/gemini|deepseek|ai/.test(n)) return 'ai';
  if (/movie|cinesubz|sinhalasub|modapk|modgame|oldgame|video|yt/.test(n)) return 'download';
  if (/game|chess|dino|flappy|jet|car/.test(n)) return 'games';
  if (/group|kick|hidetag|antilink/.test(n)) return 'group';
  if (/owner|restart|offline|settings|sudo/.test(n)) return 'owner';
  if (/search|pinterest|npm/.test(n)) return 'search';
  if (/sticker|saudio|sa2/.test(n)) return 'fun';
  if (/convert|audio|voice|media|tourl|link|tts|sinhala/.test(n)) return 'media';
  return 'general';
}
function cleanDescription(value) {
  return String(value||'No description').replace(/[\r\n]+/g,' ').replace(/\s+/g,' ').trim();
}
function wrap(value, max=54) {
  const words=String(value).split(/\s+/); const out=[]; let line='';
  for (const word of words) {
    if (!line) line=word;
    else if ((line+' '+word).length<=max) line+=' '+word;
    else { out.push(line); line=word; }
  }
  if(line) out.push(line);
  return out;
}
function xml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
}
function makeMenuSvg(lines, width, height, topHeight) {
  let y=topHeight+58;
  const nodes=[];
  for (const item of lines) {
    if (item.type==='heading') {
      y+=22;
      nodes.push('<text x="54" y="'+y+'" font-family="Arial,sans-serif" font-size="31" font-weight="700" fill="#ffffff">'+xml(item.text)+'</text>');
      y+=48;
    } else {
      for(const part of wrap(item.text,54)) {
        nodes.push('<text x="62" y="'+y+'" font-family="Arial,sans-serif" font-size="25" fill="#f3f7f5">'+xml(part)+'</text>');
        y+=37;
      }
    }
  }
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'"><rect x="0" y="0" width="'+width+'" height="'+height+'" fill="#0b1715"/><rect x="0" y="'+topHeight+'" width="'+width+'" height="'+(height-topHeight)+'" fill="#10513d"/>'+nodes.join('')+'</svg>');
}
export default {
  name:'menu', aliases:['help','commands'], desc:'Show the complete categorized Zero MD menu',
  category:'menu', ownerOnly:false,
  async run({config,prefix,state,sock,jid,m}) {
    const plugins=(state.plugins||[]).filter(p=>p?.name&&!p.hidden&&!HIDDEN.has(String(p.name).toLowerCase()))
      .filter(p=>!['adult','nsfw','hentai','porn'].includes(String(p.category||'').toLowerCase()));
    const groups=new Map();
    for(const p of plugins){const cat=categoryOf(p);if(!groups.has(cat))groups.set(cat,[]);groups.get(cat).push(p);}
    const caller=String(m?.pushName||m?.verifiedBizName||'there').replace(/[\r\n]+/g,' ').trim();
    const lines=[
      {type:'heading',text:'👋 Hey '+caller+'!'},
      {type:'heading',text:'✨ '+config.botName+' — Command Center'},
      {type:'blank'}
    ];
    const call=[...groups.entries()].find(([k])=>k==='call');
    lines.push({type:'heading',text:LABELS.call});
    lines.push({type:'text',text:'▫️ `'+prefix+'call on` — Enable auto call'});
    lines.push({type:'text',text:'▫️ `'+prefix+'call off` — Disable auto call'});
    lines.push({type:'text',text:'▫️ `'+prefix+'call` — Check call status'});
    for(const [cat,list] of [...groups.entries()].sort(([a],[b])=>ORDER.indexOf(a)-ORDER.indexOf(b))) {
      if(cat==='call') continue;
      lines.push({type:'heading',text:LABELS[cat]||'🛠️ '+cat.toUpperCase()});
      for(const p of list.sort((a,b)=>a.name.localeCompare(b.name))) {
        // Intentionally omit all aliases: no parenthesized command clutter.
        lines.push({type:'text',text:'▫️ `'+prefix+p.name+'` — '+cleanDescription(p.desc)});
      }
    }
    lines.push({type:'heading',text:'▰▱ 𝗭𝖾𝗋𝗈 𝗠𝖣 ▰▱'});
    const width=960, topHeight=540, lineCount=lines.reduce((n,x)=>n+(x.type==='heading'?2:x.type==='blank'?1:wrap(x.text,54).length),0);
    const height=Math.max(1200,topHeight+100+lineCount*39);
    if(height>18000) throw new Error('Menu is too large to render as one image.');
    const base=await getMenuImage();
    const overlay=makeMenuSvg(lines,width,height,topHeight);
    const image=await sharp({create:{width,height,channels:3,background:'#10513d'}})
      .composite([
        {input:await sharp(base).resize(width,topHeight,{fit:'cover'}).jpeg().toBuffer(),top:0,left:0},
        {input:overlay,top:0,left:0}
      ]).jpeg({quality:82,mozjpeg:true}).toBuffer();
    await sock.sendMessage(jid,{image,mimetype:'image/jpeg',caption:'✨ '+config.botName+' — Complete Command Center'},{quoted:m});
  }
};
