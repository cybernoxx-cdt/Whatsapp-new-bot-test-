// .snake — Play classic Snake inside WhatsApp (HTML rich message game)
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
canvas { width: 100%; display: block; background: #0f172a; touch-action: none; }
.pad { display: grid; grid-template-columns: repeat(3, 56px); grid-template-rows: repeat(3, 44px); gap: 6px; justify-content: center; margin-top: 12px; }
.pad button { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; color: #fff; font-size: 18px; font-weight: 900; cursor: pointer; }
.pad button:active { background: rgba(34,197,94,0.35); transform: scale(0.94); }
.btn-row { display: flex; gap: 8px; margin-top: 12px; }
.btn { flex: 1; padding: 11px; border: none; border-radius: 10px; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-size: 13px; font-weight: 900; letter-spacing: 1px; cursor: pointer; }
.btn:active { transform: scale(0.97); }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px;">Snake 🐍</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">0</div>
        <div class="best-badge" id="best">BEST 0</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Length</div><div class="val" id="lenStat">3</div></div>
      <div class="stat-pill"><div class="lbl">Speed</div><div class="val" id="speedStat">1.0x</div></div>
      <div class="stat-pill"><div class="lbl">Food</div><div class="val" id="foodStat">0</div></div>
    </div>
    <div id="game-container">
      <canvas id="c"></canvas>
    </div>
    <div class="pad">
      <span></span><button data-dir="up" aria-label="Up">▲</button><span></span>
      <button data-dir="left" aria-label="Left">◀</button><button data-dir="down" aria-label="Down">▼</button><button data-dir="right" aria-label="Right">▶</button>
      <span></span><button id="pauseBtn" aria-label="Pause">⏸</button><span></span>
    </div>
    <div class="btn-row">
      <button class="btn" id="startBtn">▶ START</button>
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
  var lenEl = document.getElementById('lenStat');
  var speedEl = document.getElementById('speedStat');
  var foodEl = document.getElementById('foodStat');
  var startBtn = document.getElementById('startBtn');
  var restartBtn = document.getElementById('restartBtn');
  var pauseBtn = document.getElementById('pauseBtn');

  var COLS = 18, ROWS = 18;
  var CELL = 20;
  cvs.width = COLS * CELL;
  cvs.height = ROWS * CELL;

  var snake, dir, nextDir, food, score, best, eaten, running, over, paused, timer;

  try { best = parseInt(localStorage.getItem('snake_best_v1') || '0', 10) || 0; } catch (e) { best = 0; }
  bestEl.textContent = 'BEST ' + best;

  function speed() { return Math.max(70, 170 - Math.floor(score / 5) * 12); }
  function speedLabel() { return (170 / speed()).toFixed(1) + 'x'; }

  function reset() {
    snake = [{ x: 9, y: 9 }, { x: 8, y: 9 }, { x: 7, y: 9 }];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    score = 0; eaten = 0; over = false; paused = false;
    placeFood();
    updateHud();
    draw();
  }

  function placeFood() {
    var free = [];
    for (var x = 0; x < COLS; x++) {
      for (var y = 0; y < ROWS; y++) {
        var onSnake = false;
        for (var i = 0; i < snake.length; i++) {
          if (snake[i].x === x && snake[i].y === y) { onSnake = true; break; }
        }
        if (!onSnake) free.push({ x: x, y: y });
      }
    }
    if (free.length === 0) { food = null; return; }
    food = free[Math.floor(Math.random() * free.length)];
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    lenEl.textContent = String(snake.length);
    speedEl.textContent = speedLabel();
    foodEl.textContent = String(eaten);
    if (score > best) {
      best = score;
      try { localStorage.setItem('snake_best_v1', String(best)); } catch (e) {}
      bestEl.textContent = 'BEST ' + best;
    }
  }

  function setDir(x, y) {
    if (running && !over && !paused) {
      if (dir.x === -x && dir.y === -y) return;
      if (dir.x === x && dir.y === y) return;
      nextDir = { x: x, y: y };
    }
  }

  function step() {
    if (!running || over || paused) return;
    dir = nextDir;
    var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS) { return gameOver(); }
    for (var i = 0; i < snake.length; i++) {
      if (snake[i].x === head.x && snake[i].y === head.y) { return gameOver(); }
    }
    snake.unshift(head);
    if (food && head.x === food.x && head.y === food.y) {
      score += 10; eaten += 1;
      updateHud();
      placeFood();
      if (!food) { return gameOver(true); }
    } else {
      snake.pop();
    }
    draw();
    timer = setTimeout(step, speed());
  }

  function gameOver(won) {
    over = true; running = false;
    if (timer) { clearTimeout(timer); timer = null; }
    draw();
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.fillRect(0, 0, cvs.width, cvs.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#22c55e';
    ctx.font = '900 26px monospace';
    ctx.fillText(won ? 'YOU WIN!' : 'GAME OVER', cvs.width / 2, cvs.height / 2 - 24);
    ctx.fillStyle = '#fff';
    ctx.font = '900 16px monospace';
    ctx.fillText('Score: ' + score, cvs.width / 2, cvs.height / 2 + 6);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('Tap RESTART to play again', cvs.width / 2, cvs.height / 2 + 32);
    startBtn.textContent = '▶ START';
  }

  function draw() {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, cvs.width, cvs.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    for (var gx = 0; gx <= COLS; gx++) { ctx.beginPath(); ctx.moveTo(gx * CELL, 0); ctx.lineTo(gx * CELL, cvs.height); ctx.stroke(); }
    for (var gy = 0; gy <= ROWS; gy++) { ctx.beginPath(); ctx.moveTo(0, gy * CELL); ctx.lineTo(cvs.width, gy * CELL); ctx.stroke(); }
    if (food) {
      var fx = food.x * CELL + CELL / 2, fy = food.y * CELL + CELL / 2;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(fx, fy, CELL * 0.36, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fca5a5';
      ctx.beginPath(); ctx.arc(fx - 3, fy - 3, 3, 0, Math.PI * 2); ctx.fill();
    }
    for (var i = snake.length - 1; i >= 0; i--) {
      var s = snake[i];
      var px = s.x * CELL, py = s.y * CELL;
      if (i === 0) {
        ctx.fillStyle = '#4ade80';
        ctx.beginPath(); ctx.roundRect(px + 1, py + 1, CELL - 2, CELL - 2, 6); ctx.fill();
        ctx.fillStyle = '#052e16';
        var ex = px + CELL / 2, ey = py + CELL / 2;
        var exOff = dir.x * 4, eyOff = dir.y * 4;
        ctx.beginPath(); ctx.arc(ex - 4 + exOff, ey - 3 + eyOff, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex + 4 + exOff, ey - 3 + eyOff, 2.2, 0, Math.PI * 2); ctx.fill();
      } else {
        var shade = 34 - Math.min(i, 12);
        ctx.fillStyle = i % 2 === 0 ? '#22c55e' : '#16a34a';
        ctx.beginPath(); ctx.roundRect(px + 1.5, py + 1.5, CELL - 3, CELL - 3, 5); ctx.fill();
      }
    }
    if (!running && !over) {
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#22c55e';
      ctx.font = '900 24px monospace';
      ctx.fillText('SNAKE', cvs.width / 2, cvs.height / 2 - 14);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('Eat the red food. Do not hit walls', cvs.width / 2, cvs.height / 2 + 10);
      ctx.fillText('or your own tail. Tap START.', cvs.width / 2, cvs.height / 2 + 30);
    }
    if (paused && !over) {
      ctx.fillStyle = 'rgba(15,23,42,0.7)';
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = '900 22px monospace';
      ctx.fillText('PAUSED', cvs.width / 2, cvs.height / 2);
    }
  }

  function start() {
    if (over) reset();
    if (running && !paused) return;
    running = true; paused = false;
    pauseBtn.textContent = '⏸';
    startBtn.textContent = '▶ PLAYING';
    if (timer) clearTimeout(timer);
    timer = setTimeout(step, speed());
    draw();
  }

  function togglePause() {
    if (!running || over) return;
    paused = !paused;
    pauseBtn.textContent = paused ? '▶' : '⏸';
    if (paused) { if (timer) { clearTimeout(timer); timer = null; } draw(); }
    else { timer = setTimeout(step, speed()); }
  }

  var padBtns = document.querySelectorAll('.pad button[data-dir]');
  for (var b = 0; b < padBtns.length; b++) {
    padBtns[b].addEventListener('click', function(e) {
      e.preventDefault();
      var d = this.getAttribute('data-dir');
      if (d === 'up') setDir(0, -1);
      else if (d === 'down') setDir(0, 1);
      else if (d === 'left') setDir(-1, 0);
      else if (d === 'right') setDir(1, 0);
    });
  }
  pauseBtn.addEventListener('click', function(e) { e.preventDefault(); togglePause(); });
  startBtn.addEventListener('click', function(e) { e.preventDefault(); start(); });
  restartBtn.addEventListener('click', function(e) { e.preventDefault(); reset(); start(); });

  var sx = 0, sy = 0;
  cvs.addEventListener('touchstart', function(e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  cvs.addEventListener('touchend', function(e) {
    var dx = e.changedTouches[0].clientX - sx;
    var dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
    else setDir(0, dy > 0 ? 1 : -1);
  }, { passive: true });

  window.addEventListener('keydown', function(e) {
    if (e.code === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); setDir(0, -1); }
    else if (e.code === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); setDir(0, 1); }
    else if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); setDir(-1, 0); }
    else if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); setDir(1, 0); }
    else if (e.code === 'Space') { e.preventDefault(); if (!running || over) start(); else togglePause(); }
  });

  reset();
})();
</script>
</body>
</html>`;

export default {
    name: 'snake',
    aliases: ['snakegame'],
    desc: 'Play classic Snake inside WhatsApp',
    category: 'games',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🐍 Snake');
    },
};
