import { Chess } from 'chess.js';
import { getPluginSessionKey } from '../lib/plugin-session.js';

const games = new Map();
const STARTS = {
  car: '🏎️ *HIGHWAY RUSH*\nUse: left / right / straight\nAvoid the 🚧 obstacles. 3 lanes.',
  chess: '♟️ *CHESS*\nYou play White; Zero plays Black.\nSend a move in algebraic notation, e.g. `e4`, `Nf3`, `O-O`. You can also send `e2e4`. ',
  dino: '🦖 *DINO RUN*\nUse: jump / run\nJump over obstacles and keep your score going.',
  flappy: '🐤 *FLAPPY BIRD*\nUse: flap / wait\nKeep the bird inside the safe gap.',
  jet: '🚀 *JET SHOOTER*\nUse: left / right / shoot\nDestroy enemies and avoid collisions. You have 3 lives.'
};
const HELP = '🎮 *ZERO MD GAMES*\n\n🏎️ `.car` — Highway Rush\n♟️ `.chess` — Chess vs bot\n🦖 `.dino` — Dino Run\n🐤 `.flappy` — Flappy Bird\n🚀 `.jet` — Jet Shooter\n\nType `quit` to leave a game.';
const key = ctx => getPluginSessionKey(ctx);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const clean = s => String(s || '').trim().toLowerCase();

function chessBoard(chess) {
  const board = chess.board();
  const glyph = { wk:'♔', wq:'♕', wr:'♖', wb:'♗', wn:'♘', wp:'♙', bk:'♚', bq:'♛', br:'♜', bb:'♝', bn:'♞', bp:'♟' };
  const rows = board.map((row, ri) => (8-ri)+'  '+row.map(p => p ? glyph[p.color+p.type] : '·').join(' '));
  return rows.join('\n')+'\n   a b c d e f g h';
}
function chessStatus(chess) {
  if (chess.isCheckmate()) return chess.turn()==='w' ? 'Checkmate — Zero wins.' : 'Checkmate — you win!';
  if (chess.isStalemate()) return 'Draw by stalemate.';
  if (chess.isThreefoldRepetition()) return 'Draw by threefold repetition.';
  if (chess.isInsufficientMaterial()) return 'Draw — insufficient material.';
  if (chess.isDraw()) return 'Game drawn.';
  return chess.isCheck() ? '⚠️ Check!' : '';
}
function startGame(ctx, type) {
  const id=key(ctx);
  if (type==='chess') {
    const chess=new Chess();
    games.set(id,{type,chess,at:Date.now()});
    return ctx.reply(STARTS.chess+'\n\n'+chessBoard(chess)+'\n\nYour move (White).');
  }
  if (type==='car') games.set(id,{type,lane:1,score:0,turn:0,at:Date.now()});
  if (type==='dino') games.set(id,{type,score:0,turn:0,at:Date.now()});
  if (type==='flappy') games.set(id,{type,height:3,score:0,turn:0,at:Date.now()});
  if (type==='jet') games.set(id,{type,lane:1,score:0,lives:3,turn:0,at:Date.now()});
  return ctx.reply(STARTS[type]+'\n\n'+(type==='car'?'⬅️ LEFT   🏎️ CENTER   RIGHT ➡️':'')+'\nGame started! Send your first move.');
}
async function playChess(ctx,s,text) {
  const input=text.replace(/^move\s+/,'').trim();
  try {
    const coordinate=input.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
    const userMove=coordinate
      ? s.chess.move({from:coordinate[1].toLowerCase(),to:coordinate[2].toLowerCase(),promotion:(coordinate[3]||'q').toLowerCase()})
      : s.chess.move(input);
    if (!userMove) throw new Error('Invalid move');
  } catch {
    await ctx.reply('❌ Invalid chess move. Try a legal move such as `e4`, `Nf3` or `e2e4`.\n\n'+chessBoard(s.chess));
    return true;
  }
  let status=chessStatus(s.chess);
  if (status) { games.delete(key(ctx)); return ctx.reply('♟️ *CHESS FINISHED*\n'+status+'\n\n'+chessBoard(s.chess)); }
  const botMoves=s.chess.moves();
  if (botMoves.length) s.chess.move(pick(botMoves));
  status=chessStatus(s.chess);
  if (status) games.delete(key(ctx));
  await ctx.reply('♟️ *CHESS*\n'+(status||'Your turn (White).')+'\n\n'+chessBoard(s.chess));
  return true;
}
async function play(ctx,s,text) {
  const t=clean(text);
  s.at=Date.now();
  if (t==='quit'||t==='exit'||t==='stop') { games.delete(key(ctx)); await ctx.reply('🎮 Game ended. Use `.games` to choose another game.'); return true; }
  if (s.type==='chess') return playChess(ctx,s,t);
  if (s.type==='car') {
    if (!['left','l','right','r','straight','center','c'].includes(t)) { await ctx.reply('🏎️ Send `left`, `right` or `straight`.'); return true; }
    s.lane=['left','l'].includes(t)?0:['right','r'].includes(t)?2:1;
    const obstacle=Math.floor(Math.random()*3); s.turn++;
    if (s.lane===obstacle) { games.delete(key(ctx)); await ctx.reply('💥 *CRASH!*\n🏁 Score: '+s.score+'\nTurns survived: '+(s.turn-1)+'\nUse `.car` to race again.'); return true; }
    s.score+=10+Math.floor(s.turn/3)*2;
    const road=['⬜','⬜','⬜']; road[obstacle]='🚧'; road[s.lane]='🏎️';
    await ctx.reply('🏎️ *HIGHWAY RUSH*\n'+road.join('  ')+'\nScore: *'+s.score+'*\nTurn: '+s.turn+'\nNext: left / right / straight');
    return true;
  }
  if (s.type==='dino') {
    if (!['jump','run','j','r'].includes(t)) { await ctx.reply('🦖 Send `jump` or `run`.'); return true; }
    s.turn++; const obstacle=Math.random()<0.38;
    const jumped=['jump','j'].includes(t);
    if (obstacle&&!jumped) { games.delete(key(ctx)); await ctx.reply('🌵 *DINO GAME OVER!*\nScore: '+s.score+'\nTurns: '+(s.turn-1)+'\nUse `.dino` to restart.'); return true; }
    s.score+=10;
    await ctx.reply('🦖 '+(obstacle?'✨ Perfect jump!':'🏃 Clear path!')+'\nScore: *'+s.score+'*\nNext: jump / run');
    return true;
  }
  if (s.type==='flappy') {
    if (!['flap','tap','wait','f','w'].includes(t)) { await ctx.reply('🐤 Send `flap` or `wait`.'); return true; }
    s.turn++; s.height += ['flap','tap','f'].includes(t)?-1:1;
    const gap=Math.floor(Math.random()*5)+1;
    if (s.height<1||s.height>5||Math.abs(s.height-gap)>2) { games.delete(key(ctx)); await ctx.reply('🐤 *FLAPPY BIRD OVER!*\nScore: '+s.score+'\nUse `.flappy` to try again.'); return true; }
    s.score++;
    await ctx.reply('🐤 *FLAPPY BIRD*\nAltitude: '+s.height+'/5  |  Gap: '+gap+'\nScore: *'+s.score+'*\nNext: flap / wait');
    return true;
  }
  if (s.type==='jet') {
    if (!['left','l','right','r','shoot','s'].includes(t)) { await ctx.reply('🚀 Send `left`, `right` or `shoot`.'); return true; }
    const enemy=Math.floor(Math.random()*3); s.turn++;
    if (['left','l'].includes(t)) s.lane=Math.max(0,s.lane-1);
    else if (['right','r'].includes(t)) s.lane=Math.min(2,s.lane+1);
    const shot=['shoot','s'].includes(t)&&s.lane===enemy;
    if (shot) s.score+=15;
    else if (s.lane===enemy) s.lives--;
    if (s.lives<=0) { games.delete(key(ctx)); await ctx.reply('💥 *JET DESTROYED!*\nScore: '+s.score+'\nUse `.jet` to restart.'); return true; }
    await ctx.reply('🚀 *JET SHOOTER*\nEnemy lane: '+(enemy+1)+' | Your lane: '+(s.lane+1)+'\n'+(shot?'🎯 Enemy destroyed!':s.lane===enemy?'💥 Hit!':'✨ Clear!')+'\nScore: *'+s.score+'* | Lives: '+s.lives+'\nNext: left / right / shoot');
    return true;
  }
  return false;
}
export default {
  name:'games',
  aliases:['car','highway','rush','chess','dino','flappy','flappybird','jet','jetgame'],
  desc:'Play all five SHAVIYA-XMD games in WhatsApp chat',
  category:'games',
  ownerOnly:false,
  async run(ctx) {
    const command=String(ctx.command||'games').toLowerCase();
    if (command==='games') return ctx.reply(HELP);
    const type=({highway:'car',rush:'car',flappybird:'flappy',jetgame:'jet'})[command]||command;
    if (!STARTS[type]) return ctx.reply(HELP);
    return startGame(ctx,type);
  },
  async onMessage(ctx) {
    const s=games.get(key(ctx));
    if (!s) return false;
    if (Date.now()-(s.at||Date.now())>30*60*1000) { games.delete(key(ctx)); await ctx.reply('⌛ Game expired. Use `.games` to start again.'); return true; }
    return play(ctx,s,String(ctx.text||''));
  }
};