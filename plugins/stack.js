// .stack — Stack Tower game (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';

const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.97), rgba(10,12,18,0.97)); border: 2px solid #22c55e; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #22c55e; font-weight: 800; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }
.title .dot { width: 6px; height: 6px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 8px #22c55e; animation: pulse 1.4s infinite; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
.score-badge { font-size: 20px; font-weight: 900; color: #22c55e; font-variant-numeric: tabular-nums; font-family: monospace; letter-spacing: 2px; }
.best-badge { font-size: 10px; color: #737373; font-variant-numeric: tabular-nums; font-family: monospace; }
.stat-row { display: flex; gap: 8px; margin-bottom: 8px; }
.stat-pill { flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 5px 8px; text-align: center; }
.stat-pill .lbl { font-size: 8px; letter-spacing: 1px; color: #64748b; text-transform: uppercase; font-weight: 700; }
.stat-pill .val { font-size: 13px; font-weight: 900; color: #fff; font-variant-numeric: tabular-nums; }
#game-container { position: relative; width: 100%; border-radius: 14px; overflow: hidden; border: 2px solid #1e293b; box-shadow: inset 0 0 30px rgba(0,0,0,0.6); }
canvas { width: 100%; display: block; background: #0b1020; touch-action: none; }
.combo-pop { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%); font-size: 22px; font-weight: 900; color: #facc15; text-shadow: 0 0 16px rgba(250,204,21,0.8), 0 2px 0 rgba(0,0,0,0.6); letter-spacing: 1px; opacity: 0; pointer-events: none; white-space: nowrap; }
.combo-pop.show { animation: popfade 0.9s ease-out forwards; }
@keyframes popfade { 0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6); } 20% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); } 100% { opacity: 0; transform: translate(-50%, -70%) scale(1); } }
.btn-row { display: flex; gap: 8px; margin-top: 12px; }
.btn { flex: 1; padding: 11px; border: none; border-radius: 10px; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-size: 13px; font-weight: 900; letter-spacing: 1px; cursor: pointer; }
.btn:active { transform: scale(0.97); }
.drop-btn { flex: 2; background: linear-gradient(135deg, #f59e0b, #ea580c); font-size: 15px; }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px;">Stack Tower 🗼</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">0</div>
        <div class="best-badge" id="best">BEST 0</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Height</div><div class="val" id="heightStat">0</div></div>
      <div class="stat-pill"><div class="lbl">Combo</div><div class="val" id="comboStat">x0</div></div>
      <div class="stat-pill"><div class="lbl">Perfect</div><div class="val" id="perfectStat">0</div></div>
    </div>
    <div id="game-container">
      <canvas id="c"></canvas>
      <div class="combo-pop" id="comboPop">PERFECT!</div>
    </div>
    <div class="btn-row">
      <button class="btn drop-btn" id="dropBtn">⬇ DROP BLOCK</button>
      <button class="btn" id="startBtn">▶ START</button>
    </div>
    <div class="btn-row">
      <button class="btn" id="restartBtn" style="background: linear-gradient(135deg, #334155, #1e293b);">↻ RESTART</button>
    </div>
    <div class="credit-bar">Engineered by <span>SAVENDRA DAMPRiya</span> ⚡</div>
  </div>
</div>
<script>
(function() {
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
      this.rect(x, y, w, h);
      return this;
    };
  }
  var cvs = document.getElementById('c');
  var ctx = cvs.getContext('2d');
  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var heightEl = document.getElementById('heightStat');
  var comboEl = document.getElementById('comboStat');
  var perfectEl = document.getElementById('perfectStat');
  var startBtn = document.getElementById('startBtn');
  var restartBtn = document.getElementById('restartBtn');
  var dropBtn = document.getElementById('dropBtn');
  var comboPop = document.getElementById('comboPop');

  var W = 360, H = 480, BH = 22, BASE_W = 220, PERFECT_TOL = 5;
  cvs.width = W;
  cvs.height = H;

  var blocks, moving, debris, score, best, combo, perfects, running, over, camY, raf, lastT;
  var stars = [];
  for (var si = 0; si < 46; si++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.4 + 0.4, a: Math.random() * 0.5 + 0.15 });
  }

  try { best = parseInt(localStorage.getItem('stack_best_v1') || '0', 10) || 0; } catch (e) { best = 0; }
  bestEl.textContent = 'BEST ' + best;

  function hueFor(n) { return (200 + n * 14) % 360; }
  function blockColor(hue, light) { return 'hsl(' + hue + ', 72%, ' + light + '%)'; }

  function speedFor() { return Math.min(3.4, 1.5 + score * 0.07); }

  function reset() {
    var baseX = (W - BASE_W) / 2;
    blocks = [{ x: baseX, w: BASE_W, y: H - 70, hue: hueFor(0) }];
    moving = null;
    debris = [];
    score = 0; combo = 0; perfects = 0;
    over = false; running = false; camY = 0;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    updateHud();
    draw(0);
  }

  function spawnMoving() {
    var top = blocks[blocks.length - 1];
    var dir = (blocks.length % 2 === 0) ? 1 : -1;
    var startX = dir === 1 ? -top.w : W;
    moving = { x: startX, w: top.w, y: top.y - BH, dir: dir, hue: hueFor(blocks.length) };
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    heightEl.textContent = String(blocks.length - 1);
    comboEl.textContent = 'x' + combo;
    perfectEl.textContent = String(perfects);
    if (score > best) {
      best = score;
      try { localStorage.setItem('stack_best_v1', String(best)); } catch (e) {}
      bestEl.textContent = 'BEST ' + best;
    }
  }

  function showCombo(n) {
    comboPop.textContent = n > 1 ? 'PERFECT x' + n + '!' : 'PERFECT!';
    comboPop.classList.remove('show');
    void comboPop.offsetWidth;
    comboPop.classList.add('show');
  }

  function drop() {
    if (!running || over || !moving) return;
    var top = blocks[blocks.length - 1];
    var m = moving;
    var dx = m.x - top.x;
    if (Math.abs(dx) <= PERFECT_TOL) {
      combo += 1; perfects += 1;
      var grow = Math.min(BASE_W, top.w + 5);
      var nx = top.x + (top.w - grow) / 2;
      blocks.push({ x: nx, w: grow, y: m.y, hue: m.hue });
      score += 1 + Math.min(combo, 5);
      showCombo(combo);
    } else {
      combo = 0;
      var left = Math.max(m.x, top.x);
      var right = Math.min(m.x + m.w, top.x + top.w);
      var overlap = right - left;
      if (overlap <= 0) {
        debris.push({ x: m.x, w: m.w, y: m.y, vy: 0.6, hue: m.hue, alpha: 1 });
        moving = null;
        updateHud();
        return gameOver();
      }
      if (m.x < top.x) {
        debris.push({ x: m.x, w: top.x - m.x, y: m.y, vy: 0.6, hue: m.hue, alpha: 1 });
      } else if (m.x + m.w > top.x + top.w) {
        debris.push({ x: top.x + top.w, w: (m.x + m.w) - (top.x + top.w), y: m.y, vy: 0.6, hue: m.hue, alpha: 1 });
      }
      blocks.push({ x: left, w: overlap, y: m.y, hue: m.hue });
      score += 1;
    }
    updateHud();
    spawnMoving();
  }

  function gameOver() {
    over = true; running = false;
    startBtn.textContent = '▶ START';
  }

  function draw(dt) {
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b1020');
    bg.addColorStop(0.6, '#101a33');
    bg.addColorStop(1, '#0a0f1e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      ctx.fillStyle = 'rgba(255,255,255,' + st.a + ')';
      ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
    }
    var groundY = H - 48 - camY;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = 'rgba(34,197,94,0.35)';
    ctx.fillRect(0, groundY, W, 2);

    var i, b, y;
    for (i = 0; i < blocks.length; i++) {
      b = blocks[i];
      y = b.y - camY;
      if (y > H + BH || y < -BH) continue;
      ctx.fillStyle = blockColor(b.hue, 55);
      ctx.beginPath(); ctx.roundRect(b.x, y, b.w, BH, 5); ctx.fill();
      ctx.fillStyle = blockColor(b.hue, 68);
      ctx.beginPath(); ctx.roundRect(b.x, y, b.w, 7, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.roundRect(b.x + 4, y + 3, Math.max(0, b.w - 8), 2, 1); ctx.fill();
    }
    for (i = 0; i < debris.length; i++) {
      var d = debris[i];
      y = d.y - camY;
      ctx.globalAlpha = Math.max(0, d.alpha);
      ctx.fillStyle = blockColor(d.hue, 45);
      ctx.beginPath(); ctx.roundRect(d.x, y, d.w, BH, 5); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (moving && running && !over) {
      y = moving.y - camY;
      ctx.fillStyle = blockColor(moving.hue, 55);
      ctx.beginPath(); ctx.roundRect(moving.x, y, moving.w, BH, 5); ctx.fill();
      ctx.fillStyle = blockColor(moving.hue, 68);
      ctx.beginPath(); ctx.roundRect(moving.x, y, moving.w, 7, 5); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.roundRect(moving.x + 4, y + 3, Math.max(0, moving.w - 8), 2, 1); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(moving.x, y, moving.w, BH);
      ctx.setLineDash([]);
    }

    if (!running && !over) {
      ctx.fillStyle = 'rgba(11,16,32,0.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#22c55e';
      ctx.font = '900 28px monospace';
      ctx.fillText('STACK TOWER', W / 2, H / 2 - 46);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 13px sans-serif';
      ctx.fillText('Tap, click or press SPACE', W / 2, H / 2 - 12);
      ctx.fillText('to drop the sliding block.', W / 2, H / 2 + 8);
      ctx.fillText('Stack it high. Do not miss!', W / 2, H / 2 + 28);
      ctx.fillStyle = '#facc15';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('Perfect drops build a combo!', W / 2, H / 2 + 52);
    }
    if (over) {
      ctx.fillStyle = 'rgba(11,16,32,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ef4444';
      ctx.font = '900 28px monospace';
      ctx.fillText('GAME OVER', W / 2, H / 2 - 40);
      ctx.fillStyle = '#fff';
      ctx.font = '900 17px monospace';
      ctx.fillText('Score: ' + score, W / 2, H / 2 - 6);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 13px sans-serif';
      ctx.fillText('Best: ' + best + '  |  Height: ' + (blocks.length - 1), W / 2, H / 2 + 18);
      ctx.fillText('Tap RESTART to play again', W / 2, H / 2 + 42);
    }
  }

  function loop(t) {
    if (!running && over) { draw(0); raf = null; return; }
    var dt = lastT ? Math.min(50, t - lastT) : 16;
    lastT = t;
    var step = dt / 16.7;
    if (running && !over && moving) {
      moving.x += moving.dir * speedFor() * step;
      if (moving.dir === 1 && moving.x > W) { moving.x = -moving.w; }
      if (moving.dir === -1 && moving.x + moving.w < 0) { moving.x = W; }
    }
    for (var i = debris.length - 1; i >= 0; i--) {
      var d = debris[i];
      d.vy += 0.35 * step;
      d.y += d.vy * step;
      d.alpha -= 0.012 * step;
      if (d.y - camY > H + 40 || d.alpha <= 0) debris.splice(i, 1);
    }
    var topY = blocks[blocks.length - 1].y;
    var targetCam = Math.max(0, (H - 190) - topY);
    camY += (targetCam - camY) * 0.12;
    draw(dt);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (over) reset();
    if (running) return;
    running = true;
    startBtn.textContent = '▶ PLAYING';
    if (!moving) spawnMoving();
    lastT = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    draw(0);
  }

  dropBtn.addEventListener('click', function(e) { e.preventDefault(); if (!running && !over) { start(); } else { drop(); } });
  startBtn.addEventListener('click', function(e) { e.preventDefault(); start(); });
  restartBtn.addEventListener('click', function(e) { e.preventDefault(); reset(); start(); });
  cvs.addEventListener('click', function(e) { e.preventDefault(); if (!running && !over) { start(); } else { drop(); } });
  cvs.addEventListener('touchstart', function(e) { e.preventDefault(); if (!running && !over) { start(); } else { drop(); } }, { passive: false });
  window.addEventListener('keydown', function(e) {
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!running && !over) { start(); } else { drop(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      start();
    }
  });

  reset();
})();
</script>
</body>
</html>`;

export default {
    name: 'stack',
    aliases: ['stacktower', 'tower'],
    desc: 'Play Stack Tower game',
    category: 'games',
    ownerOnly: false,
    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🗼 STACK TOWER — Zero MD');
    },
};
