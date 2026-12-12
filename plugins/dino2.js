// .dino2 — Advanced Chrome-style Dino Runner (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';
const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "Apple Color Emoji", "Segoe UI Emoji", sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.97), rgba(10,12,18,0.97)); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 2px solid #535353; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #535353; font-weight: 800; text-transform: uppercase; display:flex; align-items:center; gap:6px; }
.title .dot{ width:6px; height:6px; border-radius:50%; background:#22c55e; box-shadow:0 0 8px #22c55e; animation: pulse 1.4s infinite; }
@keyframes pulse{ 0%,100%{opacity:1} 50%{opacity:.3} }
.score-badge { font-size: 20px; font-weight: 900; color: #535353; font-variant-numeric: tabular-nums; font-family: monospace; letter-spacing: 2px; }
.best-badge { font-size: 10px; color: #737373; font-variant-numeric: tabular-nums; font-family: monospace; }
.stat-row { display:flex; gap:8px; margin-bottom:8px; }
.stat-pill { flex:1; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:5px 8px; text-align:center; }
.stat-pill .lbl{ font-size:8px; letter-spacing:1px; color:#64748b; text-transform:uppercase; font-weight:700; }
.stat-pill .val{ font-size:13px; font-weight:900; color:#fff; font-variant-numeric: tabular-nums; }
#game-container { position: relative; width: 100%; height: 300px; border-radius: 14px; overflow: hidden; border: 2px solid #1e293b; box-shadow: inset 0 0 30px rgba(0,0,0,0.6); }
canvas { width: 100%; height: 100%; display: block; touch-action: none; }
.btn-row { display:flex; gap:8px; margin-top:10px; }
.ctl-btn { flex:1; border:1px solid rgba(255,255,255,0.12); background:rgba(255,255,255,0.06); color:#e2e8f0; font-size:12px; font-weight:800; letter-spacing:1px; border-radius:10px; padding:9px 4px; cursor:pointer; text-transform:uppercase; }
.ctl-btn:active { background:rgba(255,255,255,0.16); transform:scale(0.97); }
.ctl-btn.duck { background:rgba(34,197,94,0.18); border-color:rgba(34,197,94,0.5); color:#86efac; }
.ctl-btn.wide { flex:2; }
.tap-hint { margin-top: 10px; text-align: center; font-size: 10px; color: #64748b; letter-spacing: 1px; font-weight: 800; text-transform: uppercase; padding: 8px; background: rgba(0,0,0,0.3); border-radius: 10px; line-height: 1.6; }
.overlay { position:absolute; left:0; top:0; width:100%; height:100%; display:none; align-items:center; justify-content:center; flex-direction:column; text-align:center; z-index:5; border-radius:14px; }
.overlay.show { display:flex; }
.overlay .panel { background:rgba(10,12,18,0.88); border:1px solid rgba(255,255,255,0.14); border-radius:16px; padding:18px 22px; box-shadow:0 10px 30px rgba(0,0,0,0.6); }
.overlay h3 { font-size:20px; font-weight:900; letter-spacing:2px; color:#fff; font-family:monospace; }
.overlay p { font-size:12px; color:#94a3b8; margin-top:6px; font-variant-numeric:tabular-nums; }
.overlay .big { font-size:26px; font-weight:900; color:#22c55e; font-family:monospace; margin-top:4px; }
.overlay .restart { margin-top:12px; background:#22c55e; color:#04120a; border:none; font-size:13px; font-weight:900; letter-spacing:1px; border-radius:10px; padding:10px 22px; cursor:pointer; text-transform:uppercase; }
.overlay .restart:active { transform:scale(0.96); }
.milestone { position:absolute; left:50%; top:38%; transform:translate(-50%,-50%); font-family:monospace; font-size:30px; font-weight:900; letter-spacing:4px; color:#facc15; text-shadow:0 0 18px rgba(250,204,21,0.8), 0 2px 0 rgba(0,0,0,0.4); opacity:0; pointer-events:none; z-index:4; transition:opacity 0.15s; white-space:nowrap; }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top:2px;">Dino 2 Runner 🦖</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">00000</div>
        <div class="best-badge" id="best">HI 00000</div>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Speed</div><div class="val" id="speedStat">1.0x</div></div>
      <div class="stat-pill"><div class="lbl">Distance</div><div class="val" id="distStat">0m</div></div>
      <div class="stat-pill"><div class="lbl">Time</div><div class="val" id="timeStat">0s</div></div>
      <div class="stat-pill"><div class="lbl">Zone</div><div class="val" id="zoneStat">Desert</div></div>
    </div>

    <div id="game-container">
      <canvas id="c"></canvas>
      <div class="milestone" id="milestone"></div>
      <div class="overlay" id="pauseOverlay">
        <div class="panel">
          <h3>PAUSED</h3>
          <p>Take a breath, champion.</p>
          <button class="restart" id="resumeBtn">Resume</button>
        </div>
      </div>
      <div class="overlay" id="overOverlay">
        <div class="panel">
          <h3>GAME OVER</h3>
          <div class="big" id="finalScore">0</div>
          <p id="finalStats">0m &middot; 0s</p>
          <p id="newBest" style="color:#facc15; font-weight:800; display:none;">NEW BEST SCORE!</p>
          <button class="restart" id="restartBtn">Play Again</button>
        </div>
      </div>
    </div>

    <div class="btn-row">
      <button class="ctl-btn" id="pauseBtn">Pause</button>
      <button class="ctl-btn" id="dayBtn">Auto Day/Night</button>
      <button class="ctl-btn duck wide" id="duckBtn">Hold to Duck</button>
    </div>

    <div class="tap-hint">Tap / Space — Jump (hold for higher jump)<br>Hold Duck / Swipe Down — Slide under low flyers<br>Low flyers: duck &middot; Mid flyers: stay down, do not jump into them</div>

    <div class="credit-bar">
      Engineered by <span>SAVENDRA DAMPRiya</span> ⚡
    </div>
  </div>
</div>

<script>
(function() {
  var cvs = document.getElementById('c');
  var ctx = cvs.getContext('2d');
  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var speedStatEl = document.getElementById('speedStat');
  var distStatEl = document.getElementById('distStat');
  var timeStatEl = document.getElementById('timeStat');
  var zoneStatEl = document.getElementById('zoneStat');
  var milestoneEl = document.getElementById('milestone');
  var pauseOverlay = document.getElementById('pauseOverlay');
  var overOverlay = document.getElementById('overOverlay');
  var pauseBtn = document.getElementById('pauseBtn');
  var dayBtn = document.getElementById('dayBtn');
  var duckBtn = document.getElementById('duckBtn');
  var finalScoreEl = document.getElementById('finalScore');
  var finalStatsEl = document.getElementById('finalStats');
  var newBestEl = document.getElementById('newBest');

  var W = 360;
  var H = 300;
  cvs.width = W;
  cvs.height = H;
  ctx.imageSmoothingEnabled = false;

  var GROUND_Y = H - 40;
  var GRAVITY = 0.55;
  var GRAVITY_HELD = 0.32;
  var JUMP_V = -13.2;
  var BASE_SPEED = 5;
  var MAX_SPEED = 11.5;
  var ACCEL_PER_SEC = 0.055;

  var gameOver = false;
  var started = false;
  var paused = false;
  var score = 0;
  var best = 0;
  var timeAlive = 0;
  var distance = 0;
  var elapsed = 0;
  var speed = BASE_SPEED;
  var frame = 0;
  var shake = 0;
  var flashAlpha = 0;
  var jumpHeld = false;
  var duckHeld = false;
  var duckUntil = 0;
  var nextMilestone = 100;
  var milestoneTimer = 0;
  var lastTs = 0;

  try { best = parseInt(localStorage.getItem('dino2_best') || '0', 10) || 0; } catch(e){}
  bestEl.textContent = 'HI ' + String(best).padStart(5, '0');

  var dino = { x: 50, y: GROUND_Y - 44, w: 44, h: 44, vy: 0, onGround: true, blink: 0, dead: false };

  var obstacles = [];
  var trees = [];
  var particles = [];
  var groundDots = [];
  var clouds = [];
  var stars = [];
  var scenery = [];
  var nextSpawnAt = 60;
  var nextSceneryAt = 20;
  var hillOff1 = 0, hillOff2 = 0, cloudOff = 0;

  for (var i = 0; i < 40; i++) {
    groundDots.push({ x: Math.random() * W, y: GROUND_Y + 4 + Math.random() * 22, size: 1 + Math.random() * 2 });
  }
  for (var i2 = 0; i2 < 4; i2++) {
    clouds.push({ x: Math.random() * W, y: 24 + Math.random() * 70, w: 42 + Math.random() * 34, spd: 0.15 + Math.random() * 0.25 });
  }
  for (var i3 = 0; i3 < 46; i3++) {
    stars.push({ x: Math.random() * W, y: Math.random() * 150, r: 0.6 + Math.random() * 1.4, tw: Math.random() * 6.28, sp: 0.5 + Math.random() * 2 });
  }
  seedTrees();

  // Day / night state: 0 = full day, 1 = full night. Auto mode follows a
  // smooth ~60s cycle (time-based, always advancing); manual toggle forces day or night.
  var dayMode = 'auto';
  var cycleT = 0;
  var nightF = 0;
  var nightTarget = 0;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix3(c1, c2, t) {
    return 'rgb(' + Math.round(lerp(c1[0], c2[0], t)) + ',' + Math.round(lerp(c1[1], c2[1], t)) + ',' + Math.round(lerp(c1[2], c2[2], t)) + ')';
  }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  var SKY_DAY = [247, 247, 247], SKY_NIGHT = [12, 16, 38];
  var INK_DAY = [83, 83, 83], INK_NIGHT = [198, 204, 232];
  var CACTUS_DAY = [46, 125, 50], CACTUS_NIGHT = [96, 168, 116];
  var HILL1_DAY = [226, 226, 226], HILL1_NIGHT = [32, 40, 70];
  var HILL2_DAY = [208, 208, 208], HILL2_NIGHT = [24, 31, 56];
  var CLOUD_DAY = [198, 198, 198], CLOUD_NIGHT = [62, 72, 112];
  var GROUND_DAY = [153, 153, 153], GROUND_NIGHT = [110, 118, 158];

  function zoneName(d) {
    if (d < 300) return 'Desert';
    if (d < 800) return 'Plains';
    if (d < 1500) return 'Forest';
    return 'Rocky Peaks';
  }

  function reset() {
    gameOver = false;
    started = true;
    paused = false;
    score = 0; distance = 0; elapsed = 0; timeAlive = 0;
    speed = BASE_SPEED;
    obstacles = []; particles = []; scenery = [];
    cycleT = 0; nightF = 0;
    seedTrees();
    nextSpawnAt = 60; nextSceneryAt = 20; nextMilestone = 100;
    frame = 0; shake = 0; flashAlpha = 0; milestoneTimer = 0;
    jumpHeld = false; duckHeld = false; duckUntil = 0;
    dino.y = GROUND_Y - 44; dino.vy = 0; dino.onGround = true; dino.dead = false;
    scoreEl.textContent = '00000';
    distStatEl.textContent = '0m';
    timeStatEl.textContent = '0s';
    speedStatEl.textContent = '1.0x';
    zoneStatEl.textContent = 'Desert';
    pauseOverlay.classList.remove('show');
    overOverlay.classList.remove('show');
    pauseBtn.textContent = 'Pause';
    milestoneEl.style.opacity = '0';
  }

  function doJump() {
    if (gameOver) { reset(); return; }
    if (paused) { return; }
    if (!started) { started = true; }
    if (dino.onGround && !isDucking()) {
      dino.vy = JUMP_V;
      dino.onGround = false;
      for (var i = 0; i < 6; i++) {
        particles.push({ x: dino.x + 20, y: GROUND_Y - 2, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 2, life: 1, size: 2 + Math.random() * 2, color: '#999' });
      }
    }
  }

  function cutJump() {
    if (!dino.onGround && dino.vy < -4) { dino.vy = -4; }
  }

  function isDucking() {
    return (duckHeld || performance.now() < duckUntil) && dino.onGround;
  }

  function spawnObstacle() {
    var r = Math.random();
    var band = distance < 300 ? 0 : (distance < 800 ? 1 : 2);
    var o = { x: W + 10, scored: false, flap: 0 };
    if (distance > 150 && r < 0.24) {
      // Pterodactyl — height decides the counter-play.
      var hr = Math.random();
      var lane;
      if (hr < 0.55) { lane = 'low'; o.h = 18; o.w = 34; o.y = GROUND_Y - 34; }
      else if (hr < 0.85) { lane = 'mid'; o.h = 18; o.w = 34; o.y = GROUND_Y - 74; }
      else { lane = 'high'; o.h = 18; o.w = 34; o.y = GROUND_Y - 112; }
      o.type = 'ptero_' + lane;
    } else if (r < 0.45) {
      o.type = 'cactus_small'; o.w = 18; o.h = 34; o.y = GROUND_Y - 34;
    } else if (r < 0.62) {
      o.type = 'cactus_large'; o.w = 26; o.h = 48; o.y = GROUND_Y - 48;
    } else if (r < 0.82) {
      // Cluster of 2-4 cacti, wider as distance grows.
      var n = band === 0 ? 2 : (Math.random() < 0.5 ? 2 : (Math.random() < 0.5 ? 3 : 4));
      o.type = 'cactus_cluster'; o.count = n; o.w = 14 + n * 15; o.h = 42; o.y = GROUND_Y - 42;
    } else if (r < 0.92) {
      // Wide double: two tall cacti with a gap — jump late, land between.
      o.type = 'cactus_double'; o.w = 46; o.h = 48; o.y = GROUND_Y - 48;
    } else {
      o.type = 'cactus_small'; o.w = 18; o.h = 34; o.y = GROUND_Y - 34;
    }
    obstacles.push(o);
    // Gap scales with speed so spacing stays fair as speed rises.
    var gap = 26 + Math.random() * 22 + speed * 1.6;
    nextSpawnAt = distance + gap;
  }

  function spawnScenery() {
    var band = distance < 300 ? 0 : (distance < 800 ? 1 : 2);
    var r = Math.random();
    var s = { x: W + 20 };
    if (band === 0) {
      if (r < 0.45) { s.type = 'rock'; s.w = 16 + Math.random() * 14; s.h = 10 + Math.random() * 8; }
      else if (r < 0.8) { s.type = 'bush'; s.w = 26 + Math.random() * 14; s.h = 12 + Math.random() * 8; }
      else { s.type = 'flower'; s.w = 8; s.h = 14; }
    } else if (band === 1) {
      if (r < 0.5) { s.type = 'tree'; s.w = 22; s.h = 46 + Math.random() * 20; }
      else if (r < 0.8) { s.type = 'bush'; s.w = 26 + Math.random() * 16; s.h = 12 + Math.random() * 8; }
      else { s.type = 'flower'; s.w = 8; s.h = 14; }
    } else {
      if (r < 0.4) { s.type = 'pine'; s.w = 26; s.h = 56 + Math.random() * 22; }
      else if (r < 0.7) { s.type = 'rock'; s.w = 20 + Math.random() * 16; s.h = 14 + Math.random() * 10; }
      else { s.type = 'bush'; s.w = 26 + Math.random() * 14; s.h = 12 + Math.random() * 8; }
    }
    s.y = GROUND_Y - s.h;
    scenery.push(s);
    nextSceneryAt = distance + 14 + Math.random() * 30;
  }

  function px(x, y, w, h) { ctx.fillRect(x, y, w, h); }

  function poly(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Real Chrome T-Rex: grey vector body, long tapering tail, small arms,
  // big head (mouth opens with teeth while jumping), blinking eye,
  // two-frame running legs, and a flattened ducking pose. Hitbox unchanged.
  function drawDino(ink) {
    var x = Math.floor(dino.x);
    var y = Math.floor(dino.y);
    var duck = isDucking() && dino.onGround;
    var legFrame = Math.floor(frame / 6) % 2;
    var blink = dino.blink > 0;
    var jumping = !dino.onGround;
    ctx.fillStyle = ink;
    ctx.save();
    ctx.translate(x, y);
    if (duck) {
      // --- Ducking pose: long flat body, head low and forward, tail up ---
      poly([[8, 26], [0, 12], [4, 16], [12, 24]]);
      ctx.beginPath();
      ctx.moveTo(6, 24);
      ctx.quadraticCurveTo(20, 20, 34, 22);
      ctx.quadraticCurveTo(44, 23, 44, 28);
      ctx.quadraticCurveTo(44, 34, 36, 36);
      ctx.quadraticCurveTo(20, 38, 8, 36);
      ctx.quadraticCurveTo(2, 32, 6, 24);
      ctx.fill();
      // Head — forward, low
      poly([[36, 16], [50, 16], [53, 19], [53, 25], [50, 28], [40, 28], [36, 25]]);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(44, 23, 8, 1);
      ctx.fillStyle = ink;
      if (blink) { ctx.fillStyle = '#f7f7f7'; ctx.fillRect(46, 21, 4, 1); ctx.fillStyle = ink; }
      else {
        ctx.fillStyle = '#f7f7f7'; ctx.fillRect(45, 20, 5, 5);
        ctx.fillStyle = ink; ctx.fillRect(47, 21, 2, 3);
      }
      // Tiny arm tucked under the body
      poly([[30, 30], [36, 30], [36, 33], [31, 34]]);
      // Low running legs
      if (legFrame === 0) {
        ctx.fillRect(12, 36, 5, 6); ctx.fillRect(10, 41, 9, 2);
        ctx.fillRect(28, 36, 5, 5); ctx.fillRect(27, 40, 8, 2);
      } else {
        ctx.fillRect(12, 36, 5, 5); ctx.fillRect(11, 40, 8, 2);
        ctx.fillRect(28, 36, 5, 6); ctx.fillRect(28, 41, 9, 2);
      }
    } else {
      // --- Standing / running / jumping pose: classic Chrome T-Rex ---
      // Tail — long, tapering, pointing up-left
      poly([[14, 20], [1, 8], [4, 14], [8, 22], [15, 27]]);
      // Body — rounded horizontal blob
      ctx.beginPath();
      ctx.moveTo(11, 18);
      ctx.quadraticCurveTo(15, 12, 25, 13);
      ctx.quadraticCurveTo(34, 13, 38, 18);
      ctx.quadraticCurveTo(41, 25, 35, 30);
      ctx.quadraticCurveTo(25, 34, 15, 32);
      ctx.quadraticCurveTo(8, 28, 11, 18);
      ctx.fill();
      // Neck
      poly([[26, 12], [36, 12], [37, 20], [27, 20]]);
      // Head — big block with snout
      ctx.beginPath();
      ctx.moveTo(25, 3);
      ctx.quadraticCurveTo(34, 1, 41, 3);
      ctx.lineTo(44, 5);
      ctx.lineTo(44, 11);
      ctx.lineTo(38, 13);
      ctx.lineTo(27, 13);
      ctx.quadraticCurveTo(24, 8, 25, 3);
      ctx.fill();
      if (jumping) {
        // Open mouth: lower jaw dropped, teeth showing
        poly([[28, 13], [44, 12], [44, 15], [38, 19], [30, 17]]);
        ctx.fillStyle = '#f7f7f7';
        ctx.fillRect(33, 13, 2, 2); ctx.fillRect(37, 13, 2, 2); ctx.fillRect(41, 12, 2, 2);
        ctx.fillStyle = ink;
      } else {
        // Closed mouth slit
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(34, 11, 9, 1);
        ctx.fillStyle = ink;
      }
      // Eye (blinks)
      if (blink) { ctx.fillStyle = '#f7f7f7'; ctx.fillRect(35, 7, 4, 1); ctx.fillStyle = ink; }
      else {
        ctx.fillStyle = '#f7f7f7'; ctx.fillRect(34, 6, 5, 5);
        ctx.fillStyle = ink; ctx.fillRect(36, 7, 2, 3);
      }
      // Small arm
      poly([[27, 22], [33, 22], [33, 25], [29, 26], [27, 25]]);
      // Legs — two-frame run cycle; tucked when jumping
      if (dino.onGround) {
        if (legFrame === 0) {
          ctx.fillRect(13, 31, 5, 9); ctx.fillRect(11, 39, 10, 2);
          ctx.fillRect(25, 31, 5, 8); ctx.fillRect(24, 38, 8, 2);
        } else {
          ctx.fillRect(13, 31, 5, 8); ctx.fillRect(12, 38, 8, 2);
          ctx.fillRect(25, 31, 5, 9); ctx.fillRect(25, 39, 10, 2);
        }
      } else {
        ctx.fillRect(13, 31, 5, 8); ctx.fillRect(12, 38, 8, 2);
        ctx.fillRect(25, 31, 5, 8); ctx.fillRect(25, 38, 8, 2);
      }
    }
    ctx.restore();
    var shW = dino.onGround ? 20 : Math.max(8, 20 - (GROUND_Y - 44 - dino.y) * 0.06);
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.ellipse(x + 22, GROUND_Y + 1, shW, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCactus(x, y, w, h, col) {
    ctx.fillStyle = col;
    var cx = x;
    px(cx + w / 2 - 3, y, 6, h);
    px(cx, y + h * 0.35, 6, 3);
    px(cx, y + h * 0.35, 3, h * 0.3);
    px(cx + w - 6, y + h * 0.25, 6, 3);
    px(cx + w - 3, y + h * 0.25, 3, h * 0.35);
    px(cx + w / 2 - 2, y - 2, 4, 2);
  }

  function drawObstacle(o, cactusCol, ink) {
    if (o.type === 'cactus_small') { drawCactus(o.x, o.y, o.w, o.h, cactusCol); }
    else if (o.type === 'cactus_large') { drawCactus(o.x, o.y, o.w, o.h, cactusCol); }
    else if (o.type === 'cactus_double') {
      drawCactus(o.x, o.y, 18, o.h, cactusCol);
      drawCactus(o.x + o.w - 18, o.y, 18, o.h, cactusCol);
    }
    else if (o.type === 'cactus_cluster') {
      for (var i = 0; i < o.count; i++) {
        var cw = 15;
        var ch = (i % 2 === 0) ? o.h : o.h - 10;
        drawCactus(o.x + i * 15, o.y + (o.h - ch), cw, ch, cactusCol);
      }
    }
    else if (o.type.indexOf('ptero') === 0) {
      var flap = Math.sin(frame * 0.55 + o.flap) * 7;
      ctx.fillStyle = ink;
      var bx = o.x, by = o.y;
      px(bx + 8, by + 6, 20, 7);
      px(bx + 26, by + 4, 10, 5);
      px(bx + 34, by + 5, 5, 2);
      px(bx + 2, by + 7, 8, 3);
      ctx.fillStyle = '#f7f7f7';
      px(bx + 30, by + 5, 3, 3);
      ctx.fillStyle = ink;
      px(bx + 31, by + 6, 1, 2);
      // Flapping wings
      ctx.beginPath();
      ctx.moveTo(bx + 14, by + 7);
      ctx.lineTo(bx + 20, by - 6 - flap);
      ctx.lineTo(bx + 26, by + 7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx + 14, by + 10);
      ctx.lineTo(bx + 20, by + 16 + flap);
      ctx.lineTo(bx + 26, by + 10);
      ctx.closePath();
      ctx.fill();
    }
  }


  // Continuous tree line along the track: small pine, round tree, bush and
  // dead tree, in a row all along the run (not zone-limited). Scenery only —
  // no collision. Colours mix with the day/night palette via t.
  function makeTree(x) {
    var r = Math.random();
    var tr = { x: x };
    if (r < 0.30) { tr.type = 'pine'; tr.w = 20 + Math.random() * 8; tr.h = 36 + Math.random() * 18; }
    else if (r < 0.65) { tr.type = 'round'; tr.w = 26 + Math.random() * 10; tr.h = 30 + Math.random() * 14; }
    else if (r < 0.85) { tr.type = 'bush'; tr.w = 24 + Math.random() * 10; tr.h = 12 + Math.random() * 8; }
    else { tr.type = 'dead'; tr.w = 16 + Math.random() * 8; tr.h = 26 + Math.random() * 14; }
    return tr;
  }
  function seedTrees() {
    trees = [];
    var x = -10;
    while (x < W + 60) {
      var tr = makeTree(x);
      trees.push(tr);
      x += tr.w + 34 + Math.random() * 52; // gap 34–86px: regular, never a long empty stretch
    }
  }
  function drawTreeItem(tr, t) {
    var x = Math.floor(tr.x);
    var trunk = mix3([120, 90, 60], [72, 62, 52], t);
    var leaf = mix3([46, 125, 50], [46, 100, 72], t);
    var leaf2 = mix3([76, 150, 76], [60, 112, 86], t);
    if (tr.type === 'pine') {
      ctx.fillStyle = trunk;
      px(x + tr.w / 2 - 2, GROUND_Y - 12, 4, 12);
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.moveTo(x + tr.w / 2, GROUND_Y - tr.h);
      ctx.lineTo(x + tr.w, GROUND_Y - 10);
      ctx.lineTo(x, GROUND_Y - 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = leaf2;
      ctx.beginPath();
      ctx.moveTo(x + tr.w / 2, GROUND_Y - tr.h + 12);
      ctx.lineTo(x + tr.w - 3, GROUND_Y - 10);
      ctx.lineTo(x + 3, GROUND_Y - 10);
      ctx.closePath(); ctx.fill();
    } else if (tr.type === 'round') {
      ctx.fillStyle = trunk;
      px(x + tr.w / 2 - 3, GROUND_Y - 16, 6, 16);
      ctx.fillStyle = leaf;
      ctx.beginPath(); ctx.arc(x + tr.w / 2, GROUND_Y - tr.h + 12, 12, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + 6, GROUND_Y - tr.h + 18, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + tr.w - 6, GROUND_Y - tr.h + 18, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = leaf2;
      ctx.beginPath(); ctx.arc(x + tr.w / 2 - 4, GROUND_Y - tr.h + 8, 5, 0, Math.PI * 2); ctx.fill();
    } else if (tr.type === 'bush') {
      ctx.fillStyle = leaf2;
      ctx.beginPath(); ctx.ellipse(x + tr.w / 2, GROUND_Y - 3, tr.w / 2, tr.h / 2, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(x + tr.w * 0.3, GROUND_Y - 6, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + tr.w * 0.7, GROUND_Y - 6, 5, 0, Math.PI * 2); ctx.fill();
    } else { // dead tree — bare trunk + branches
      ctx.fillStyle = trunk;
      px(x + tr.w / 2 - 2, GROUND_Y - tr.h + 8, 4, tr.h - 8);
      ctx.strokeStyle = trunk;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + tr.w / 2, GROUND_Y - tr.h + 14);
      ctx.lineTo(x + 1, GROUND_Y - tr.h + 2);
      ctx.moveTo(x + tr.w / 2, GROUND_Y - tr.h + 18);
      ctx.lineTo(x + tr.w - 1, GROUND_Y - tr.h + 4);
      ctx.moveTo(x + tr.w / 2, GROUND_Y - tr.h + 10);
      ctx.lineTo(x + tr.w / 2 + 2, GROUND_Y - tr.h);
      ctx.stroke();
    }
  }

  function drawSceneryItem(s, t) {
    var x = Math.floor(s.x), y = Math.floor(s.y);
    if (s.type === 'tree' || s.type === 'pine') {
      ctx.fillStyle = mix3([120, 90, 60], [70, 60, 50], t);
      px(x + s.w / 2 - 3, y + s.h - 16, 6, 16);
      ctx.fillStyle = mix3([46, 125, 50], [40, 90, 66], t);
      if (s.type === 'tree') {
        ctx.beginPath(); ctx.arc(x + s.w / 2, y + 16, 14, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + 4, y + 24, 9, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x + s.w - 4, y + 24, 9, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x + s.w / 2, y); ctx.lineTo(x + s.w, y + s.h - 14); ctx.lineTo(x, y + s.h - 14);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + s.w / 2, y + 14); ctx.lineTo(x + s.w - 3, y + s.h - 14); ctx.lineTo(x + 3, y + s.h - 14);
        ctx.closePath(); ctx.fill();
      }
    } else if (s.type === 'bush') {
      ctx.fillStyle = mix3([76, 150, 76], [52, 96, 74], t);
      ctx.beginPath(); ctx.ellipse(x + s.w / 2, y + s.h - 4, s.w / 2, s.h / 2, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(x + s.w * 0.3, y + s.h - 8, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + s.w * 0.7, y + s.h - 8, 6, 0, Math.PI * 2); ctx.fill();
    } else if (s.type === 'rock') {
      ctx.fillStyle = mix3([150, 150, 150], [90, 96, 128], t);
      ctx.beginPath();
      ctx.moveTo(x, y + s.h); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x + s.w * 0.6, y); ctx.lineTo(x + s.w, y + s.h);
      ctx.closePath(); ctx.fill();
    } else if (s.type === 'flower') {
      ctx.fillStyle = mix3([76, 150, 76], [52, 96, 74], t);
      px(x + 3, y, 2, s.h);
      ctx.fillStyle = mix3([250, 204, 21], [200, 170, 90], t);
      ctx.beginPath(); ctx.arc(x + 4, y, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawHills(off, baseY, amp, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    for (var x = 0; x <= W; x += 8) {
      var xx = x + off;
      var yy = baseY - Math.abs(Math.sin(xx * 0.011)) * amp - Math.abs(Math.sin(xx * 0.004 + 1.3)) * amp * 0.5;
      ctx.lineTo(x, yy);
    }
    ctx.lineTo(W, GROUND_Y);
    ctx.closePath();
    ctx.fill();
  }

  function drawWorld(dt) {
    var t = nightF;
    ctx.fillStyle = mix3(SKY_DAY, SKY_NIGHT, t);
    ctx.fillRect(0, 0, W, H);

    // Dusk tint — warm orange wash while day fades into night (and back at dawn).
    var dusk = clamp(1 - Math.abs(t - 0.45) / 0.3, 0, 1);
    if (dusk > 0.02) {
      ctx.fillStyle = 'rgba(255, 140, 60, ' + (dusk * 0.16).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, GROUND_Y);
    }

    // Stars + moon (fade in with night)
    if (t > 0.03) {
      for (var si = 0; si < stars.length; si++) {
        var st = stars[si];
        var a = t * (0.45 + 0.55 * Math.abs(Math.sin(frame * 0.02 * st.sp + st.tw)));
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = t;
      ctx.fillStyle = '#f4f1de';
      ctx.beginPath(); ctx.arc(308, 44, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath(); ctx.arc(302, 40, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(313, 49, 3, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Clouds — slowest parallax layer
    ctx.fillStyle = mix3(CLOUD_DAY, CLOUD_NIGHT, t);
    for (var ci = 0; ci < clouds.length; ci++) {
      var cl = clouds[ci];
      if (started && !gameOver && !paused) cl.x -= cl.spd * (0.3 + speed * 0.06);
      if (cl.x + cl.w < -10) { cl.x = W + 20; cl.y = 20 + Math.random() * 70; }
      ctx.beginPath(); ctx.ellipse(cl.x, cl.y, cl.w * 0.5, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cl.x + 12, cl.y - 3, cl.w * 0.3, 5, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Sun / moon cycle indicator — top-left badge: sun crossfades to moon as
    // night falls, and the ring around it shows cycle progress.
    var cyclePhase = (cycleT / 60) % 1;
    var indX = 26, indY = 26;
    ctx.save();
    ctx.strokeStyle = t > 0.5 ? 'rgba(198,204,232,0.55)' : 'rgba(83,83,83,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(indX, indY, 13, -Math.PI / 2, -Math.PI / 2 + cyclePhase * Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.9 * (1 - t);
    ctx.fillStyle = '#facc15';
    ctx.beginPath(); ctx.arc(indX, indY, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.5;
    for (var ri = 0; ri < 8; ri++) {
      var ra = ri * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(indX + Math.cos(ra) * 9, indY + Math.sin(ra) * 9);
      ctx.lineTo(indX + Math.cos(ra) * 12, indY + Math.sin(ra) * 12);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.9 * t;
    ctx.fillStyle = '#f4f1de';
    ctx.beginPath(); ctx.arc(indX, indY, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(indX - 2, indY - 2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(indX + 2, indY + 2, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Parallax hills — far layer 0.25x, near layer 0.45x
    if (started && !gameOver && !paused) {
      hillOff1 += speed * 0.25 * dt * 60;
      hillOff2 += speed * 0.45 * dt * 60;
    }
    drawHills(-(hillOff1 % 280), GROUND_Y - 58, 26, mix3(HILL1_DAY, HILL1_NIGHT, t));
    drawHills(-(hillOff2 % 280), GROUND_Y - 30, 18, mix3(HILL2_DAY, HILL2_NIGHT, t));

    // Mid-ground scenery — 0.6x parallax, changes per distance band
    if (started && !gameOver && !paused) {
      for (var sgi = 0; sgi < scenery.length; sgi++) scenery[sgi].x -= speed * 0.6 * dt * 60;
      if (distance >= nextSceneryAt) spawnScenery();
    }
    for (var sgi2 = scenery.length - 1; sgi2 >= 0; sgi2--) {
      var sc = scenery[sgi2];
      drawSceneryItem(sc, t);
      if (sc.x < -60) scenery.splice(sgi2, 1);
    }

    // Continuous tree line along the track — trees/bushes all along the
    // run at ~0.9x ground speed; new trees spawn as needed so the row never ends.
    if (started && !gameOver && !paused) {
      for (var ti = 0; ti < trees.length; ti++) trees[ti].x -= speed * 0.9 * dt * 60;
      var maxTreeX = -999;
      for (var ti2 = 0; ti2 < trees.length; ti2++) if (trees[ti2].x > maxTreeX) maxTreeX = trees[ti2].x;
      while (maxTreeX < W + 40) {
        var nt = makeTree(maxTreeX + 34 + Math.random() * 52);
        trees.push(nt);
        maxTreeX = nt.x + nt.w;
      }
    }
    for (var ti3 = trees.length - 1; ti3 >= 0; ti3--) {
      var trr = trees[ti3];
      drawTreeItem(trr, t);
      if (trr.x + trr.w < -70) trees.splice(ti3, 1);
    }

    // Ground line + texture dots — full speed
    ctx.fillStyle = mix3(INK_DAY, INK_NIGHT, t);
    ctx.fillRect(0, GROUND_Y, W, 2);
    if (started && !gameOver && !paused) {
      for (var gi = 0; gi < groundDots.length; gi++) {
        var g = groundDots[gi];
        g.x -= speed * dt * 60;
        if (g.x < -5) { g.x = W + 5; g.y = GROUND_Y + 4 + Math.random() * 22; }
      }
    }
    ctx.fillStyle = mix3(GROUND_DAY, GROUND_NIGHT, t);
    for (var gi2 = 0; gi2 < groundDots.length; gi2++) {
      var g2 = groundDots[gi2];
      ctx.fillRect(Math.floor(g2.x), Math.floor(g2.y), Math.floor(g2.size * 3), Math.floor(g2.size));
    }
  }

  function explode(x, y, color) {
    for (var i = 0; i < 25; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 2 + Math.random() * 5;
      particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, color: color, life: 1, size: 2 + Math.random() * 3 });
    }
    shake = 10;
    flashAlpha = 0.4;
  }

  function endGame() {
    gameOver = true;
    dino.dead = true;
    explode(dino.x + 20, dino.y + 20, '#535353');
    var isNewBest = score > best;
    if (isNewBest) {
      best = score;
      try { localStorage.setItem('dino2_best', String(best)); } catch(e){}
      bestEl.textContent = 'HI ' + String(best).padStart(5, '0');
    }
    finalScoreEl.textContent = String(score).padStart(5, '0');
    finalStatsEl.textContent = Math.floor(distance) + 'm  ·  ' + timeAlive + 's  ·  ' + zoneName(distance);
    newBestEl.style.display = isNewBest ? 'block' : 'none';
    setTimeout(function() { overOverlay.classList.add('show'); }, 450);
  }

  function update(dt) {
    frame++;
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= 0.88;
      if (shake < 0.5) shake = 0;
    }

    // Day / night cycle — smooth sine over ~60s, eased toward target.
    // Time-based only: never tied to score/distance, so it cannot stall.
    cycleT += dt;
    if (dayMode === 'auto') {
      nightTarget = 0.5 + 0.5 * Math.sin((cycleT / 60) * Math.PI * 2 - Math.PI / 2);
    } else if (dayMode === 'day') { nightTarget = 0; }
    else { nightTarget = 1; }
    nightF += (nightTarget - nightF) * Math.min(1, dt * 1.2);
    nightF = clamp(nightF, 0, 1);

    drawWorld(dt);

    if (started && !gameOver && !paused) {
      elapsed += dt;
      // (a) SMOOTH speed curve: gentle linear accel, hard cap, no jumps.
      speed = Math.min(BASE_SPEED + elapsed * ACCEL_PER_SEC, MAX_SPEED);
      speedStatEl.textContent = (speed / BASE_SPEED).toFixed(1) + 'x';
      distance += speed * dt * 0.6;
      score = Math.floor(distance * 10);
      scoreEl.textContent = String(score).padStart(5, '0');
      distStatEl.textContent = Math.floor(distance) + 'm';
      timeAlive = Math.floor(elapsed);
      timeStatEl.textContent = timeAlive + 's';
      zoneStatEl.textContent = zoneName(distance);

      if (score > best) {
        best = score;
        try { localStorage.setItem('dino2_best', String(best)); } catch(e){}
        bestEl.textContent = 'HI ' + String(best).padStart(5, '0');
      }

      // Milestone every 100m: flash + banner.
      if (distance >= nextMilestone) {
        flashAlpha = 0.5;
        milestoneEl.textContent = nextMilestone + 'm';
        milestoneEl.style.opacity = '1';
        milestoneTimer = 1.1;
        nextMilestone += 100;
      }

      dino.blink--;
      if (dino.blink < -180 && Math.random() < 0.02) dino.blink = 8;

      // Variable jump physics: hold = lighter gravity, release = cut jump,
      // duck in air = fast fall.
      if (!dino.onGround) {
        var g = jumpHeld && dino.vy < 0 ? GRAVITY_HELD : GRAVITY;
        if (duckHeld) g += 0.7;
        dino.vy += g;
        dino.y += dino.vy * dt * 60;
        if (dino.y >= GROUND_Y - 44) {
          dino.y = GROUND_Y - 44;
          dino.vy = 0;
          dino.onGround = true;
          for (var lp = 0; lp < 5; lp++) {
            particles.push({ x: dino.x + 20 + (Math.random() - 0.5) * 20, y: GROUND_Y - 2, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 2, life: 1, size: 1 + Math.random() * 2, color: '#999' });
          }
        }
      }

      if (distance >= nextSpawnAt) spawnObstacle();
    }

    if (milestoneTimer > 0) {
      milestoneTimer -= dt;
      if (milestoneTimer <= 0) milestoneEl.style.opacity = '0';
    }

    // Obstacles
    var ink = mix3(INK_DAY, INK_NIGHT, nightF);
    var cactusCol = mix3(CACTUS_DAY, CACTUS_NIGHT, nightF);
    for (var oi = obstacles.length - 1; oi >= 0; oi--) {
      var o = obstacles[oi];
      if (started && !gameOver && !paused) o.x -= speed * dt * 60;
      drawObstacle(o, cactusCol, ink);

      var duck = isDucking();
      var db = duck
        ? { x: dino.x + 4, y: dino.y + 20, w: 46, h: 22 }
        : { x: dino.x + 8, y: dino.y + 4, w: 30, h: 40 };
      var ob = { x: o.x + 3, y: o.y + 3, w: o.w - 6, h: o.h - 6 };
      if (started && !gameOver &&
          db.x < ob.x + ob.w && db.x + db.w > ob.x &&
          db.y < ob.y + ob.h && db.y + db.h > ob.y) {
        endGame();
        explode(o.x + o.w / 2, o.y + o.h / 2, '#535353');
      }
      if (o.x < -80) obstacles.splice(oi, 1);
    }

    if (started && !gameOver) drawDino(ink);

    for (var pi = particles.length - 1; pi >= 0; pi--) {
      var pt = particles[pi];
      pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.2; pt.life -= 0.035;
      if (pt.life <= 0) { particles.splice(pi, 1); continue; }
      ctx.globalAlpha = Math.max(pt.life, 0);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (flashAlpha > 0.01) {
      ctx.fillStyle = nightF > 0.5 ? 'rgba(255,255,255,' + flashAlpha + ')' : 'rgba(0,0,0,' + (flashAlpha * 0.6) + ')';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      flashAlpha *= 0.85;
    }

    if (!started) {
      ctx.fillStyle = nightF > 0.5 ? 'rgba(12,16,38,0.6)' : 'rgba(247,247,247,0.62)';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = '900 24px monospace';
      ctx.fillText('DINO 2 RUNNER', W / 2, H / 2 - 24);
      ctx.font = '900 13px sans-serif';
      ctx.fillText('TAP TO START', W / 2, H / 2 + 6);
      ctx.fillStyle = mix3([115, 115, 115], [150, 158, 190], nightF);
      ctx.font = '600 10px sans-serif';
      ctx.fillText('Jump cacti · Duck low flyers · Day turns to night', W / 2, H / 2 + 28);
    }

    ctx.restore();
  }

  function loop(ts) {
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0.016;
    lastTs = ts;
    update(dt);
    requestAnimationFrame(loop);
  }

  function togglePause() {
    if (!started || gameOver) return;
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    if (paused) pauseOverlay.classList.add('show');
    else pauseOverlay.classList.remove('show');
  }

  function cycleDayMode() {
    if (dayMode === 'auto') { dayMode = 'night'; dayBtn.textContent = 'Night Mode'; }
    else if (dayMode === 'night') { dayMode = 'day'; dayBtn.textContent = 'Day Mode'; }
    else { dayMode = 'auto'; dayBtn.textContent = 'Auto Day/Night'; }
  }

  // Controls — canvas tap jumps; buttons stop propagation so they never jump.
  var touchStartY = 0;
  var touchStartX = 0;
  cvs.addEventListener('pointerdown', function(e) {
    e.preventDefault();
    jumpHeld = true;
    doJump();
  });
  cvs.addEventListener('pointerup', function(e) { e.preventDefault(); jumpHeld = false; cutJump(); });
  cvs.addEventListener('pointercancel', function() { jumpHeld = false; cutJump(); });
  cvs.addEventListener('pointerleave', function() { jumpHeld = false; cutJump(); });
  cvs.addEventListener('touchstart', function(e) {
    touchStartY = e.touches[0].clientY;
    touchStartX = e.touches[0].clientX;
  }, { passive: true });
  cvs.addEventListener('touchend', function(e) {
    var dy = e.changedTouches[0].clientY - touchStartY;
    var dx = Math.abs(e.changedTouches[0].clientX - touchStartX);
    if (dy > 28 && dx < 40) { duckUntil = performance.now() + 500; }
  }, { passive: true });

  window.addEventListener('keydown', function(e) {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) { jumpHeld = true; doJump(); }
    } else if (e.code === 'ArrowDown') {
      e.preventDefault();
      if (!e.repeat) duckHeld = true;
    } else if (e.code === 'KeyP') { togglePause(); }
  });
  window.addEventListener('keyup', function(e) {
    if (e.code === 'Space' || e.code === 'ArrowUp') { jumpHeld = false; cutJump(); }
    else if (e.code === 'ArrowDown') { duckHeld = false; }
  });

  pauseBtn.addEventListener('click', function(e) { e.stopPropagation(); togglePause(); });
  document.getElementById('resumeBtn').addEventListener('click', function(e) { e.stopPropagation(); togglePause(); });
  document.getElementById('restartBtn').addEventListener('click', function(e) { e.stopPropagation(); reset(); });
  dayBtn.addEventListener('click', function(e) { e.stopPropagation(); cycleDayMode(); });
  duckBtn.addEventListener('pointerdown', function(e) { e.stopPropagation(); e.preventDefault(); duckHeld = true; });
  duckBtn.addEventListener('pointerup', function(e) { e.stopPropagation(); duckHeld = false; });
  duckBtn.addEventListener('pointercancel', function() { duckHeld = false; });
  duckBtn.addEventListener('pointerleave', function() { duckHeld = false; });
  document.addEventListener('visibilitychange', function() {
    if (document.hidden && started && !gameOver && !paused) togglePause();
  });

  requestAnimationFrame(loop);
})();
</script>
</body>
</html>`;

export default {
    name: 'dino2',
    aliases: ['dinoadvance', 'chromedino'],
    desc: 'Play advanced Chrome-style Dino Runner',
    category: 'games',
    ownerOnly: false,
    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🦖 DINO 2 — Zero MD');
    },
};
