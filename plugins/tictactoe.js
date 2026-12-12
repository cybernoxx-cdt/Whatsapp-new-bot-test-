// .tictactoe — Play Tic-Tac-Toe inside WhatsApp (HTML rich message game)
import { sendHtmlRich } from '../lib/html-rich.js';

const GAME_HTML = `<style>
* { -webkit-tap-highlight-color: transparent; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; box-sizing: border-box; margin: 0; padding: 0; }
body { margin: 0; background: transparent; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #fff; touch-action: none; overflow: hidden; }
.wrapper { width: 100%; max-width: 480px; margin: auto; padding: 12px; }
.card { background: linear-gradient(180deg, rgba(15,18,26,0.97), rgba(10,12,18,0.97)); border: 2px solid #38bdf8; border-radius: 20px; overflow: hidden; box-shadow: 0 14px 44px rgba(0,0,0,0.75); padding: 14px; position: relative; }
.header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.title { font-size: 10px; letter-spacing: 1.5px; color: #38bdf8; font-weight: 800; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }
.title .dot { width: 6px; height: 6px; border-radius: 50%; background: #38bdf8; box-shadow: 0 0 8px #38bdf8; animation: pulse 1.4s infinite; }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .3; } }
.turn-badge { font-size: 13px; font-weight: 900; color: #38bdf8; font-family: monospace; letter-spacing: 1px; }
.stat-row { display: flex; gap: 8px; margin-bottom: 8px; }
.stat-pill { flex: 1; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 5px 8px; text-align: center; }
.stat-pill .lbl { font-size: 8px; letter-spacing: 1px; color: #64748b; text-transform: uppercase; font-weight: 700; }
.stat-pill .val { font-size: 15px; font-weight: 900; color: #fff; font-variant-numeric: tabular-nums; }
.stat-pill .val.x { color: #38bdf8; }
.stat-pill .val.o { color: #f472b6; }
#board { display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); gap: 8px; background: #1e293b; border: 2px solid #1e293b; border-radius: 14px; padding: 8px; aspect-ratio: 1 / 1; touch-action: none; }
.cell { background: rgba(255,255,255,0.05); border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 56px; cursor: pointer; }
.cell:active { background: rgba(255,255,255,0.1); }
.cell.x { color: #38bdf8; animation: pop 0.18s ease-out; }
.cell.o { color: #f472b6; animation: pop 0.18s ease-out; }
.cell.win { background: rgba(56,189,248,0.25); box-shadow: 0 0 14px rgba(56,189,248,0.4); }
@keyframes pop { 0% { transform: scale(0.5); } 100% { transform: scale(1); } }
.mode-row { display: flex; gap: 8px; margin-top: 12px; }
.mode-btn { flex: 1; padding: 10px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.15); background: rgba(255,255,255,0.06); color: #cbd5e1; font-size: 12px; font-weight: 800; cursor: pointer; }
.mode-btn.active { background: linear-gradient(135deg, #38bdf8, #0284c7); color: #fff; border-color: transparent; }
.btn-row { display: flex; gap: 8px; margin-top: 8px; }
.btn { flex: 1; padding: 11px; border: none; border-radius: 10px; background: linear-gradient(135deg, #38bdf8, #0284c7); color: #fff; font-size: 13px; font-weight: 900; letter-spacing: 1px; cursor: pointer; }
.btn:active { transform: scale(0.97); }
#msg { margin-top: 10px; text-align: center; font-size: 13px; font-weight: 800; color: #7dd3fc; min-height: 18px; }
.credit-bar { margin-top: 8px; text-align: center; font-size: 10px; font-weight: 800; letter-spacing: 1.5px; color: #94a3b8; text-transform: uppercase; border-top: 1px dashed rgba(255,255,255,0.12); padding-top: 8px; }
.credit-bar span { color: #38bdf8; text-shadow: 0 0 10px rgba(56,189,248,0.5); }
</style>
<body>
<div class="wrapper">
  <div class="card">
    <div class="header">
      <div>
        <div class="title"><span class="dot"></span>ZERO MD</div>
        <h2 style="font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px;">Tic-Tac-Toe ❌⭕</h2>
      </div>
      <div class="turn-badge" id="turn">X to move</div>
    </div>
    <div class="stat-row">
      <div class="stat-pill"><div class="lbl">X Wins</div><div class="val x" id="xWins">0</div></div>
      <div class="stat-pill"><div class="lbl">Draws</div><div class="val" id="draws">0</div></div>
      <div class="stat-pill"><div class="lbl">O Wins</div><div class="val o" id="oWins">0</div></div>
    </div>
    <div id="board"></div>
    <div class="mode-row">
      <button class="mode-btn active" id="cpuBtn">🤖 vs Computer</button>
      <button class="mode-btn" id="pvpBtn">👥 2 Players</button>
    </div>
    <div class="btn-row">
      <button class="btn" id="restartBtn">↻ NEW GAME</button>
    </div>
    <div id="msg">You are X. Tap a square to play!</div>
    <div class="credit-bar">Engineered by <span>SAVENDRA DAMPRiya</span> ⚡</div>
  </div>
</div>
<script>
(function() {
  var boardEl = document.getElementById('board');
  var turnEl = document.getElementById('turn');
  var xWinsEl = document.getElementById('xWins');
  var oWinsEl = document.getElementById('oWins');
  var drawsEl = document.getElementById('draws');
  var msgEl = document.getElementById('msg');
  var cpuBtn = document.getElementById('cpuBtn');
  var pvpBtn = document.getElementById('pvpBtn');
  var restartBtn = document.getElementById('restartBtn');

  var WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  var board, turn, over, vsCpu, busy;
  var xWins = 0, oWins = 0, draws = 0;
  var cells = [];

  function buildCells() {
    boardEl.innerHTML = '';
    cells = [];
    for (var i = 0; i < 9; i++) {
      (function(idx) {
        var d = document.createElement('div');
        d.className = 'cell';
        d.addEventListener('click', function() { onCell(idx); });
        boardEl.appendChild(d);
        cells.push(d);
      })(i);
    }
  }

  function reset() {
    board = ['', '', '', '', '', '', '', '', ''];
    turn = 'X';
    over = false;
    busy = false;
    render();
    updateTurn();
    msgEl.textContent = vsCpu ? 'You are X. Tap a square to play!' : 'Player X starts. Tap a square!';
  }

  function winnerOf(b) {
    for (var i = 0; i < WINS.length; i++) {
      var w = WINS[i];
      if (b[w[0]] !== '' && b[w[0]] === b[w[1]] && b[w[1]] === b[w[2]]) return { player: b[w[0]], line: w };
    }
    return null;
  }

  function isFull(b) {
    for (var i = 0; i < 9; i++) if (b[i] === '') return false;
    return true;
  }

  function render() {
    var win = winnerOf(board);
    for (var i = 0; i < 9; i++) {
      var v = board[i];
      var cls = 'cell';
      if (v === 'X') cls += ' x';
      else if (v === 'O') cls += ' o';
      if (win && win.line.indexOf(i) !== -1) cls += ' win';
      cells[i].className = cls;
      cells[i].textContent = v;
    }
    xWinsEl.textContent = String(xWins);
    oWinsEl.textContent = String(oWins);
    drawsEl.textContent = String(draws);
  }

  function updateTurn() {
    if (over) return;
    turnEl.textContent = turn + ' to move';
  }

  function endGame(result) {
    over = true;
    if (result === 'draw') {
      draws += 1;
      turnEl.textContent = 'Draw!';
      msgEl.textContent = '🤝 It is a draw! Tap NEW GAME to play again.';
    } else {
      if (result === 'X') xWins += 1; else oWins += 1;
      turnEl.textContent = result + ' wins!';
      if (vsCpu) {
        msgEl.textContent = result === 'X' ? '🎉 You beat the computer!' : '🤖 Computer wins! Try again!';
      } else {
        msgEl.textContent = '🎉 Player ' + result + ' wins! Tap NEW GAME for a rematch.';
      }
    }
    render();
  }

  function afterMove() {
    var win = winnerOf(board);
    if (win) { endGame(win.player); return; }
    if (isFull(board)) { endGame('draw'); return; }
    turn = turn === 'X' ? 'O' : 'X';
    render();
    updateTurn();
    if (vsCpu && turn === 'O' && !over) {
      busy = true;
      turnEl.textContent = 'Computer thinking...';
      setTimeout(function() {
        var mv = bestMove();
        if (mv !== -1) board[mv] = 'O';
        busy = false;
        afterMove();
      }, 450);
    }
  }

  function onCell(idx) {
    if (over || busy) return;
    if (board[idx] !== '') return;
    if (vsCpu && turn !== 'X') return;
    board[idx] = turn;
    afterMove();
  }

  function minimax(b, player) {
    var win = winnerOf(b);
    if (win) return win.player === 'O' ? 10 : -10;
    if (isFull(b)) return 0;
    var best = player === 'O' ? -100 : 100;
    for (var i = 0; i < 9; i++) {
      if (b[i] === '') {
        b[i] = player;
        var s = minimax(b, player === 'O' ? 'X' : 'O');
        b[i] = '';
        if (player === 'O') { if (s > best) best = s; }
        else { if (s < best) best = s; }
      }
    }
    return best;
  }

  function bestMove() {
    var bestScore = -100, bestIdx = -1;
    var order = [4, 0, 2, 6, 8, 1, 3, 5, 7];
    for (var k = 0; k < order.length; k++) {
      var i = order[k];
      if (board[i] === '') {
        board[i] = 'O';
        var s = minimax(board, 'X');
        board[i] = '';
        if (s > bestScore) { bestScore = s; bestIdx = i; }
      }
    }
    return bestIdx;
  }

  cpuBtn.addEventListener('click', function() {
    if (vsCpu) return;
    vsCpu = true;
    cpuBtn.classList.add('active');
    pvpBtn.classList.remove('active');
    reset();
  });
  pvpBtn.addEventListener('click', function() {
    if (!vsCpu) return;
    vsCpu = false;
    pvpBtn.classList.add('active');
    cpuBtn.classList.remove('active');
    reset();
  });
  restartBtn.addEventListener('click', function(e) { e.preventDefault(); reset(); });

  vsCpu = true;
  buildCells();
  reset();
})();
</script>
</body>
</html>`;

export default {
    name: 'tictactoe',
    aliases: ['ttt', 'xoxo'],
    desc: 'Play Tic-Tac-Toe vs computer or a friend',
    category: 'games',
    ownerOnly: false,

    async run({ sock, jid, m }) {
        await sendHtmlRich(sock, jid, m, GAME_HTML, '❌⭕ Tic-Tac-Toe');
    },
};
