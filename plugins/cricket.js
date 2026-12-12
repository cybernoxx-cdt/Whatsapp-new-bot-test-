// .cricket — Cricket batting game (HTML rich message game)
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
#flash { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: none; align-items: center; justify-content: center; flex-direction: column; pointer-events: none; z-index: 5; }
#flash .big { font-size: 44px; font-weight: 900; letter-spacing: 2px; text-shadow: 0 4px 24px rgba(0,0,0,0.8); }
#flash .sub { font-size: 14px; font-weight: 800; margin-top: 4px; text-shadow: 0 2px 10px rgba(0,0,0,0.8); }
#flash.out { background: rgba(220,38,38,0.45); }
#flash.out .big { color: #fca5a5; }
#flash.boundary { background: rgba(34,197,94,0.25); }
#flash.boundary .big { color: #4ade80; }
#flash.dot { background: rgba(0,0,0,0.25); }
#flash.dot .big { color: #e2e8f0; font-size: 30px; }
#deliveryBar { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 7px 10px; }
#deliveryLabel { font-size: 12px; font-weight: 900; letter-spacing: 1px; color: #fbbf24; }
#lastBall { font-size: 12px; font-weight: 700; color: #cbd5e1; text-align: right; }
#hitBtn { width: 100%; margin-top: 12px; padding: 16px; border: none; border-radius: 14px; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-size: 20px; font-weight: 900; letter-spacing: 2px; cursor: pointer; box-shadow: 0 6px 20px rgba(34,197,94,0.35); }
#hitBtn:active { transform: scale(0.97); }
#hitBtn:disabled { opacity: 0.45; box-shadow: none; }
.btn-row { display: flex; gap: 8px; margin-top: 12px; }
.btn { flex: 1; padding: 11px; border: none; border-radius: 10px; background: linear-gradient(135deg, #22c55e, #16a34a); color: #fff; font-size: 13px; font-weight: 900; letter-spacing: 1px; cursor: pointer; }
.btn:active { transform: scale(0.97); }
.btn.ghost { background: linear-gradient(135deg, #334155, #1e293b); }
#chaseBtn { width: 100%; margin-top: 8px; padding: 10px; border: 1px solid rgba(255,255,255,0.14); border-radius: 10px; background: rgba(255,255,255,0.05); color: #e2e8f0; font-size: 12px; font-weight: 800; letter-spacing: 1px; cursor: pointer; }
#chaseBtn.on { background: rgba(251,191,36,0.18); border-color: #fbbf24; color: #fbbf24; }
#hint { margin-top: 8px; text-align: center; font-size: 11px; color: #94a3b8; font-weight: 600; }
.credit-bar { margin-top: 10px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #22c55e; text-shadow: 0 0 10px rgba(34,197,94,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px;">Cricket Batting &#127951;</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">0/0</div>
        <div class="best-badge" id="best">BEST 0</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Overs</div><div class="val" id="oversStat">0.0 / 5</div></div>
      <div class="stat-pill"><div class="lbl">Run Rate</div><div class="val" id="rrStat">0.00</div></div>
      <div class="stat-pill"><div class="lbl">Target</div><div class="val" id="targetStat">--</div></div>
      <div class="stat-pill"><div class="lbl">Balls Left</div><div class="val" id="ballsStat">30</div></div>
    </div>
    <div id="game-container">
      <canvas id="c"></canvas>
      <div id="flash"><div class="big"></div><div class="sub"></div></div>
    </div>
    <div id="deliveryBar">
      <div id="deliveryLabel">TAP START TO BAT</div>
      <div id="lastBall">Time your hit as the ball reaches the crease</div>
    </div>
    <button id="hitBtn" disabled>&#127951; HIT!</button>
    <button id="chaseBtn">TARGET CHASE: OFF &mdash; TAP TO ENABLE</button>
    <div class="btn-row">
      <button class="btn" id="startBtn">&#9654; START</button>
      <button class="btn ghost" id="restartBtn">&#8635; RESTART</button>
    </div>
    <div id="hint">Tap HIT, tap the pitch, or press SPACE at the perfect moment. Perfect timing = 4 or 6. 3 wickets and the innings is over.</div>
    <div class="credit-bar">Engineered by <span>SAVENDRA DAMPRiya</span> &#9889;</div>
  </div>
</div>
<script>
(function() {
  var cvs = document.getElementById('c');
  var ctx = cvs.getContext('2d');
  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var oversEl = document.getElementById('oversStat');
  var rrEl = document.getElementById('rrStat');
  var targetEl = document.getElementById('targetStat');
  var ballsEl = document.getElementById('ballsStat');
  var deliveryEl = document.getElementById('deliveryLabel');
  var lastBallEl = document.getElementById('lastBall');
  var hitBtn = document.getElementById('hitBtn');
  var startBtn = document.getElementById('startBtn');
  var restartBtn = document.getElementById('restartBtn');
  var chaseBtn = document.getElementById('chaseBtn');
  var flashEl = document.getElementById('flash');
  var flashBig = flashEl.querySelector('.big');
  var flashSub = flashEl.querySelector('.sub');

  var W = 440, H = 300;
  cvs.width = W;
  cvs.height = H;

  var TOTAL_BALLS = 30, MAX_WKTS = 3;
  var runs, wkts, balls, best, chase, target, running, over, ballLive, swung;
  var ball = null, swingAnim = 0, flashTimer = null, confetti = [];
  var raf = null, lastTs = 0;

  try { best = parseInt(localStorage.getItem('cricket_best_v1') || '0', 10) || 0; } catch (e) { best = 0; }
  bestEl.textContent = 'BEST ' + best;

  var DELIVERIES = [
    { name: 'FAST BALL', speed: 142, dur: 640, bounce: 0.30, color: '#f87171' },
    { name: 'SLOW BALL', speed: 96, dur: 1150, bounce: 0.22, color: '#60a5fa' },
    { name: 'YORKER!', speed: 136, dur: 780, bounce: 0.06, color: '#fbbf24' },
    { name: 'BOUNCER!', speed: 128, dur: 950, bounce: 0.62, color: '#c084fc' }
  ];

  function pickDelivery() {
    return DELIVERIES[Math.floor(Math.random() * DELIVERIES.length)];
  }

  function oversText() {
    var o = Math.floor(balls / 6);
    var b = balls % 6;
    return o + '.' + b + ' / 5';
  }

  function runRate() {
    if (balls === 0) return '0.00';
    return (runs / (balls / 6)).toFixed(2);
  }

  function updateHud() {
    scoreEl.textContent = runs + '/' + wkts;
    oversEl.textContent = oversText();
    rrEl.textContent = runRate();
    targetEl.textContent = chase ? String(target) : '--';
    ballsEl.textContent = String(TOTAL_BALLS - balls);
    if (runs > best) {
      best = runs;
      try { localStorage.setItem('cricket_best_v1', String(best)); } catch (e) {}
      bestEl.textContent = 'BEST ' + best;
    }
  }

  function showFlash(kind, big, sub) {
    flashEl.className = kind;
    flashEl.style.display = 'flex';
    flashBig.textContent = big;
    flashSub.textContent = sub || '';
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(function() { flashEl.style.display = 'none'; }, kind === 'out' ? 1400 : 900);
  }

  function confettiBurst(n, big) {
    var colors = ['#22c55e', '#fbbf24', '#f87171', '#60a5fa', '#e879f9', '#ffffff'];
    for (var i = 0; i < n; i++) {
      confetti.push({
        x: W / 2 + (Math.random() - 0.5) * 120,
        y: H - 60,
        vx: (Math.random() - 0.5) * (big ? 7 : 4),
        vy: -(Math.random() * (big ? 9 : 5) + 3),
        g: 0.28,
        s: Math.random() * 6 + 3,
        c: colors[Math.floor(Math.random() * colors.length)],
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        life: 70 + Math.random() * 40
      });
    }
  }

  function reset() {
    runs = 0; wkts = 0; balls = 0;
    running = false; over = false; ballLive = false; swung = false;
    ball = null; confetti = []; swingAnim = 0;
    if (chase) target = 30 + Math.floor(Math.random() * 16);
    else target = 0;
    flashEl.style.display = 'none';
    hitBtn.disabled = true;
    startBtn.textContent = '\u25B6 START';
    deliveryEl.textContent = 'TAP START TO BAT';
    lastBallEl.textContent = chase ? 'Chase ' + target + ' runs in 5 overs!' : 'Time your hit as the ball reaches the crease';
    updateHud();
    draw(0);
  }

  function bowl() {
    if (!running || over) return;
    if (balls >= TOTAL_BALLS) { endInnings(); return; }
    var d = pickDelivery();
    ball = { d: d, start: performance.now(), p: 0, done: false };
    ballLive = true; swung = false;
    deliveryEl.textContent = d.name + '  \u2022  ' + d.speed + ' km/h';
    deliveryEl.style.color = d.color;
    lastBallEl.textContent = 'Watch the ball... HIT at the crease!';
    hitBtn.disabled = false;
  }

  function ballPos(p, bounce) {
    var y = 46 + p * 190;
    var lift = Math.sin(Math.min(p, 1) * Math.PI) * bounce * 70;
    if (p > 0.55) lift = lift * (1 - (p - 0.55) / 0.45 * 0.7);
    var x = W / 2 + Math.sin(p * Math.PI * 1.2) * 14 * (1 - p);
    var r = 4 + p * 7;
    return { x: x, y: y - lift, r: r, shadowY: y + 14 };
  }

  function resolveBall(result, runsScored, label, sub) {
    balls++;
    if (runsScored > 0) runs += runsScored;
    if (result === 'out') wkts++;
    updateHud();
    ballLive = false; ball = null;
    hitBtn.disabled = true;
    if (result === 'boundary') {
      showFlash('boundary', label, sub);
      confettiBurst(runsScored === 6 ? 90 : 55, runsScored === 6);
    } else if (result === 'out') {
      showFlash('out', 'OUT!', sub);
    } else if (runsScored > 0) {
      showFlash('dot', '+' + runsScored + ' RUN' + (runsScored > 1 ? 'S' : ''), sub);
    } else {
      showFlash('dot', 'DOT BALL', sub);
    }
    lastBallEl.textContent = label + (sub ? ' \u2014 ' + sub : '');
    if (chase && runs >= target) { setTimeout(function() { endInnings(true); }, 900); return; }
    if (wkts >= MAX_WKTS) { setTimeout(function() { endInnings(false); }, 1300); return; }
    if (balls >= TOTAL_BALLS) { setTimeout(function() { endInnings(false); }, 900); return; }
    setTimeout(function() { if (running && !over) bowl(); }, 1100);
  }

  function swing() {
    if (!running || over || !ballLive || !ball || swung) return;
    swung = true;
    swingAnim = 1;
    var p = ball.p;
    if (p < 0.45) {
      if (Math.random() < 0.55) resolveBall('out', 0, 'BOWLED!', 'Way too early \u2014 stumps shattered');
      else resolveBall('dot', 0, 'DOT BALL', 'Swung way too early');
      return;
    }
    if (p >= 0.85 && p <= 0.93) {
      if (p >= 0.88 && p <= 0.91) resolveBall('boundary', 6, 'SIX!', 'Maximum! Perfect timing');
      else if (Math.random() < 0.5) resolveBall('boundary', 6, 'SIX!', 'Launched over the ropes');
      else resolveBall('boundary', 4, 'FOUR!', 'Crashed to the boundary');
      return;
    }
    if (p >= 0.70 && p < 0.85) {
      resolveBall('runs', Math.random() < 0.5 ? 1 : 2, 'GOOD SHOT', Math.random() < 0.5 ? 'Worked away for runs' : 'Pushed into the gap');
      return;
    }
    if (p > 0.93 && p <= 1) {
      resolveBall('runs', 1, 'LATE HIT', 'Squeezed away for a single');
      return;
    }
    resolveBall('dot', 0, 'DOT BALL', 'Mistimed \u2014 no run');
  }

  function ballArrives() {
    ballLive = false; ball = null;
    hitBtn.disabled = true;
    if (Math.random() < 0.30) {
      resolveBall('out', 0, 'BOWLED!', 'Cleaned up \u2014 no shot offered');
    } else {
      resolveBall('dot', 0, 'DOT BALL', 'Left alone \u2014 good leave');
    }
  }

  function endInnings(won) {
    over = true; running = false; ballLive = false; ball = null;
    hitBtn.disabled = true;
    startBtn.textContent = '\u25B6 PLAY AGAIN';
    var msg, sub;
    if (chase) {
      if (won || runs >= target) { msg = 'YOU WIN!'; sub = 'Chased down ' + target + ' \u2014 ' + runs + '/' + wkts + ' in ' + oversText(); confettiBurst(120, true); }
      else { msg = 'YOU LOSE'; sub = 'Fell short \u2014 ' + runs + '/' + wkts + ' vs target ' + target; }
    } else {
      msg = 'INNINGS OVER';
      sub = runs + '/' + wkts + ' in ' + oversText() + '  \u2022  Run rate ' + runRate();
    }
    deliveryEl.textContent = msg;
    deliveryEl.style.color = (chase && runs >= target) ? '#4ade80' : '#fbbf24';
    lastBallEl.textContent = sub;
    showFlash(chase && runs >= target ? 'boundary' : 'dot', msg, sub);
    draw(0);
    ctx.fillStyle = 'rgba(15,23,42,0.88)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = (chase && runs >= target) ? '#4ade80' : '#fbbf24';
    ctx.font = '900 26px monospace';
    ctx.fillText(msg, W / 2, H / 2 - 30);
    ctx.fillStyle = '#fff';
    ctx.font = '900 16px monospace';
    ctx.fillText(runs + '/' + wkts + '  \u2022  ' + oversText(), W / 2, H / 2);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px sans-serif';
    ctx.fillText(sub, W / 2, H / 2 + 26);
    ctx.fillText('Tap PLAY AGAIN for another innings', W / 2, H / 2 + 48);
  }

  function drawPitch() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b3d1e');
    g.addColorStop(0.5, '#14532d');
    g.addColorStop(1, '#166534');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (var i = 0; i < 6; i++) { ctx.fillRect(0, i * 52 + 8, W, 20); }
    ctx.fillStyle = '#d9c08a';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 34, 30);
    ctx.lineTo(W / 2 + 34, 30);
    ctx.lineTo(W / 2 + 52, H - 30);
    ctx.lineTo(W / 2 - 52, H - 30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 40, 52); ctx.lineTo(W / 2 + 40, 52); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2 - 46, H - 46); ctx.lineTo(W / 2 + 46, H - 46); ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    for (var s = -1; s <= 1; s++) { ctx.fillRect(W / 2 + s * 12 - 2, 40, 4, 12); }
    for (var s2 = -1; s2 <= 1; s2++) { ctx.fillRect(W / 2 + s2 * 12 - 2, H - 58, 4, 12); }
    ctx.fillStyle = 'rgba(34,197,94,0.25)';
    ctx.fillRect(W / 2 - 46, H - 46, 92, 4);
  }

  function drawBowler() {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(W / 2, 34, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.roundRect(W / 2 - 8, 42, 16, 18, 5); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BOWLER', W / 2, 26);
  }

  function drawBatsman() {
    var bx = W / 2 + 58, by = H - 52;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.arc(bx, by - 26, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath(); ctx.roundRect(bx - 7, by - 19, 14, 22, 5); ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx - 7, by + 2); ctx.lineTo(bx - 10, by + 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bx + 7, by + 2); ctx.lineTo(bx + 10, by + 18); ctx.stroke();
    var ang = -0.9 + (swingAnim > 0 ? swingAnim * 1.9 : 0);
    ctx.save();
    ctx.translate(bx - 12, by - 8);
    ctx.rotate(ang);
    ctx.fillStyle = '#d9c08a';
    ctx.beginPath(); ctx.roundRect(-4, -26, 8, 34, 3); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('YOU', bx, by + 32);
  }

  function drawHitZone() {
    ctx.strokeStyle = 'rgba(74,222,128,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(20, 236); ctx.lineTo(W - 20, 236); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(74,222,128,0.9)';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('HIT ZONE', 24, 232);
  }

  function draw(ts) {
    drawPitch();
    drawBowler();
    drawHitZone();
    drawBatsman();
    if (ball && ballLive) {
      var pos = ballPos(ball.p, ball.d.bounce);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(pos.x, pos.shadowY, pos.r * 1.1, pos.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(pos.x, pos.y, pos.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(pos.x - pos.r * 0.3, pos.y - pos.r * 0.3, pos.r * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, pos.r * 0.6, 0.6, 2.4); ctx.stroke();
    }
    for (var i = confetti.length - 1; i >= 0; i--) {
      var cf = confetti[i];
      cf.x += cf.vx; cf.y += cf.vy; cf.vy += cf.g; cf.r += cf.vr; cf.life--;
      if (cf.life <= 0 || cf.y > H + 10) { confetti.splice(i, 1); continue; }
      ctx.save();
      ctx.translate(cf.x, cf.y);
      ctx.rotate(cf.r);
      ctx.fillStyle = cf.c;
      ctx.fillRect(-cf.s / 2, -cf.s / 2, cf.s, cf.s * 0.6);
      ctx.restore();
    }
    if (!running && !over) {
      ctx.fillStyle = 'rgba(15,23,42,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#22c55e';
      ctx.font = '900 26px monospace';
      ctx.fillText('CRICKET', W / 2, H / 2 - 34);
      ctx.fillStyle = '#fff';
      ctx.font = '900 15px monospace';
      ctx.fillText(chase ? 'Chase ' + target + ' runs in 5 overs' : '5 overs \u2022 3 wickets \u2022 Hit big!', W / 2, H / 2 - 6);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 12px sans-serif';
      ctx.fillText('Fast, slow, yorker or bouncer \u2014', W / 2, H / 2 + 18);
      ctx.fillText('tap HIT as the ball reaches the crease.', W / 2, H / 2 + 36);
      ctx.fillText('Perfect timing = 4 or 6. Tap START.', W / 2, H / 2 + 54);
    }
  }

  function loop(ts) {
    if (!running && !ballLive && confetti.length === 0) { raf = null; return; }
    var dt = ts - lastTs;
    lastTs = ts;
    if (swingAnim > 0) swingAnim = Math.max(0, swingAnim - dt / 220);
    if (ball && ballLive) {
      ball.p = Math.min(1, (ts - ball.start) / ball.d.dur);
      if (ball.p >= 1) { ballArrives(); }
    }
    draw(ts);
    if (running || ballLive || confetti.length > 0) raf = requestAnimationFrame(loop);
    else raf = null;
  }

  function ensureLoop() {
    if (!raf) { lastTs = performance.now(); raf = requestAnimationFrame(loop); }
  }

  function start() {
    if (over) reset();
    if (running) return;
    running = true;
    hitBtn.disabled = true;
    startBtn.textContent = '\u25B6 PLAYING';
    ensureLoop();
    setTimeout(function() { if (running && !over) bowl(); }, 700);
  }

  hitBtn.addEventListener('click', function(e) { e.preventDefault(); swing(); });
  cvs.addEventListener('click', function(e) { e.preventDefault(); swing(); });
  cvs.addEventListener('touchstart', function(e) { e.preventDefault(); swing(); }, { passive: false });
  startBtn.addEventListener('click', function(e) { e.preventDefault(); start(); });
  restartBtn.addEventListener('click', function(e) { e.preventDefault(); reset(); start(); });
  chaseBtn.addEventListener('click', function(e) {
    e.preventDefault();
    if (running) return;
    chase = !chase;
    chaseBtn.textContent = chase ? 'TARGET CHASE: ON \u2014 TAP TO DISABLE' : 'TARGET CHASE: OFF \u2014 TAP TO ENABLE';
    chaseBtn.classList.toggle('on', chase);
    reset();
  });

  window.addEventListener('keydown', function(e) {
    if (e.code === 'Space') { e.preventDefault(); if (!running || over) start(); else swing(); }
    else if (e.code === 'Enter') { e.preventDefault(); if (!running || over) start(); }
  });

  chase = false;
  reset();
})();
</script>
</body>
</html>`;

export default {
    name: 'cricket',
    aliases: ['bat', 'cricketgame'],
    desc: 'Play cricket batting game',
    category: 'games',
    ownerOnly: false,
    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🏏 CRICKET — Zero MD');
    },
};
