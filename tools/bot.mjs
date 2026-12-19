// 時間を早送りするボット：人の1日の遊び方をまねて、何日分かを計算する（画面なし・数秒）
// node tools/bot.mjs [--days 4] [--sessions 4] [--ad 25] [--open 120] [--act 25] [--seed 1] [--quiet] [--spread]
// 遊び方：決まった時刻にタブを開き、召喚して、道をのばし、魔物を置き、宣伝を始め、ときどき組み直し、閉じる
// 置き方：ふつうは「固めて足止め」（人のまね：入口の近くの一続きの道に、届く所を重ねて置く）。--spread で長い道に散らす
// 倍 = 冒険者が道を最後まで歩いたときの驚きの合計 ÷ 元気（1 を下回ると魔王の部屋まで来る）。冒険者の元気はこれで合わせる
import * as S from '../src/core/sim.js';
import {
  MONSTERS, MONSTER_IDS, MAX_RANK, STAR_PCT, REACH, FAME_STEPS, STANCE_IDS, stanceOpen, HEROES, BOSS_HP, HP_PCT,
} from '../src/core/data.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const DAYS = arg('--days', 4);
const SESSIONS = arg('--sessions', 4);
const AD = arg('--ad', 25);
const OPEN = arg('--open', 120); // 宣伝のあと、タブを開いたままにする分
const ACT = arg('--act', 25);    // 開いている間、何分ごとに組み直すか
const SEED = arg('--seed', 1);
const quiet = process.argv.includes('--quiet');
const SPREAD = process.argv.includes('--spread');
const JSON_OUT = process.argv.includes('--json');
// --hp 100,200,... で冒険者の元気の表を試す（釣り合いを合わせるとき）
const hpArg = process.argv.indexOf('--hp');
if (hpArg > 0) HP_PCT.splice(0, HP_PCT.length, ...process.argv[hpArg + 1].split(',').map(Number));
const ZONE_FROM = 4, ZONE_LEN = arg('--zone', 10); // 固める所：入口から4マスめから（人は通り道の床の上にも並べる）
const FLOOR_W = arg('--floorw', 1.1);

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

// 並べる順の強さ。固めるときは、足止め（はまる・ねばねば・ふらふら）・好物・おうえんの多い物を先に（人のまね）
let cur = null;
function power(it) {
  const M = MONSTERS[it.k];
  const base = (M.pow * STAR_PCT[it.r - 1] * 10) / M.every;
  if (SPREAD) return base;
  const lv = cur ? S.monPower(cur, it.k, it.r) / Math.max(1, Math.floor((M.pow * STAR_PCT[it.r - 1]) / 100)) : 1;
  const hold = ['stuck', 'sticky', 'spun'].includes(M.applies) ? 1.6 : M.applies ? 1.2 : 1;
  return base * lv * hold * (1 + 0.3 * M.likes.length) * (M.cheer ? 2.5 : 1);
}

function coverScore(s, k, c, zone) {
  const mx = c % s.w, my = Math.floor(c / s.w);
  let n = 0;
  for (const [dx, dy] of REACH[MONSTERS[k].reach].cells) {
    const x = mx + dx, y = my + dy;
    if (x >= 0 && y >= 0 && x < s.w && y < s.h && s.floor[y * s.w + x] && (!zone || zone.has(y * s.w + x))) n++;
  }
  return n;
}

function build(s) {
  cur = s;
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
  while (s.magic - reserve >= S.gachaCost(s, true)) S.gacha(s, 'ten');
  while (s.magic - reserve >= S.gachaCost(s) * 3) S.gacha(s, 'one');
  // 道：目ざす道を掘り、ほかを埋める
  for (let g = 0; g < 400; g++) {
    let did = false;
    for (const c of target) if (!s.floor[c] && S.canDig(s, c) && S.dig(s, c)) did = true;
    for (let c = 0; c < s.w * s.h; c++) if (s.floor[c] && !target.has(c) && !s.mons[c] && !S.fillBlock(s, c)) { S.fill(s, c); did = true; }
    if (!did) break;
  }
  // 重ねる
  for (const k of MONSTER_IDS) for (let r = 1; r < MAX_RANK; r++) while (S.canMerge(s, k, r)) S.merge(s, k, r);
  // 置く：強い物から、届く床がいちばん多いマスへ（固めるときは、固める所の床だけ数える）。空きがなければ弱い物と入れ替え
  const zone = SPREAD ? null : new Set([...target].slice(ZONE_FROM, ZONE_FROM + ZONE_LEN));
  s.inv.sort((a, b) => power(b) - power(a));
  for (let guard = 0; guard < 300 && s.inv.length; guard++) {
    const it = s.inv[0];
    let best = -1, bs = 0;
    for (let c = 0; c < s.w * s.h; c++) {
      if (s.mons[c] || !S.canPut(s, it.k, c)) continue;
      const sc = coverScore(s, it.k, c, zone) * (s.floor[c] ? (SPREAD ? 0.9 : FLOOR_W) : 1);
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
  // 作戦：次に組み直すまでの10組を、何割驚かせられるか（元気まで）がいちばん大きい作戦。
  // 評判の重さで数える（大物は10、まだ当たりが残っていれば +20）
  let bestSt = null, bestV = -1;
  const reward = S.nextReward(s) ? 20 : 0;
  const parties = Array.from({ length: 10 }, (_, i) => S.lineup(s.partyNo + i, s.rank));
  for (const id of [null, ...STANCE_IDS.filter((x) => stanceOpen(x, s.rank))]) {
    s.stance = id;
    const memo = new Map();
    let v = 0;
    for (const lineup of parties) for (const m of lineup) {
      const key = m.type + (m.boss ? '*' : '');
      if (!memo.has(key)) memo.set(key, S.traceHero(s, m.type, { rule: HEROES[m.type].route === 'follow' ? 'straight' : null, boss: m.boss }).total);
      v += Math.min(1, memo.get(key) / m.hp) * (m.boss ? 10 + reward : 1);
    }
    if (v > bestV + 1e-9) { bestV = v; bestSt = id; }
  }
  s.stance = bestSt;
  // レベル：置いている魔物のうち安い順に
  for (let g = 0; g < 200; g++) {
    const kinds = [...new Set(s.mons.filter(Boolean).map((it) => it.k))];
    kinds.sort((a, b) => S.levelCost(s, a) - S.levelCost(s, b));
    if (!kinds.length || s.magic < S.levelCost(s, kinds[0]) + S.gachaCost(s)) break;
    S.levelUp(s, kinds[0]);
  }
}

const s = S.newGame(START, SEED);
let t = START;
const rows = [];
// 来るようになった冒険者みんなの「倍」（道を最後まで歩いた驚き ÷ 元気）。大物は大物の元気で割る
function ratios(s) {
  const xs = [], bs = [], bb = [];
  const keep = s.stance;
  for (const ty of S.heroTypes(s.rank)) {
    const hp = S.heroHp(ty, s.rank);
    xs.push(S.traceHero(s, ty, {}).total / hp);
    bs.push(S.traceHero(s, ty, { boss: true }).total / (hp * BOSS_HP));
    if (stanceOpen('boss', s.rank)) { s.stance = 'boss'; bb.push(S.traceHero(s, ty, { boss: true }).total / (hp * BOSS_HP)); s.stance = keep; }
  }
  const gm = (a) => Math.exp(a.reduce((x, y) => x + Math.log(Math.max(1e-6, y)), 0) / a.length); // 種類のあいだは掛け算の平均（道の長い盗賊に引っぱられない）
  return { avg: gm(xs), min: Math.min(...xs), boss: gm(bs), bossAim: bb.length ? gm(bb) : 0, bossAimMin: bb.length ? Math.min(...bb) : 0 };
}
let prev = { heroes: 0, dizzy: 0, pulls: 0 };
const byRank = {};
function record(s, t) {
  const r = ratios(s);
  const e = byRank[s.rank] || (byRank[s.rank] = { 評判: s.rank, 着いた日: +((t - START) / DAY + 1).toFixed(1), 直後の倍: r.avg.toFixed(1), '直後(最小)': r.min.toFixed(1), 直後の大物: r.boss.toFixed(1), 召喚: s.pulls });
  e['上がる前の倍'] = r.avg.toFixed(1); e['前(最小)'] = r.min.toFixed(1); e['前の大物'] = r.boss.toFixed(1);
  e['大物ねらいの大物'] = r.bossAim.toFixed(1); e['同(最小)'] = r.bossAimMin.toFixed(1);
  e['置いたLv'] = (s.mons.filter(Boolean).reduce((a, m) => a + s.dex[m.k].lv, 0) / Math.max(1, S.placedCount(s))).toFixed(1);
  e['召喚の値段'] = S.gachaCost(s);
}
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
      record(s, t);
      if (process.argv.includes('--trace')) {
        const tr = S.traceHero(s, 'fighter');
        console.log(`${day + 1}日 ${((t - START - day * DAY) / HOUR + 9).toFixed(1)}時 評判${s.rank} 名声${s.fame} 置いた${S.placedCount(s)}/${S.capOf(s)} 図鑑${Object.keys(s.dex).length} 召喚${s.pulls} Lv${Math.max(...Object.values(s.dex).map((d) => d.lv))} 道${tr.cells.length} 見込み${tr.total}/元気${S.heroHp('fighter', s.rank)} 連鎖${tr.maxCombo} 驚き${tr.hits}回 魔力${s.magic}`);
      }
      if (s.ad.done && t < START + day * DAY + at + AD * MIN + 1) S.startAd(s, t, AD);
    }
  }
  const hp = S.heroHp('fighter', s.rank);
  const mons = s.mons.filter(Boolean);
  const rt = ratios(s);
  const placedLv = mons.map((m) => s.dex[m.k].lv);
  rows.push({
    日: day + 1, 評判: s.rank, 図鑑: Object.keys(s.dex).length, 置いた: mons.length,
    '★2+': mons.filter((m) => m.r > 1).length, 置いたLv: (placedLv.reduce((a, b) => a + b, 0) / Math.max(1, placedLv.length)).toFixed(1),
    剣士の元気: hp, 倍: rt.avg.toFixed(1), '倍(最小)': rt.min.toFixed(1), '大物の倍': rt.boss.toFixed(1),
    'その日の率%': Math.round(((s.stats.dizzy - prev.dizzy) / Math.max(1, s.stats.heroes - prev.heroes)) * 100),
    大物: s.stats.bosses, 最大連鎖: s.stats.maxCombo, 'その日の召喚': s.pulls - prev.pulls, 召喚: s.pulls, 召喚の値段: S.gachaCost(s), 魔力: s.magic, 作戦: s.stance || '-',
  });
  prev = { heroes: s.stats.heroes, dizzy: s.stats.dizzy, pulls: s.pulls };
}
if (JSON_OUT) console.log(JSON.stringify({ rows, byRank: Object.values(byRank) }));
else if (!quiet) { console.table(rows); console.table(Object.values(byRank)); }
else console.log(JSON.stringify(rows.at(-1)));
void FAME_STEPS;
