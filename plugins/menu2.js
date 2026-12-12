// .menu2 — Zero MD HTML menu card (rich message)
import { sendHtmlRich } from '../lib/html-rich.js';

const MENU_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #fff; }
.wrap { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.98), rgba(10,12,18,0.98)); border: 2px solid #a855f7; border-radius: 18px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75), inset 0 0 40px rgba(168,85,247,0.06); }
.head { padding: 18px 16px 12px; text-align: center; background: linear-gradient(135deg, rgba(168,85,247,0.25), rgba(59,130,246,0.15)); border-bottom: 1px solid rgba(255,255,255,0.06); }
.logo { font-size: 26px; font-weight: 900; letter-spacing: 2px; background: linear-gradient(90deg, #c084fc, #60a5fa); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
.sub { font-size: 10px; letter-spacing: 2px; color: #94a3b8; font-weight: 700; text-transform: uppercase; margin-top: 4px; }
.body { padding: 12px 14px; }
.cat { margin-bottom: 12px; }
.cat-t { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #c084fc; text-transform: uppercase; margin-bottom: 6px; }
.cmds { display: flex; flex-wrap: wrap; gap: 6px; }
.cmd { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 5px 9px; font-size: 11px; font-weight: 700; color: #e2e8f0; }
.cmd b { color: #fff; }
.note { font-size: 10px; color: #64748b; text-align: center; line-height: 1.5; padding: 4px 0 2px; }
.foot { text-align: center; font-size: 9px; font-weight: 700; letter-spacing: 1.2px; color: #64748b; text-transform: uppercase; padding: 10px; border-top: 1px dashed rgba(255,255,255,0.1); }
.foot span { color: #a855f7; font-weight: 900; }
</style>
<body>
<div class="wrap">
  <div class="card">
    <div class="head">
      <div class="logo">✦ ZERO MD ✦</div>
      <div class="sub">Command Center</div>
    </div>
    <div class="body">
      <div class="cat"><div class="cat-t">🎮 Games</div><div class="cmds"><span class="cmd"><b>.dino</b> Dino Runner</span><span class="cmd"><b>.flappy</b> Flappy Bird</span><span class="cmd"><b>.cargame</b> Highway Rush</span><span class="cmd"><b>.jet</b> Galaxy Attack</span></div></div>
      <div class="cat"><div class="cat-t">📞 Call Control</div><div class="cmds"><span class="cmd"><b>.acall</b></span><span class="cmd"><b>.vcall</b></span><span class="cmd"><b>.gcall</b></span><span class="cmd"><b>.calllink</b></span></div></div>
      <div class="cat"><div class="cat-t">🤖 AI &amp; Chat</div><div class="cmds"><span class="cmd"><b>.gemini</b></span></div></div>
      <div class="cat"><div class="cat-t">🎬 Movies &amp; Downloads</div><div class="cmds"><span class="cmd"><b>.yt</b></span><span class="cmd"><b>.song</b></span><span class="cmd"><b>.video</b></span><span class="cmd"><b>.cinesubz</b></span><span class="cmd"><b>.sinhalasub</b></span><span class="cmd"><b>.modapk</b></span></div></div>
      <div class="cat"><div class="cat-t">🎭 Fun &amp; Stickers</div><div class="cmds"><span class="cmd"><b>.sticker</b></span><span class="cmd"><b>.sa2</b></span><span class="cmd"><b>.saudio</b></span><span class="cmd"><b>.fakeff</b></span></div></div>
      <div class="cat"><div class="cat-t">📌 General</div><div class="cmds"><span class="cmd"><b>.menu</b></span><span class="cmd"><b>.alive</b></span><span class="cmd"><b>.ping</b></span><span class="cmd"><b>.info</b></span><span class="cmd"><b>.owner</b></span></div></div>
      <div class="cat"><div class="cat-t">👥 Group Management</div><div class="cmds"><span class="cmd"><b>.add</b></span><span class="cmd"><b>.kick</b></span><span class="cmd"><b>.promote</b></span><span class="cmd"><b>.tagall</b></span><span class="cmd"><b>.ginfo</b></span><span class="cmd"><b>.pin</b></span></div></div>
      <div class="cat"><div class="cat-t">🎧 Media &amp; Audio</div><div class="cmds"><span class="cmd"><b>.tts</b></span><span class="cmd"><b>.voicechanger</b></span><span class="cmd"><b>.convert</b></span><span class="cmd"><b>.tourl</b></span></div></div>
      <div class="cat"><div class="cat-t">🔎 Search</div><div class="cmds"><span class="cmd"><b>.pinterest</b></span><span class="cmd"><b>.npmsearch</b></span><span class="cmd"><b>.ffinfo</b></span></div></div>
      <div class="cat"><div class="cat-t">🛠️ Tools</div><div class="cmds"><span class="cmd"><b>.features</b></span><span class="cmd"><b>.upstatus</b></span><span class="cmd"><b>.save</b></span><span class="cmd"><b>.vv</b></span></div></div>
      <div class="cat"><div class="cat-t">👑 Owner Controls</div><div class="cmds"><span class="cmd"><b>.restart</b></span><span class="cmd"><b>.alwaysoffline</b></span></div></div>
      <div class="note">Type <b>.menu</b> for the native category menu.<br/>Type <b>.menu all</b> to see every command.</div>
    </div>
    <div class="foot">Engineered by <span>Savendra Dampriya</span> ⚡</div>
  </div>
</div>
</body>`;

export default {
    name: 'menu2',
    aliases: ['menuhtml', 'htmlmenu'],
    desc: 'Open the Zero MD HTML menu card',
    category: 'general',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, MENU_HTML, '✦ ZERO MD MENU ✦');
    },
};
