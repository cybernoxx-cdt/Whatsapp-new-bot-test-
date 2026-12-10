export default {
 name:'deepseek', aliases:['ds','ai'], desc:'Ask a general-purpose AI assistant', category:'ai', ownerOnly:false,
 async run({text,reply,sock,jid,m}) {
  const prompt=String(text||'').trim();if(!prompt)return reply('Usage: .deepseek <question>');if(prompt.length>4000)return reply('Question is too long (max 4000 characters).');
  const token=process.env.DEEPSEEK_API_TOKEN||process.env.WHITE_SHADOW_API_TOKEN;if(!token)return reply('⚠️ Set DEEPSEEK_API_TOKEN in the bot environment first.');
  try{await sock.sendMessage(jid,{react:{text:'⏳',key:m.key}}).catch(()=>{});const url='https://whiteshadow-x-api.onrender.com/api/ai/deepseekr1?q='+encodeURIComponent(prompt)+'&think=false&apitoken='+encodeURIComponent(token);const r=await fetch(url,{signal:AbortSignal.timeout(60000),headers:{accept:'application/json'}});if(!r.ok)throw new Error('AI API HTTP '+r.status);const d=await r.json();const answer=d.result?.answer||d.answer;if(!d.success&&!d.status||!answer)throw new Error('AI service returned no answer');await reply(String(answer).slice(0,12000));await sock.sendMessage(jid,{react:{text:'✅',key:m.key}}).catch(()=>{});
  }catch(e){await sock.sendMessage(jid,{react:{text:'❌',key:m.key}}).catch(()=>{});return reply('❌ AI request failed: '+e.message);}
 }
};