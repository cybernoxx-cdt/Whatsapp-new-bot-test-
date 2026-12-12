// .pingpong — Neon Ping Pong game inside WhatsApp (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';

const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(5,8,15,0.97), rgba(3,5,10,0.97)); border: 2px solid #22c55e; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75), 0 0 30px rgba(34,197,94,0.15); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #22c55e; font-weight: 800; text-transform: uppercase; display:flex; align-items:center; gap:6px; }
.title .dot{ width:6px; height:6px; border-radius:50%; background:#22c55e; box-shadow:0 0 8px #22c55e; animation: pulse 1.4s infinite; }
@keyframes pulse{ 0%,100%{opacity:1} 50%{opacity:.3} }
.score-badge { font-size: 20px; font-weight: 900; color: #fff; font-variant-numeric: tabular-nums; font-family: monospace; letter-spacing: 2px; }
.best-badge { font-size: 10px; color: #737373; font-variant-numeric: tabular-nums; font-family: monospace; }
.stat-row { display:flex; gap:8px; margin-bottom:8px; }
.stat-pill { flex:1; background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:5px 8px; text-align:center; }
.stat-pill .lbl{ font-size:8px; letter-spacing:1px; color:#64748b; text-transform:uppercase; font-weight:700; }
.stat-pill .val{ font-size:13px; font-weight:900; color:#fff; font-variant-numeric: tabular-nums; }
#game-container { position: relative; width: 100%; height: 300px; border-radius: 14px; overflow: hidden; border: 2px solid #22c55e; box-shadow: inset 0 0 30px rgba(0,0,0,0.6), 0 0 18px rgba(34,197,94,0.25); }
canvas { width: 100%; height: 100%; display: block; background: #05080f; touch-action: none; }
.pause-btn { position: absolute; top: 8px; right: 8px; z-index: 5; width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.3); background: rgba(0,0,0,0.5); color: #fff; font-size: 15px; line-height: 1; cursor: pointer; }
.tap-hint { margin-top: 10px; text-align: center; font-size: 10px; color: #64748b; letter-spacing: 2px; font-weight: 800; text-transform: uppercase; padding: 8px; background: rgba(0,0,0,0.3); border-radius: 10px; }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top:2px;">Neon Ping Pong 🏓</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">0</div>
        <div class="best-badge" id="best">HI 0</div>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Rally</div><div class="val" id="rallyStat">0</div></div>
      <div class="stat-pill"><div class="lbl">Lives</div><div class="val" id="livesStat">❤❤❤</div></div>
      <div class="stat-pill"><div class="lbl">Speed</div><div class="val" id="speedStat">1.0x</div></div>
    </div>

    <div id="game-container">
      <canvas id="c"></canvas>
      <button id="pauseBtn" class="pause-btn" type="button">⏸</button>
    </div>

    <div class="tap-hint">👆 DRAG TO MOVE YOUR PADDLE · DON'T LET THE BALL DROP</div>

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
  var rallyEl = document.getElementById('rallyStat');
  var livesEl = document.getElementById('livesStat');
  var speedEl = document.getElementById('speedStat');
  var pauseBtn = document.getElementById('pauseBtn');

  var W = 360;
  var H = 300;
  cvs.width = W;
  cvs.height = H;

  // roundRect fallback for older WebViews
  if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      this.moveTo(x + r, y);
      this.arcTo(x + w, y, x + w, y + h, r);
      this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r);
      this.arcTo(x, y, x + w, y, r);
      this.closePath();
      return this;
    };
  }

  var PADDLE_W = 72;
  var PADDLE_H = 10;
  var BALL_R = 6;
  var MAX_LIVES = 3;

  var state = 'idle'; // idle | playing | paused | over
  var score = 0;
  var best = 0;
  var lives = MAX_LIVES;
  var rally = 0;
  var frame = 0;
  var flashAlpha = 0;
  var flashColor = '#ef4444';
  var serveTimer = 0;

  try { best = parseInt(localStorage.getItem('pingpong_best_v1') || '0', 10) || 0; } catch(e){}
  bestEl.textContent = 'HI ' + best;

  var player = { x: W / 2 - PADDLE_W / 2, y: H - 26, w: PADDLE_W, h: PADDLE_H, targetX: null };
  var ai = { x: W / 2 - PADDLE_W / 2, y: 16, w: PADDLE_W, h: PADDLE_H };
  var ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 4 };
  var trail = [];
  var keys = {};

  function resetPositions() {
    player.x = W / 2 - PADDLE_W / 2;
    player.targetX = null;
    ai.x = W / 2 - PADDLE_W / 2;
    ball.x = W / 2;
    ball.y = H / 2;
    trail = [];
  }

  function serve() {
    resetPositions();
    ball.speed = 4;
    var dir = Math.random() < 0.5 ? -1 : 1;
    var ang = (Math.random() * 0.6 - 0.3); // slight angle
    ball.vx = Math.sin(ang) * ball.speed * dir;
    ball.vy = Math.cos(ang) * ball.speed; // towards the player
    rally = 0;
    rallyEl.textContent = '0';
    speedEl.textContent = '1.0x';
    serveTimer = 45; // brief pause before the ball moves
  }

  function reset() {
    state = 'playing';
    score = 0;
    lives = MAX_LIVES;
    scoreEl.textContent = '0';
    livesEl.textContent = '❤❤❤';
    pauseBtn.textContent = '⏸';
    flashAlpha = 0;
    serve();
  }

  function updateLives() {
    livesEl.textContent = '❤'.repeat(Math.max(lives, 0)) + '🖤'.repeat(Math.max(MAX_LIVES - lives, 0));
  }

  function loseLife() {
    lives--;
    updateLives();
    flashColor = '#ef4444';
    flashAlpha = 0.35;
    if (lives <= 0) {
      state = 'over';
      if (score > best) {
        best = score;
        try { localStorage.setItem('pingpong_best_v1', String(best)); } catch(e){}
        bestEl.textContent = 'HI ' + best;
      }
    } else {
      serve();
    }
  }

  function drawArena() {
    // Dark dotted grid
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(34,197,94,0.16)';
    for (var gy = 12; gy < H; gy += 14) {
      for (var gx = 12; gx < W; gx += 14) {
        ctx.fillRect(gx, gy, 1.5, 1.5);
      }
    }
    // Glowing centre line
    ctx.save();
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(34,197,94,0.8)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([]);
    // Neon frame
    ctx.save();
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = 10;
    ctx.strokeStyle = 'rgba(34,197,94,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    ctx.restore();
  }

  function drawPaddle(p, color, glow) {
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = color;
    var r = 5;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, r);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.roundRect(p.x + 6, p.y + 1.5, p.w - 12, 3, 2);
    ctx.fill();
  }

  function drawBall() {
    // Fading trail
    for (var i = 0; i < trail.length; i++) {
      var t = trail[i];
      var a = (i / trail.length) * 0.5;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(t.x, t.y, BALL_R * (0.4 + 0.6 * (i / trail.length)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Ball with glow
    ctx.save();
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function update() {
    frame++;
    ctx.clearRect(0, 0, W, H);
    drawArena();

    if (state === 'playing') {
      // Player paddle: smooth follow of drag target, or keyboard
      var pSpeed = 7;
      if (player.targetX !== null) {
        var dest = player.targetX - player.w / 2;
        player.x += (dest - player.x) * 0.35;
        if (Math.abs(dest - player.x) < 1) player.targetX = null;
      } else {
        if (keys['ArrowLeft'] || keys['KeyA']) player.x -= pSpeed;
        if (keys['ArrowRight'] || keys['KeyD']) player.x += pSpeed;
      }
      player.x = Math.max(4, Math.min(W - player.w - 4, player.x));

      // AI paddle: tracks the ball, slightly slower + small error, ramps with score
      var aiSpeed = Math.min(3.4 + score * 0.03, 5.2);
      var aiTarget = ball.x - ai.w / 2 + Math.sin(frame * 0.05) * 6;
      if (ai.x + ai.w / 2 < aiTarget) ai.x += aiSpeed;
      else if (ai.x + ai.w / 2 > aiTarget) ai.x -= aiSpeed;
      ai.x = Math.max(4, Math.min(W - ai.w - 4, ai.x));

      if (serveTimer > 0) {
        serveTimer--;
      } else {
        // Ball movement
        ball.x += ball.vx;
        ball.y += ball.vy;
        trail.push({ x: ball.x, y: ball.y });
        if (trail.length > 14) trail.shift();

        // Side walls
        if (ball.x - BALL_R < 2) { ball.x = BALL_R + 2; ball.vx = Math.abs(ball.vx); }
        if (ball.x + BALL_R > W - 2) { ball.x = W - BALL_R - 2; ball.vx = -Math.abs(ball.vx); }

        // Player paddle bounce
        if (ball.vy > 0 &&
            ball.y + BALL_R >= player.y &&
            ball.y + BALL_R <= player.y + player.h + 10 &&
            ball.x >= player.x - 2 && ball.x <= player.x + player.w + 2) {
          var rel = (ball.x - (player.x + player.w / 2)) / (player.w / 2);
          var ang = rel * 0.9; // -0.9 .. 0.9 rad
          ball.speed = Math.min(ball.speed * 1.04, 9.5);
          ball.vx = Math.sin(ang) * ball.speed;
          ball.vy = -Math.cos(ang) * ball.speed;
          ball.y = player.y - BALL_R - 1;
          rally++;
          score += 1;
          scoreEl.textContent = String(score);
          rallyEl.textContent = String(rally);
          speedEl.textContent = (ball.speed / 4).toFixed(1) + 'x';
          if (score > best) {
            best = score;
            try { localStorage.setItem('pingpong_best_v1', String(best)); } catch(e){}
            bestEl.textContent = 'HI ' + best;
          }
        }

        // AI paddle bounce
        if (ball.vy < 0 &&
            ball.y - BALL_R <= ai.y + ai.h &&
            ball.y - BALL_R >= ai.y - 10 &&
            ball.x >= ai.x - 2 && ball.x <= ai.x + ai.w + 2) {
          var rel2 = (ball.x - (ai.x + ai.w / 2)) / (ai.w / 2);
          var ang2 = rel2 * 0.9;
          ball.speed = Math.min(ball.speed * 1.03, 9.5);
          ball.vx = Math.sin(ang2) * ball.speed;
          ball.vy = Math.abs(Math.cos(ang2)) * ball.speed;
          ball.y = ai.y + ai.h + BALL_R + 1;
        }

        // Ball passed the AI (top) — player wins the rally
        if (ball.y + BALL_R < 0) {
          score += 5;
          scoreEl.textContent = String(score);
          flashColor = '#22c55e';
          flashAlpha = 0.25;
          if (score > best) {
            best = score;
            try { localStorage.setItem('pingpong_best_v1', String(best)); } catch(e){}
            bestEl.textContent = 'HI ' + best;
          }
          serve();
        }

        // Ball fell below the player — lose a life
        if (ball.y - BALL_R > H) {
          loseLife();
        }
      }
    }

    drawPaddle(ai, '#d946ef', '#d946ef');
    drawPaddle(player, '#22c55e', '#22c55e');
    if (state !== 'idle') drawBall();

    // Red/green flash
    if (flashAlpha > 0.01) {
      ctx.fillStyle = flashColor;
      ctx.globalAlpha = flashAlpha;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      flashAlpha *= 0.88;
    }

    // Idle / start screen
    if (state === 'idle') {
      ctx.fillStyle = 'rgba(5,8,15,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#22c55e';
      ctx.font = '900 22px monospace';
      ctx.fillText('NEON PING PONG', W / 2, H / 2 - 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px sans-serif';
      ctx.fillText('TAP TO START', W / 2, H / 2);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 11px sans-serif';
      ctx.fillText('Drag to move · 3 lives · Beat the AI', W / 2, H / 2 + 24);
      ctx.fillText('+1 per return · +5 when AI misses', W / 2, H / 2 + 42);
    }

    // Paused overlay
    if (state === 'paused') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px monospace';
      ctx.fillText('PAUSED', W / 2, H / 2 - 5);
      ctx.font = '700 12px sans-serif';
      ctx.fillText('Tap ▶ to resume', W / 2, H / 2 + 20);
    }

    // Game over screen
    if (state === 'over') {
      ctx.fillStyle = 'rgba(5,8,15,0.9)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ef4444';
      ctx.font = '900 22px monospace';
      ctx.fillText('G A M E  O V E R', W / 2, H / 2 - 35);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 15px monospace';
      ctx.fillText('Score: ' + score, W / 2, H / 2 - 5);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 12px monospace';
      ctx.fillText('Best: ' + best + '  ·  Rally: ' + rally, W / 2, H / 2 + 20);
      ctx.fillStyle = '#22c55e';
      ctx.font = '900 13px sans-serif';
      ctx.fillText('TAP TO PLAY AGAIN', W / 2, H / 2 + 55);
    }

    requestAnimationFrame(update);
  }

  function canvasX(e) {
    var r = cvs.getBoundingClientRect();
    var clientX = (e.touches && e.touches[0]) ? e.touches[0].clientX : e.clientX;
    return (clientX - r.left) * (W / r.width);
  }

  function handleStart(e) {
    e.preventDefault();
    if (state === 'idle' || state === 'over') { reset(); return; }
    if (state === 'paused') return;
    player.targetX = canvasX(e);
  }

  function handleMove(e) {
    if (state !== 'playing') return;
    e.preventDefault();
    player.targetX = canvasX(e);
  }

  cvs.addEventListener('pointerdown', handleStart);
  cvs.addEventListener('pointermove', handleMove);
  cvs.addEventListener('touchstart', handleStart, { passive: false });
  cvs.addEventListener('touchmove', handleMove, { passive: false });

  function togglePause() {
    if (state === 'playing') { state = 'paused'; pauseBtn.textContent = '▶'; }
    else if (state === 'paused') { state = 'playing'; pauseBtn.textContent = '⏸'; }
  }
  pauseBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    e.preventDefault();
    togglePause();
  });
  document.addEventListener('visibilitychange', function() {
    if (document.hidden && state === 'playing') togglePause();
  });

  window.addEventListener('keydown', function(e) {
    if (e.code === 'KeyP') { e.preventDefault(); togglePause(); return; }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD') {
      keys[e.code] = true;
      e.preventDefault();
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (state === 'idle' || state === 'over') reset();
    }
  });
  window.addEventListener('keyup', function(e) {
    keys[e.code] = false;
  });

  update();
})();
</script>
</body>
</html>`;

export default {
    name: 'pingpong',
    aliases: ['pong', 'pingponggame'],
    desc: 'Play Neon Ping Pong inside WhatsApp',
    category: 'games',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🏓 Neon Ping Pong');
    },
};
