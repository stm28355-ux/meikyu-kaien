// 時間を早送りするボット：人の1日の遊び方をまねて、何日分かを計算する（画面なし・数秒）
// node tools/bot.mjs [--days 4] [--sessions 4] [--ad 25] [--open 120] [--act 25] [--seed 1] [--quiet]
// 遊び方：決まった時刻にタブを開き、召喚して、道をのばし、魔物を置き、宣伝を始め、ときどき組み直し、閉じる
import * as S from '../src/core/sim.js';
import {
  MONSTERS, MONSTER_IDS, MAX_RANK, gachaPrice, STAR_PCT, REACH, FAME_STEPS, STANCE_IDS, stanceOpen, HEROES,
} from '../src/core/data.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const DAYS = arg('--days', 4);
const SESSIONS = arg('--sessions', 4);
const AD = arg('--ad', 25);
const OPEN = arg('--open', 120); // 宣伝のあと、タブを開いたままにする分
const ACT = arg('--act', 25);    // 開いている間、何分ごとに組み直すか
const SEED = arg('--seed', 1);
const quiet = process.argv.includes('--quiet');

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const START = Date.UTC(2026, 11, 17, 0, 0, 0); // 日本時間の 9:00
const TIMES = [0, 3.5, 6, 11].slice(0, SESSIONS).map((h) => h * HOUR); // 9:00・12:30・15:00・20:00

// 目ざす道：入口から右・左と折り返す（あいだに1行の岩。魔物を置くと上下の道に届く）
function targetPath(s) {
  const pts = [];
  const w = s.w, h = s.h;
  const E = S.entryCell(s), T = S.throneCell(s);
  let x = 1, y = h - 1;
  pts.push([x, y]);
  y--; pts.push([x, y]);
  let dir = 1;
  while (y > 1) {
    const to = dir > 0 ? w - 2 : 1;
    while (x !== to) { x += dir; pts.push([x, y]); }
    if (y - 2 < 0) break;
    pts.push([x, y - 1]); pts.push([x, y - 2]); y -= 2; dir = -dir;
  }
  // 魔王の部屋の前へ
  while (x < w - 2) { x++; pts.push([x, y]); }
  while (y > 0) { y--; pts.push([x, y]); }
  const set = new Set(pts.map(([a, b]) => b * w + a));
  set.add(E); set.add(T);
  return set;
}

function power(it) { const M = MONSTERS[it.k]; return (M.pow * STAR_PCT[it.r - 1] * 10) / M.every; }

function coverScore(s, k, c) {
  const mx = c % s.w, my = Math.floor(c / s.w);
  let n = 0;
  for (const [dx, dy] of REACH[MONSTERS[k].reach].cells) {
    const x = mx + dx, y = my + dy;
    if (x >= 0 && y >= 0 && x < s.w && y < s.h && s.floor[y * s.w + x]) n++;
  }
  return n;
}

function build(s) {
  S.openBag(s);
  if (S.shoutReady(s)) S.shout(s);
  // レベル：置いている魔物のうち、魔力の 1/4 までで上がる物は先に上げる
  for (let g = 0; g < 400; g++) {
    const kinds = [...new Set(s.mons.filter(Boolean).map((it) => it.k))].filter((k) => s.dex[k].lv < 30);
    kinds.sort((a, b) => S.levelCost(s, a) - S.levelCost(s, b));
    if (!kinds.length || S.levelCost(s, kinds[0]) > s.magic / 4) break;
    S.levelUp(s, kinds[0]);
  }
  // 召喚：札は全部。魔力は道の分を残して10回ずつ
  while (s.tickets >= 10) S.gacha(s, 'ticket10');
  while (s.tickets > 0) S.gacha(s, 'ticket');
  const target = targetPath(s);
  const missing = [...target].filter((c) => !s.floor[c]).length;
  const reserve = missing * (S.nextDigCost(s) + 10);
  while (s.magic - reserve >= gachaPrice(s.rank, true)) S.gacha(s, 'ten');
  while (s.magic - reserve >= gachaPrice(s.rank) * 3) S.gacha(s, 'one');
  // 道：目ざす道を掘り、ほかを埋める
  for (let g = 0; g < 400; g++) {
    let did = false;
    for (const c of target) if (!s.floor[c] && S.canDig(s, c) && S.dig(s, c)) did = true;
    for (let c = 0; c < s.w * s.h; c++) if (s.floor[c] && !target.has(c) && !s.mons[c] && !S.fillBlock(s, c)) { S.fill(s, c); did = true; }
    if (!did) break;
  }
  // 重ねる
  for (const k of MONSTER_IDS) for (let r = 1; r < MAX_RANK; r++) while (S.canMerge(s, k, r)) S.merge(s, k, r);
  // 置く：強い物から、届く床がいちばん多いマスへ。空きがなければ弱い物と入れ替え
  s.inv.sort((a, b) => power(b) - power(a));
  for (let guard = 0; guard < 300 && s.inv.length; guard++) {
    const it = s.inv[0];
    let best = -1, bs = 0;
    for (let c = 0; c < s.w * s.h; c++) {
      if (s.mons[c] || !S.canPut(s, it.k, c)) continue;
      const sc = coverScore(s, it.k, c) * (s.floor[c] ? 0.9 : 1);
      if (sc > bs) { bs = sc; best = c; }
    }
    if (best >= 0 && bs >= 2 && S.placedCount(s) < S.capOf(s)) { S.place(s, 0, best); continue; }
    // 弱い物と入れ替え
    let weak = -1;
    for (let c = 0; c < s.w * s.h; c++) if (s.mons[c] && (weak < 0 || power(s.mons[c]) < power(s.mons[weak]))) weak = c;
    if (weak >= 0 && power(s.mons[weak]) < power(it) && S.canPut(s, it.k, weak)) { S.place(s, 0, weak); s.inv.sort((a, b) => power(b) - power(a)); continue; }
    break;
  }
  // あまり：置いている魔物がみんな★3なら、手持ちの同じ魔物を食べさせる
  for (const k of new Set(s.mons.filter(Boolean).map((it) => it.k))) {
    if (s.mons.some((it) => it && it.k === k && it.r < MAX_RANK)) continue;
    for (let r = 1; r <= MAX_RANK; r++) while (S.canFeed(s, k, r)) S.feed(s, k, r);
  }
  // 作戦：次の一団の見込みがいちばん大きい作戦
  let bestSt = null, bestV = -1;
  const types = [...new Set(S.nextLineup(s).map((m) => m.type))];
  for (const id of [null, ...STANCE_IDS.filter((x) => stanceOpen(x, s.rank))]) {
    s.stance = id;
    const v = types.reduce((a, ty) => a + S.traceHero(s, ty, { rule: HEROES[ty].route === 'follow' ? 'straight' : null }).total, 0);
    if (v > bestV) { bestV = v; bestSt = id; }
  }
  s.stance = bestSt;
  // レベル：置いている魔物のうち安い順に
  for (let g = 0; g < 200; g++) {
    const kinds = [...new Set(s.mons.filter(Boolean).map((it) => it.k))];
    kinds.sort((a, b) => S.levelCost(s, a) - S.levelCost(s, b));
    if (!kinds.length || s.magic < S.levelCost(s, kinds[0]) + gachaPrice(s.rank)) break;
    S.levelUp(s, kinds[0]);
  }
}

const s = S.newGame(START, SEED);
let t = START;
const rows = [];
for (let day = 0; day < DAYS; day++) {
  for (const at of TIMES) {
    const open = START + day * DAY + at;
    if (open > t) { S.catchUpClosed(s, open); t = open; }
    build(s);
    S.startAd(s, t, AD);
    const end = t + (AD + OPEN) * MIN;
    while (t < end) {
      t = Math.min(end, t + ACT * MIN);
      S.advance(s, t);
      build(s);
      if (process.argv.includes('--trace')) {
        const tr = S.traceHero(s, 'fighter');
        console.log(`${day + 1}日 ${((t - START - day * DAY) / HOUR + 9).toFixed(1)}時 評判${s.rank} 名声${s.fame} 置いた${S.placedCount(s)}/${S.capOf(s)} 図鑑${Object.keys(s.dex).length} 召喚${s.pulls} Lv${Math.max(...Object.values(s.dex).map((d) => d.lv))} 道${tr.cells.length} 見込み${tr.total}/元気${S.heroHp('fighter', s.rank)} 連鎖${tr.maxCombo} 驚き${tr.hits}回 魔力${s.magic}`);
      }
      if (s.ad.done && t < START + day * DAY + at + AD * MIN + 1) S.startAd(s, t, AD);
    }
  }
  const tr = S.traceHero(s, 'fighter');
  const hp = S.heroHp('fighter', s.rank);
  const mons = s.mons.filter(Boolean);
  rows.push({
    日: day + 1, 評判: s.rank, 図鑑: Object.keys(s.dex).length, 置いた: mons.length,
    '★2+': mons.filter((m) => m.r > 1).length, 平均Lv: (Object.values(s.dex).reduce((a, d) => a + d.lv, 0) / Object.keys(s.dex).length).toFixed(1),
    床: S.floorCount(s), 道: tr.cells.length, 見込み: tr.total, 元気: hp,
    一団: s.stats.parties, 目を回した: s.stats.dizzy, '率%': Math.round((s.stats.dizzy / Math.max(1, s.stats.heroes)) * 100),
    魔力合計: s.stats.magicTotal, 大物: s.stats.bosses, 最大連鎖: s.stats.maxCombo, 召喚: s.pulls, 作戦: s.stance || '-',
  });
}
if (!quiet) console.table(rows);
else console.log(JSON.stringify(rows.at(-1)));
void FAME_STEPS;
