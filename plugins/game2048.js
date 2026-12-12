// .game2048 — Play 2048 inside WhatsApp (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';

const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.97), rgba(10,12,18,0.97)); border: 2px solid #f59e0b; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #f59e0b; font-weight: 800; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }
.title .dot { width: 6px; height: 6px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 8px #f59e0b; animation: pulse 1.4s infinite; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
.score-badge { font-size: 20px; font-weight: 900; color: #f59e0b; font-variant-numeric: tabular-nums; font-family: monospace; letter-spacing: 2px; }
.best-badge { font-size: 10px; color: #737373; font-variant-numeric: tabular-nums; font-family: monospace; }
.stat-row { display: flex; gap: 8px; margin-bottom: 8px; }
.stat-pill { flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 5px 8px; text-align: center; }
.stat-pill .lbl { font-size: 8px; letter-spacing: 1px; color: #64748b; text-transform: uppercase; font-weight: 700; }
.stat-pill .val { font-size: 13px; font-weight: 900; color: #fff; font-variant-numeric: tabular-nums; }
#board { display: grid; grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(4, 1fr); gap: 8px; background: #1e293b; border: 2px solid #1e293b; border-radius: 14px; padding: 8px; aspect-ratio: 1 / 1; touch-action: none; }
.cell { background: rgba(255,255,255,0.05); border-radius: 8px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 26px; color: #fff; font-variant-numeric: tabular-nums; }
.cell.t2 { background: #475569; font-size: 26px; }
.cell.t4 { background: #64748b; font-size: 26px; }
.cell.t8 { background: #d97706; font-size: 26px; }
.cell.t16 { background: #ea580c; font-size: 26px; }
.cell.t32 { background: #dc2626; font-size: 26px; }
.cell.t64 { background: #b91c1c; font-size: 26px; }
.cell.t128 { background: #facc15; color: #422006; font-size: 24px; }
.cell.t256 { background: #eab308; color: #422006; font-size: 24px; }
.cell.t512 { background: #f59e0b; color: #422006; font-size: 24px; }
.cell.t1024 { background: #fbbf24; color: #422006; font-size: 20px; }
.cell.t2048 { background: #fde047; color: #422006; font-size: 20px; box-shadow: 0 0 18px rgba(253,224,71,0.7); }
.cell.new { animation: pop 0.18s ease-out; }
@keyframes pop { 0% { transform: scale(0.5); } 100% { transform: scale(1); } }
.pad { display: grid; grid-template-columns: repeat(3, 56px); grid-template-rows: repeat(3, 44px); gap: 6px; justify-content: center; margin-top: 12px; }
.pad button { background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; color: #fff; font-size: 18px; font-weight: 900; cursor: pointer; }
.pad button:active { background: rgba(245,158,11,0.35); transform: scale(0.94); }
.btn-row { display: flex; gap: 8px; margin-top: 12px; }
.btn { flex: 1; padding: 11px; border: none; border-radius: 10px; background: linear-gradient(135deg, #f59e0b, #d97706); color: #fff; font-size: 13px; font-weight: 900; letter-spacing: 1px; cursor: pointer; }
.btn:active { transform: scale(0.97); }
#msg { margin-top: 10px; text-align: center; font-size: 12px; font-weight: 800; color: #fbbf24; min-height: 16px; }
.credit-bar { margin-top: 8px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #f59e0b; text-shadow: 0 0 10px rgba(245,158,11,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px;">2048 🔢</h2>
      </div>
      <div style="text-align: right;">
        <div class="score-badge" id="score">0</div>
        <div class="best-badge" id="best">BEST 0</div>
      </div>
    </div>
    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">Biggest Tile</div><div class="val" id="tileStat">2</div></div>
      <div class="stat-pill"><div class="lbl">Moves</div><div class="val" id="moveStat">0</div></div>
      <div class="stat-pill"><div class="lbl">Goal</div><div class="val">2048</div></div>
    </div>
    <div id="board"></div>
    <div class="pad">
      <span></span><button data-dir="up" aria-label="Up">▲</button><span></span>
      <button data-dir="left" aria-label="Left">◀</button><button data-dir="down" aria-label="Down">▼</button><button data-dir="right" aria-label="Right">▶</button>
      <span></span><span></span><span></span>
    </div>
    <div class="btn-row">
      <button class="btn" id="restartBtn">↻ NEW GAME</button>
    </div>
    <div id="msg">Swipe or use the arrows to slide the tiles!</div>
    <div class="credit-bar">Engineered by <span>SAVENDRA DAMPRiya</span> ⚡</div>
  </div>
</div>
<script>
(function() {
  var boardEl = document.getElementById('board');
  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var tileEl = document.getElementById('tileStat');
  var moveEl = document.getElementById('moveStat');
  var msgEl = document.getElementById('msg');
  var restartBtn = document.getElementById('restartBtn');

  var grid, score, best, moves, over, won, newCells;
  var cells = [];

  try { best = parseInt(localStorage.getItem('game2048_best_v1') || '0', 10) || 0; } catch (e) { best = 0; }
  bestEl.textContent = 'BEST ' + best;

  function buildCells() {
    boardEl.innerHTML = '';
    cells = [];
    for (var i = 0; i < 16; i++) {
      var d = document.createElement('div');
      d.className = 'cell';
      boardEl.appendChild(d);
      cells.push(d);
    }
  }

  function reset() {
    grid = [0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0];
    score = 0; moves = 0; over = false; won = false;
    addRandomTile(); addRandomTile();
    updateHud();
    msgEl.textContent = 'Swipe or use the arrows to slide the tiles!';
    render();
  }

  function addRandomTile() {
    var empty = [];
    for (var i = 0; i < 16; i++) if (grid[i] === 0) empty.push(i);
    if (empty.length === 0) return false;
    var idx = empty[Math.floor(Math.random() * empty.length)];
    grid[idx] = Math.random() < 0.9 ? 2 : 4;
    newCells = newCells || {};
    newCells[idx] = true;
    return true;
  }

  function slideLine(a, b, c, d) {
    var line = [grid[a], grid[b], grid[c], grid[d]];
    var tiles = [];
    for (var i = 0; i < 4; i++) if (line[i] !== 0) tiles.push(line[i]);
    var out = [];
    var gained = 0;
    var i2 = 0;
    while (i2 < tiles.length) {
      if (i2 + 1 < tiles.length && tiles[i2] === tiles[i2 + 1]) {
        var merged = tiles[i2] * 2;
        out.push(merged);
        gained += merged;
        i2 += 2;
      } else {
        out.push(tiles[i2]);
        i2 += 1;
      }
    }
    while (out.length < 4) out.push(0);
    var changed = false;
    var pos = [a, b, c, d];
    for (var j = 0; j < 4; j++) {
      if (grid[pos[j]] !== out[j]) changed = true;
      grid[pos[j]] = out[j];
    }
    return { changed: changed, gained: gained };
  }

  function move(dir) {
    if (over) return;
    newCells = {};
    var changedAny = false, gainedTotal = 0, res;
    if (dir === 'left') {
      for (var r = 0; r < 4; r++) { res = slideLine(r*4, r*4+1, r*4+2, r*4+3); changedAny = changedAny || res.changed; gainedTotal += res.gained; }
    } else if (dir === 'right') {
      for (var r2 = 0; r2 < 4; r2++) { res = slideLine(r2*4+3, r2*4+2, r2*4+1, r2*4); changedAny = changedAny || res.changed; gainedTotal += res.gained; }
    } else if (dir === 'up') {
      for (var c = 0; c < 4; c++) { res = slideLine(c, c+4, c+8, c+12); changedAny = changedAny || res.changed; gainedTotal += res.gained; }
    } else if (dir === 'down') {
      for (var c2 = 0; c2 < 4; c2++) { res = slideLine(c2+12, c2+8, c2+4, c2); changedAny = changedAny || res.changed; gainedTotal += res.gained; }
    }
    if (!changedAny) return;
    moves += 1;
    score += gainedTotal;
    addRandomTile();
    updateHud();
    render();
    checkEnd();
  }

  function canMove() {
    for (var i = 0; i < 16; i++) if (grid[i] === 0) return true;
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 4; c++) {
        var v = grid[r*4+c];
        if (c < 3 && grid[r*4+c+1] === v) return true;
        if (r < 3 && grid[(r+1)*4+c] === v) return true;
      }
    }
    return false;
  }

  function biggestTile() {
    var m = 0;
    for (var i = 0; i < 16; i++) if (grid[i] > m) m = grid[i];
    return m;
  }

  function checkEnd() {
    if (!won && biggestTile() >= 2048) {
      won = true;
      msgEl.textContent = '🎉 YOU WIN! You reached 2048! Keep going or start a new game.';
    }
    if (!canMove()) {
      over = true;
      msgEl.textContent = '💀 GAME OVER — No more moves! Tap NEW GAME to try again.';
    }
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    moveEl.textContent = String(moves);
    tileEl.textContent = String(biggestTile());
    if (score > best) {
      best = score;
      try { localStorage.setItem('game2048_best_v1', String(best)); } catch (e) {}
      bestEl.textContent = 'BEST ' + best;
    }
  }

  function render() {
    for (var i = 0; i < 16; i++) {
      var v = grid[i];
      var cls = 'cell';
      if (v > 0) cls += ' t' + v;
      if (newCells && newCells[i]) cls += ' new';
      cells[i].className = cls;
      cells[i].textContent = v > 0 ? String(v) : '';
    }
    newCells = {};
  }

  var padBtns = document.querySelectorAll('.pad button[data-dir]');
  for (var b = 0; b < padBtns.length; b++) {
    padBtns[b].addEventListener('click', function(e) {
      e.preventDefault();
      move(this.getAttribute('data-dir'));
    });
  }
  restartBtn.addEventListener('click', function(e) { e.preventDefault(); reset(); });

  var sx = 0, sy = 0;
  boardEl.addEventListener('touchstart', function(e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  boardEl.addEventListener('touchend', function(e) {
    var dx = e.changedTouches[0].clientX - sx;
    var dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left');
    else move(dy > 0 ? 'down' : 'up');
  }, { passive: true });

  window.addEventListener('keydown', function(e) {
    if (e.code === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); move('up'); }
    else if (e.code === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); move('down'); }
    else if (e.code === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); move('left'); }
    else if (e.code === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); move('right'); }
  });

  buildCells();
  reset();
})();
</script>
</body>
</html>`;

export default {
    name: 'game2048',
    aliases: ['2048'],
    desc: 'Play 2048 inside WhatsApp',
    category: 'games',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '🔢 2048');
    },
};
