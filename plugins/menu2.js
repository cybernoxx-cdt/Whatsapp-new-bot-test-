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
.cmd { cursor: pointer; }
.cmd:active { transform: scale(0.96); }
.pop { position: fixed; z-index: 99; background: #a855f7; color: #fff; font-size: 11px; font-weight: 800; padding: 6px 12px; border-radius: 20px; pointer-events: none; opacity: 0; transition: opacity .15s; box-shadow: 0 4px 16px rgba(0,0,0,0.5); }
.pop.pa { opacity: 1; }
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
      <div class="cat"><div class="cat-t">🎮 Games</div><div class="cmds"><span class="cmd" data-cmd=".dino"><b>.dino</b> Dino Runner</span><span class="cmd" data-cmd=".flappy"><b>.flappy</b> Flappy Bird</span><span class="cmd" data-cmd=".cargame"><b>.cargame</b> Highway Rush</span><span class="cmd" data-cmd=".jet"><b>.jet</b> Galaxy Attack</span><span class="cmd" data-cmd=".snake"><b>.snake</b> Snake</span><span class="cmd" data-cmd=".game2048"><b>.game2048</b> 2048</span><span class="cmd" data-cmd=".tictactoe"><b>.tictactoe</b> Tic-Tac-Toe</span><span class="cmd" data-cmd=".cricket"><b>.cricket</b> Cricket</span><span class="cmd" data-cmd=".stack"><b>.stack</b> Stack Tower</span><span class="cmd" data-cmd=".pingpong"><b>.pingpong</b> Ping Pong</span></div></div>
      <div class="cat"><div class="cat-t">📞 Call Control</div><div class="cmds"><span class="cmd" data-cmd=".acall"><b>.acall</b></span><span class="cmd" data-cmd=".vcall"><b>.vcall</b></span><span class="cmd" data-cmd=".gcall"><b>.gcall</b></span><span class="cmd" data-cmd=".calllink"><b>.calllink</b></span></div></div>
      <div class="cat"><div class="cat-t">🤖 AI &amp; Chat</div><div class="cmds"><span class="cmd" data-cmd=".gemini"><b>.gemini</b></span></div></div>
      <div class="cat"><div class="cat-t">🎬 Movies &amp; Downloads</div><div class="cmds"><span class="cmd" data-cmd=".yt"><b>.yt</b></span><span class="cmd" data-cmd=".song"><b>.song</b></span><span class="cmd" data-cmd=".video"><b>.video</b></span><span class="cmd" data-cmd=".cinesubz"><b>.cinesubz</b></span><span class="cmd" data-cmd=".sinhalasub"><b>.sinhalasub</b></span><span class="cmd" data-cmd=".modapk"><b>.modapk</b></span></div></div>
      <div class="cat"><div class="cat-t">🎭 Fun &amp; Stickers</div><div class="cmds"><span class="cmd" data-cmd=".sticker"><b>.sticker</b></span><span class="cmd" data-cmd=".sa2"><b>.sa2</b></span><span class="cmd" data-cmd=".saudio"><b>.saudio</b></span><span class="cmd" data-cmd=".fakeff"><b>.fakeff</b></span></div></div>
      <div class="cat"><div class="cat-t">📌 General</div><div class="cmds"><span class="cmd" data-cmd=".menu"><b>.menu</b></span><span class="cmd" data-cmd=".alive"><b>.alive</b></span><span class="cmd" data-cmd=".ping"><b>.ping</b></span><span class="cmd" data-cmd=".info"><b>.info</b></span><span class="cmd" data-cmd=".owner"><b>.owner</b></span></div></div>
      <div class="cat"><div class="cat-t">👥 Group Management</div><div class="cmds"><span class="cmd" data-cmd=".add"><b>.add</b></span><span class="cmd" data-cmd=".kick"><b>.kick</b></span><span class="cmd" data-cmd=".promote"><b>.promote</b></span><span class="cmd" data-cmd=".tagall"><b>.tagall</b></span><span class="cmd" data-cmd=".ginfo"><b>.ginfo</b></span><span class="cmd" data-cmd=".pin"><b>.pin</b></span></div></div>
      <div class="cat"><div class="cat-t">🎧 Media &amp; Audio</div><div class="cmds"><span class="cmd" data-cmd=".tts"><b>.tts</b></span><span class="cmd" data-cmd=".voicechanger"><b>.voicechanger</b></span><span class="cmd" data-cmd=".convert"><b>.convert</b></span><span class="cmd" data-cmd=".tourl"><b>.tourl</b></span></div></div>
      <div class="cat"><div class="cat-t">🔎 Search</div><div class="cmds"><span class="cmd" data-cmd=".pinterest"><b>.pinterest</b></span><span class="cmd" data-cmd=".npmsearch"><b>.npmsearch</b></span><span class="cmd" data-cmd=".ffinfo"><b>.ffinfo</b></span></div></div>
      <div class="cat"><div class="cat-t">🛠️ Tools</div><div class="cmds"><span class="cmd" data-cmd=".features"><b>.features</b></span><span class="cmd" data-cmd=".upstatus"><b>.upstatus</b></span><span class="cmd" data-cmd=".save"><b>.save</b></span><span class="cmd" data-cmd=".vv"><b>.vv</b></span></div></div>
      <div class="cat"><div class="cat-t">👑 Owner Controls</div><div class="cmds"><span class="cmd" data-cmd=".restart"><b>.restart</b></span><span class="cmd" data-cmd=".alwaysoffline"><b>.alwaysoffline</b></span></div></div>
      <div class="note">👆 Tap any command to copy it.<br/>Type <b>.menu</b> for the native category menu.</div>
    </div>
    <div class="foot">Engineered by <span>Savendra Dampriya</span> ⚡</div>
  </div>
</div>
<script>
(function(){
  function popup(x, y) {
    var p = document.createElement('div');
    p.innerText = 'Copied!';
    p.className = 'pop';
    p.style.left = (x - 20) + 'px';
    p.style.top = (y - 24) + 'px';
    document.body.appendChild(p);
    setTimeout(function(){ p.classList.add('pa'); }, 10);
    setTimeout(function(){ p.remove(); }, 600);
  }
  function copy(text, x, y) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand('copy'); } catch(e) {}
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { navigator.clipboard.writeText(text); } catch(e) {}
    }
    ta.remove();
    popup(x, y);
  }
  document.body.addEventListener('click', function(ev) {
    var chip = ev.target.closest ? ev.target.closest('.cmd') : null;
    if (!chip) return;
    var txt = chip.getAttribute('data-cmd');
    if (txt) copy(txt, ev.clientX, ev.clientY);
  });
})();
</script>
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
