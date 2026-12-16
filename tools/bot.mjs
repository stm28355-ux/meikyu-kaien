// 時間を早送りするボット：人の1日の遊び方をまねて、何日分かを計算する（画面なし・数秒）
// node tools/bot.mjs [--days 14] [--sessions 4] [--ad 25] [--open 120] [--quiet]
// 遊び方：決まった時刻にタブを開き、魔力を使って組み、宣伝を始め、しばらく開いたまま、閉じる
import {
  newGame, advance, catchUpClosed, dig, canDig, nextDigCost, buy, place, merge, canMerge, startAd, roomsDug,
} from '../src/core/sim.js';
import { PIECES, PIECE_IDS, MAX_RANK } from '../src/core/data.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const DAYS = arg('--days', 14);
const SESSIONS = arg('--sessions', 4);
const AD = arg('--ad', 25);
const OPEN = arg('--open', 120); // 宣伝のあと、タブを開いたままにする分
const quiet = process.argv.includes('--quiet');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 17, 0, 0, 0); // 日本時間の 9:00
const TIMES = [0, 3.5, 6, 11].slice(0, SESSIONS).map((h) => h * HOUR); // 9:00・12:30・15:00・20:00

// 組み方（ボットの考え）：掘れるなら掘り、空いた部屋に置き、3つそろえば重ねる
function build(s) {
  for (let guard = 0; guard < 200; guard++) {
    for (const k of PIECE_IDS) for (let r = 1; r < MAX_RANK; r++) while (canMerge(s, k, r)) merge(s, k, r);
    const empty = s.grid.findIndex((c) => c && !c.p);
    if (empty >= 0 && s.inv.length) { place(s, s.inv.length - 1, empty); continue; }
    // 弱い物を強い物に差し替える
    const weakest = s.grid.reduce((best, c, i) => (c?.p && (best < 0 || c.p.r < s.grid[best].p.r) ? i : best), -1);
    const strongInv = s.inv.findIndex((it) => weakest >= 0 && it.r > s.grid[weakest].p.r);
    if (strongInv >= 0) { place(s, strongInv, weakest); continue; }
    const cost = nextDigCost(s);
    const target = s.grid.findIndex((c, i) => !c && canDig(s, i));
    if (target >= 0 && s.magic >= cost && empty < 0) { dig(s, target); continue; }
    // 同じ物をそろえて重ねる：いちばん多い物をもう1つ
    const counts = {};
    for (const it of s.inv) counts[`${it.k}:${it.r}`] = (counts[`${it.k}:${it.r}`] || 0) + 1;
    const k = PIECE_IDS[(s.partyNo + guard) % PIECE_IDS.length];
    if (s.magic >= PIECES[k].price * 3 + (target >= 0 ? cost : 0)) { buy(s, k); continue; }
    break;
  }
}

const s = newGame(START);
const rows = [];
let t = START;
for (let d = 0; d < DAYS; d++) {
  const day0 = { ...s.stats, magic: s.magic };
  let awayParties = 0;
  for (const off of TIMES) {
    const open = START + d * DAY + off;
    const sum = catchUpClosed(s, open);
    if (sum) awayParties += sum.parties;
    build(s);
    startAd(s, open, AD);
    advance(s, open + AD * MIN);
    build(s);
    advance(s, open + AD * MIN + OPEN * MIN);
    t = open + AD * MIN + OPEN * MIN;
  }
  const ranks = [0, 0, 0];
  for (const c of s.grid) if (c?.p) ranks[c.p.r - 1]++;
  rows.push({
    day: d + 1,
    parties: s.stats.parties - day0.parties,
    away: awayParties,
    dizzy: s.stats.dizzy - day0.dizzy,
    throne: s.stats.throne - day0.throne,
    magic: s.stats.magicTotal - day0.magicTotal,
    rooms: roomsDug(s),
    pieces: ranks.join('/'),
    chain: s.stats.maxChain,
    bosses: s.stats.bosses,
  });
}
if (!quiet) {
  console.log(`${DAYS}日・1日${SESSIONS}回（宣伝${AD}分＋開いたまま${OPEN}分）`);
  console.log('日\t一団\t(留守)\t目を回す\t魔王の部屋\t魔力\t部屋\t段1/2/3\t最大連鎖\t大物');
  for (const r of rows) console.log([r.day, r.parties, r.away, r.dizzy, r.throne, r.magic, r.rooms, r.pieces, r.chain, r.bosses].join('\t'));
}
export { rows };
