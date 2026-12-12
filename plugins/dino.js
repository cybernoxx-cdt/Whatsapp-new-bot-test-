// .dino — Play Dino Runner game inside WhatsApp (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';

const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "Apple Color Emoji", "Segoe UI Emoji", sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.97), rgba(10,12,18,0.97)); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); border: 2px solid #535353; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #535353; font-weight: 800; text-transform: uppercase; display:flex; align-items:center; gap:6px; }
.title .dot{ width:6px; height:6px; border-radius:50%; background:#535353; box-shadow:0 0 8px #535353; animation: pulse 1.4s infinite; }
@keyframes pulse{ 0%,100%{opacity:1} 50%{opacity:.3} }
.score-badge { font-size: 20px; font-weight: 900; color: #535353; font-variant-numeric: tabular-nums; font-family: monospace; letter-spacing: 2px; }
.best-badge { font-size: 10px; color: #737373; font-variant-numeric: tabular-nums; font-family: monospace; }
.stat-row { display:flex; gap:8px; margin-bottom:8px; }
.stat-pill { flex:1; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:5px 8px; text-align:center; }
.stat-pill .lbl{ font-size:8px; letter-spacing:1px; color:#64748b; text-transform:uppercase; font-weight:700; }
.stat-pill .val{ font-size:13px; font-weight:900; color:#fff; font-variant-numeric: tabular-nums; }
#game-container { position: relative; width: 100%; height: 300px; border-radius: 14px; overflow: hidden; border: 2px solid #1e293b; box-shadow: inset 0 0 30px rgba(0,0,0,0.6); }
.pause-btn { position: absolute; top: 8px; right: 8px; z-index: 5; width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.3); background: rgba(0,0,0,0.45); color: #fff; font-size: 15px; line-height: 1; cursor: pointer; }
canvas { width: 100%; height: 100%; display: block; background: #f7f7f7; touch-action: none; }
.tap-hint { margin-top: 10px; text-align: center; font-size: 10px; color: #64748b; letter-spacing: 2px; font-weight: 800; text-transform: uppercase; padding: 8px; background: rgba(0,0,0,0.3); border-radius: 10px; }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #535353; text-shadow: 0 0 10px rgba(83,83,83,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top:2px;">Dino Runner 🦖</h2>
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
      <div class="stat-pill"><div class="lbl">Coins</div><div class="val" id="coinStat">0 🪙</div></div>
    </div>

    <div id="game-container">
      <canvas id="c"></canvas>
      <button id="pauseBtn" class="pause-btn" type="button">⏸</button>
    </div>

    <div class="tap-hint">👆 TAP SCREEN TO JUMP</div>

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
  var coinStatEl = document.getElementById('coinStat');
  var pauseBtn = document.getElementById('pauseBtn');

  var W = 360;
  var H = 300;
  cvs.width = W;
  cvs.height = H;

  // Disable image smoothing for pixelated Chrome-dino look
  ctx.imageSmoothingEnabled = false;
  ctx.mozImageSmoothingEnabled = false;
  ctx.webkitImageSmoothingEnabled = false;
  ctx.msImageSmoothingEnabled = false;

  var GROUND_Y = H - 40;
  var GRAVITY = 0.65;
  var JUMP_V = -12.5;

  var gameOver = false;
  var started = false;
  var score = 0;
  var best = 0;
  var timeAlive = 0;
  var distance = 0;
  var baseSpeed = 5;
  var speed = baseSpeed;
  var frame = 0;
  var shake = 0;
  var flashAlpha = 0;

  // Pause + coins + auto day/night cycle
  var paused = false;
  var coins = [];
  var coinCount = 0;
  var coinSpawnIn = 140;
  var cycleT = 0;      // seconds of day/night cycle (60s loop)
  var nightF = 0;      // 0 = day, 1 = night (smooth)
  var stars = [];
  for (var si = 0; si < 42; si++) stars.push({ x: Math.random() * W, y: 8 + Math.random() * 110, r: 0.6 + Math.random() * 1.3, ph: Math.random() * 6.28 });

  try { best = parseInt(localStorage.getItem('dino_best_v2') || '0', 10) || 0; } catch(e){}
  bestEl.textContent = 'HI ' + String(best).padStart(5, '0');

  // Dino object
  var dino = {
    x: 50,
    y: GROUND_Y - 44,
    w: 44,
    h: 44,
    vy: 0,
    onGround: true,
    legFrame: 0,
    blink: 0,
    dead: false
  };

  var obstacles = [];
  var particles = [];
  var groundDots = [];
  var clouds = [];

  // Ground dots
  for (var i = 0; i < 40; i++) {
    groundDots.push({
      x: Math.random() * W,
      y: GROUND_Y + 4 + Math.random() * 22,
      size: 1 + Math.random() * 2
    });
  }

  // Clouds
  for (var i = 0; i < 3; i++) {
    clouds.push({
      x: Math.random() * W,
      y: 30 + Math.random() * 60,
      w: 40 + Math.random() * 30,
      spd: 0.2 + Math.random() * 0.2
    });
  }

  var spawnCounter = 0;

  function reset() {
    gameOver = false;
    started = true;
    score = 0;
    distance = 0;
    timeAlive = 0;
    speed = baseSpeed;
    obstacles = [];
    particles = [];
    frame = 0;
    shake = 0;
    flashAlpha = 0;
    dino.y = GROUND_Y - 44;
    dino.vy = 0;
    dino.onGround = true;
    dino.dead = false;
    coins = [];
    coinCount = 0;
    coinSpawnIn = 140;
    cycleT = 0;
    nightF = 0;
    paused = false;
    pauseBtn.textContent = '⏸';
    coinStatEl.textContent = '0 🪙';
    scoreEl.textContent = '00000';
    distStatEl.textContent = '0m';
    timeStatEl.textContent = '0s';
    speedStatEl.textContent = '1.0x';
  }

  function jump() {
    if (paused) return;
    if (gameOver) { reset(); return; }
    if (!started) { started = true; }
    if (dino.onGround) {
      dino.vy = JUMP_V;
      dino.onGround = false;
      // Dust particles
      for (var i = 0; i < 6; i++) {
        particles.push({
          x: dino.x + 20, y: GROUND_Y - 2,
          vx: (Math.random() - 0.5) * 3,
          vy: -Math.random() * 2,
          life: 1, size: 2 + Math.random() * 2,
          color: '#999'
        });
      }
    }
  }

  function spawnObstacle() {
    var r = Math.random();
    var w, h, type;
    if (r < 0.5) {
      // Small cactus (single)
      w = 18; h = 34; type = 'cactus_small';
    } else if (r < 0.8) {
      // Large cactus (single)
      w = 26; h = 48; type = 'cactus_large';
    } else if (r < 0.95) {
      // Double cactus group
      w = 40; h = 42; type = 'cactus_double';
    } else {
      // Triple cactus group
      w = 60; h = 38; type = 'cactus_triple';
    }
    obstacles.push({
      type: type,
      x: W + 10,
      y: GROUND_Y - h,
      w: w, h: h,
      scored: false
    });
  }

  // ─────────────────────────────────────
  //  REAL CHROME DINO TEXTURE — pixel art
  // ─────────────────────────────────────

  // Helper: draw filled rect
  function px(x, y, w, h) {
    ctx.fillRect(x, y, w, h);
  }

  // ── Day/night palettes (auto cycle, no manual toggle) ──
  var SKY_DAY = [247, 247, 247], SKY_NIGHT = [15, 23, 42];
  var INK_DAY = [83, 83, 83], INK_NIGHT = [226, 232, 240];
  var CLOUD_DAY = [200, 200, 200], CLOUD_NIGHT = [71, 85, 105];
  var DOT_DAY = [153, 153, 153], DOT_NIGHT = [100, 116, 139];
  var SUB_DAY = [115, 115, 115], SUB_NIGHT = [148, 163, 184];
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function rgb(c) { return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'; }
  function rgba(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + a + ')'; }
  function skyColor() { return mix3(SKY_DAY, SKY_NIGHT, nightF); }
  function inkColor() { return mix3(INK_DAY, INK_NIGHT, nightF); }
  function subColor() { return mix3(SUB_DAY, SUB_NIGHT, nightF); }
  function cloudColor() { return mix3(CLOUD_DAY, CLOUD_NIGHT, nightF); }
  function dotColor() { return mix3(DOT_DAY, DOT_NIGHT, nightF); }

  // ── Coins in a row along the track ──
  function spawnCoinRow() {
    var n = 5 + Math.floor(Math.random() * 3);
    var arc = Math.random() < 0.5;
    for (var i = 0; i < n; i++) {
      coins.push({
        x: W + 20 + i * 26,
        y: GROUND_Y - 16 - (arc ? Math.sin(i / (n - 1) * Math.PI) * 26 : 0),
        got: false
      });
    }
  }

  function drawCoin(cn) {
    var spin = Math.abs(Math.cos(frame * 0.08 + cn.x * 0.02));
    var rx = Math.max(2, 9 * spin);
    ctx.fillStyle = '#b45309';
    ctx.beginPath(); ctx.ellipse(cn.x, cn.y, rx + 1.5, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath(); ctx.ellipse(cn.x, cn.y, rx, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath(); ctx.ellipse(cn.x - 2, cn.y - 3, Math.max(1, rx * 0.45), 3.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawDino() {
    var x = Math.floor(dino.x);
    var y = Math.floor(dino.y);

    // Chrome dino color (follows day/night)
    ctx.fillStyle = rgb(inkColor());

    // Running frame (legs)
    var legFrame = Math.floor(frame / 6) % 2;
    var blink = dino.blink > 0;

    // ═══════ DINO PIXEL BODY (based on Chrome dino) ═══════
    // Head
    px(x + 22, y + 2, 20, 16);
    // Snout
    px(x + 38, y + 6, 6, 4);
    // Neck
    px(x + 22, y + 14, 8, 8);
    // Back/Body
    px(x + 4, y + 14, 22, 20);
    // Tail (small piece on left)
    px(x, y + 18, 4, 6);
    px(x - 2, y + 20, 2, 4);

    // Arm (small)
    px(x + 26, y + 22, 8, 3);
    px(x + 30, y + 25, 4, 3);

    // Eye (white background cut-out then dark pupil)
    if (blink) {
      // Closed eye — horizontal line
      ctx.fillStyle = rgb(skyColor());
      px(x + 34, y + 8, 4, 1);
      ctx.fillStyle = rgb(inkColor());
    } else {
      // Open eye — white square then black dot
      ctx.fillStyle = '#f7f7f7';
      px(x + 33, y + 7, 5, 5);
      ctx.fillStyle = rgb(inkColor());
      px(x + 35, y + 8, 2, 3);
      // Mouth (line under eye)
      px(x + 38, y + 12, 5, 1);
    }

    // Legs (animated)
    ctx.fillStyle = rgb(inkColor());
    if (dino.onGround) {
      if (legFrame === 0) {
        // Leg 1 down, leg 2 up
        px(x + 10, y + 34, 5, 10);
        px(x + 10, y + 42, 7, 2);
        px(x + 22, y + 34, 5, 8);
        px(x + 22, y + 40, 6, 2);
      } else {
        // Leg 1 up, leg 2 down
        px(x + 10, y + 34, 5, 8);
        px(x + 10, y + 40, 6, 2);
        px(x + 22, y + 34, 5, 10);
        px(x + 22, y + 42, 7, 2);
      }
    } else {
      // Airborne — legs tucked
      px(x + 10, y + 34, 5, 8);
      px(x + 22, y + 34, 5, 8);
    }

    // Shadow under dino
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.ellipse(x + 22, GROUND_Y + 1, 20, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawObstacle(o) {
    ctx.fillStyle = rgb(inkColor());

    if (o.type === 'cactus_small') {
      // Single small cactus
      var cx = o.x;
      // Main trunk
      px(cx + 6, o.y, 6, 34);
      // Left arm
      px(cx, o.y + 12, 6, 3);
      px(cx, o.y + 12, 3, 12);
      // Right arm
      px(cx + 12, o.y + 8, 6, 3);
      px(cx + 15, o.y + 8, 3, 14);
      // Top spikes
      px(cx + 7, o.y - 2, 4, 2);
    } else if (o.type === 'cactus_large') {
      var cx2 = o.x;
      px(cx2 + 8, o.y, 8, 48);
      px(cx2, o.y + 18, 8, 4);
      px(cx2, o.y + 18, 4, 16);
      px(cx2 + 16, o.y + 12, 8, 4);
      px(cx2 + 20, o.y + 12, 4, 20);
      px(cx2 + 9, o.y - 3, 6, 3);
    } else if (o.type === 'cactus_double') {
      // Two cacti close together
      var cx3 = o.x;
      // Cactus 1
      px(cx3 + 4, o.y, 6, 42);
      px(cx3, o.y + 15, 6, 3);
      px(cx3, o.y + 15, 3, 12);
      // Cactus 2
      px(cx3 + 22, o.y + 2, 6, 40);
      px(cx3 + 28, o.y + 18, 6, 3);
      px(cx3 + 31, o.y + 18, 3, 12);
      px(cx3 + 24, o.y - 1, 4, 3);
    } else if (o.type === 'cactus_triple') {
      // Three cacti
      var cx4 = o.x;
      // Cactus 1
      px(cx4, o.y + 8, 6, 30);
      px(cx4 + 6, o.y + 15, 4, 3);
      // Cactus 2 (tallest)
      px(cx4 + 16, o.y, 8, 38);
      px(cx4 + 12, o.y + 14, 6, 3);
      px(cx4 + 12, o.y + 14, 3, 10);
      px(cx4 + 24, o.y + 10, 6, 3);
      px(cx4 + 27, o.y + 10, 3, 14);
      // Cactus 3
      px(cx4 + 42, o.y + 6, 6, 32);
      px(cx4 + 36, o.y + 16, 6, 3);
      px(cx4 + 36, o.y + 16, 3, 12);
    }
  }

  function drawGround() {
    // Sky (auto day/night cycle)
    ctx.fillStyle = rgb(skyColor());
    ctx.fillRect(0, 0, W, H);

    // Stars + moon at night
    if (nightF > 0.05) {
      for (var s2 = 0; s2 < stars.length; s2++) {
        var st = stars[s2];
        ctx.globalAlpha = nightF * (0.4 + 0.6 * Math.abs(Math.sin(frame * 0.03 + st.ph)));
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = nightF;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.arc(W - 48, 42, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(148,163,184,0.8)';
      ctx.beginPath(); ctx.arc(W - 53, 38, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(W - 43, 47, 2, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Sun by day
    if (nightF < 0.95) {
      ctx.globalAlpha = 1 - nightF;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(W - 48, 42, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath(); ctx.arc(W - 48, 42, 9, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Warm dusk tint mid-transition
    var dusk = 4 * nightF * (1 - nightF);
    if (dusk > 0.02) {
      ctx.fillStyle = 'rgba(255,120,40,' + (0.10 * dusk).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // Clouds
    for (var ci = 0; ci < clouds.length; ci++) {
      var cl = clouds[ci];
      if (!gameOver && started && !paused) cl.x -= cl.spd * (speed / baseSpeed);
      if (cl.x + cl.w < -10) { cl.x = W + 20; cl.y = 20 + Math.random() * 70; }
      ctx.fillStyle = rgb(cloudColor());
      // Pixel cloud
      ctx.beginPath();
      ctx.ellipse(cl.x, cl.y, cl.w * 0.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cl.x + 12, cl.y - 3, cl.w * 0.3, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground line
    ctx.fillStyle = rgb(inkColor());
    ctx.fillRect(0, GROUND_Y, W, 2);

    // Ground dots (moving)
    if (!gameOver && started && !paused) {
      for (var gi = 0; gi < groundDots.length; gi++) {
        var g = groundDots[gi];
        g.x -= speed;
        if (g.x < -5) {
          g.x = W + 5;
          g.y = GROUND_Y + 4 + Math.random() * 22;
        }
      }
    }
    ctx.fillStyle = rgb(dotColor());
    for (var gi2 = 0; gi2 < groundDots.length; gi2++) {
      var g2 = groundDots[gi2];
      ctx.fillRect(Math.floor(g2.x), Math.floor(g2.y), Math.floor(g2.size * 3), Math.floor(g2.size));
    }
  }

  function explode(x, y, color) {
    for (var i = 0; i < 25; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 2 + Math.random() * 5;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 1,
        color: color, life: 1,
        size: 2 + Math.random() * 3
      });
    }
    shake = 10;
    flashAlpha = 0.4;
  }

  function update() {
    frame++;
    ctx.save();
    if (shake > 0) {
      var sx = (Math.random() - 0.5) * shake;
      var sy = (Math.random() - 0.5) * shake;
      ctx.translate(sx, sy);
      shake *= 0.88;
      if (shake < 0.5) shake = 0;
    }

    drawGround();

    if (started && !gameOver && !paused) {
      // Auto day/night cycle: 60s loop, smooth sine fade
      cycleT += 1 / 60;
      nightF = 0.5 - 0.5 * Math.cos(2 * Math.PI * cycleT / 60);
      speed = baseSpeed + Math.min(score / 500, 6);
      speedStatEl.textContent = (speed / baseSpeed).toFixed(1) + 'x';
      score += 1;
      distance += Math.floor(speed / 2);
      scoreEl.textContent = String(score).padStart(5, '0');
      distStatEl.textContent = distance + 'm';
      timeAlive = Math.floor(frame / 60);
      timeStatEl.textContent = timeAlive + 's';

      if (score > best) {
        best = score;
        try { localStorage.setItem('dino_best_v2', String(best)); } catch(e){}
        bestEl.textContent = 'HI ' + String(best).padStart(5, '0');
      }

      // Blink
      dino.blink--;
      if (dino.blink < -180 && Math.random() < 0.02) dino.blink = 8;

      // Physics
      if (!dino.onGround) {
        dino.vy += GRAVITY;
        dino.y += dino.vy;
        if (dino.y >= GROUND_Y - 44) {
          dino.y = GROUND_Y - 44;
          dino.vy = 0;
          dino.onGround = true;
          for (var lp = 0; lp < 5; lp++) {
            particles.push({
              x: dino.x + 20 + (Math.random() - 0.5) * 20,
              y: GROUND_Y - 2,
              vx: (Math.random() - 0.5) * 4,
              vy: -Math.random() * 2,
              life: 1, size: 1 + Math.random() * 2,
              color: '#999'
            });
          }
        }
      }

      // Spawn obstacles
      spawnCounter++;
      var gap = Math.max(50, 90 - Math.floor(score / 80));
      if (spawnCounter > gap) {
        spawnObstacle();
        spawnCounter = 0;
      }

      // Spawn coin rows along the track
      coinSpawnIn--;
      if (coinSpawnIn <= 0) {
        spawnCoinRow();
        coinSpawnIn = 220 + Math.floor(Math.random() * 260);
      }
    }

    // Draw obstacles
    for (var oi = obstacles.length - 1; oi >= 0; oi--) {
      var o = obstacles[oi];
      if (!gameOver && started && !paused) o.x -= speed;
      drawObstacle(o);

      // Collision
      var dinoBox = {
        x: dino.x + 8, y: dino.y + 4,
        w: 30, h: 40
      };
      var obsBox = {
        x: o.x + 4, y: o.y + 4,
        w: o.w - 8, h: o.h - 8
      };
      if (dinoBox.x < obsBox.x + obsBox.w &&
          dinoBox.x + dinoBox.w > obsBox.x &&
          dinoBox.y < obsBox.y + obsBox.h &&
          dinoBox.y + dinoBox.h > obsBox.y) {
        if (!gameOver) {
          gameOver = true;
          dino.dead = true;
          explode(dino.x + 20, dino.y + 20, '#535353');
          explode(o.x + o.w / 2, o.y + o.h / 2, '#535353');
        }
      }

      if (o.x < -60) obstacles.splice(oi, 1);
    }

    // Coins: move, draw, collect
    for (var ci = coins.length - 1; ci >= 0; ci--) {
      var cn = coins[ci];
      if (!gameOver && started && !paused) cn.x -= speed;
      if (!cn.got) {
        drawCoin(cn);
        var dcx = dino.x + 22, dcy = dino.y + 22;
        var cdx = cn.x - dcx, cdy = cn.y - dcy;
        if (cdx * cdx + cdy * cdy < 28 * 28) {
          cn.got = true;
          coinCount++;
          score += 25;
          coinStatEl.textContent = coinCount + ' 🪙';
          for (var sp = 0; sp < 8; sp++) {
            particles.push({
              x: cn.x, y: cn.y,
              vx: (Math.random() - 0.5) * 4,
              vy: -Math.random() * 3,
              life: 1, size: 1 + Math.random() * 2,
              color: '#fbbf24'
            });
          }
        }
      }
      if (cn.x < -20) coins.splice(ci, 1);
    }

    // Draw dino
    if (started && !gameOver) drawDino();

    // Particles
    for (var pi = particles.length - 1; pi >= 0; pi--) {
      var pt = particles[pi];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.2;
      pt.life -= 0.035;
      if (pt.life <= 0) { particles.splice(pi, 1); continue; }
      ctx.globalAlpha = Math.max(pt.life, 0);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Flash
    if (flashAlpha > 0.01) {
      ctx.fillStyle = 'rgba(255,255,255,' + flashAlpha + ')';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      flashAlpha *= 0.85;
    }

    // Start screen
    if (!started) {
      ctx.fillStyle = rgba(skyColor(), 0.85);
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.textAlign = 'center';
      ctx.fillStyle = rgb(inkColor());
      ctx.font = '900 24px monospace';
      ctx.fillText('DINO RUNNER', W / 2, H / 2 - 20);
      ctx.fillStyle = rgb(inkColor());
      ctx.font = '900 13px sans-serif';
      ctx.fillText('TAP TO START', W / 2, H / 2 + 10);
      ctx.fillStyle = rgb(subColor());
      ctx.font = '600 10px sans-serif';
      ctx.fillText('Jump over cacti · Collect coins · Tap to jump', W / 2, H / 2 + 32);
    }

    // Paused overlay
    if (paused && started && !gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(-10, -10, W + 20, H + 20);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px monospace';
      ctx.fillText('PAUSED', W / 2, H / 2 - 5);
      ctx.font = '700 12px sans-serif';
      ctx.fillText('Tap ▶ to resume', W / 2, H / 2 + 20);
    }

    // Game over screen
    if (gameOver) {
      ctx.fillStyle = rgba(skyColor(), 0.9);
      ctx.fillRect(-10, -10, W + 20, H + 20);

      ctx.textAlign = 'center';
      ctx.fillStyle = rgb(inkColor());
      ctx.font = '900 22px monospace';
      ctx.fillText('G A M E  O V E R', W / 2, H / 2 - 35);

      ctx.fillStyle = rgb(inkColor());
      ctx.font = '900 15px monospace';
      ctx.fillText('Score: ' + score, W / 2, H / 2 - 5);

      ctx.fillStyle = rgb(subColor());
      ctx.font = '700 12px monospace';
      ctx.fillText('HI: ' + best + '  ·  ' + distance + 'm  ·  ' + timeAlive + 's', W / 2, H / 2 + 20);

      ctx.fillStyle = '#fbbf24';
      ctx.font = '900 13px monospace';
      ctx.fillText('🪙 Coins: ' + coinCount, W / 2, H / 2 + 42);

      ctx.fillStyle = rgb(inkColor());
      ctx.font = '900 13px sans-serif';
      ctx.fillText('TAP TO RESTART', W / 2, H / 2 + 68);
    }

    ctx.restore();
    requestAnimationFrame(update);
  }

  // Only tap-to-jump (no duck)
  function handleTap(e) {
    e.preventDefault();
    jump();
  }

  cvs.addEventListener('pointerdown', handleTap);
  cvs.addEventListener('touchstart', handleTap, { passive: false });

  // Pause button (only button) + P key + auto-pause on tab hide
  function togglePause() {
    if (!started || gameOver) return;
    paused = !paused;
    pauseBtn.textContent = paused ? '▶' : '⏸';
  }
  pauseBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    e.preventDefault();
    togglePause();
  });
  document.addEventListener('visibilitychange', function() {
    if (document.hidden && started && !gameOver && !paused) togglePause();
  });

  // Keyboard for desktop
  window.addEventListener('keydown', function(e) {
    if (e.code === 'KeyP') {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      jump();
    }
  });

  update();
})();
</script>
</body>
</html>`;

export default {
    name: 'dino',
    aliases: ['dinosaur', 'dinogame', 'trex'],
    desc: 'Play Dino Runner game inside WhatsApp',
    category: 'games',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🦖 Dino Runner');
    },
};
