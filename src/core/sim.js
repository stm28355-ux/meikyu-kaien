// 心臓部：1刻みの計算。運（乱数）を使わないので、まとめて計算しても見ていた時と同じになる。
// 画面に関わる物（DOM・時計）はここに入れない。テストとボットも同じ関数を使う。
import {
  TICK_MS, MOVE, FALL, ENTER_GAP, DIZZY_WAIT, LEAVE_MOVE, THRONE_WAIT,
  RATE, PARTY_COST, CLOSED_CAP_MS, AD_DEFAULT,
  PIECES, HEROES, COMMANDS, MAX_RANK, MERGE_COUNT,
  THRONE_SURPRISE, CHAIN_STEP, BOSS_EVERY, BOSS_HP, BOSS_BONUS, digCost,
  START_PIECES, UNLOCK_ORDER, START_MAGIC,
} from './data.js';

export const SAVE_VERSION = 1;
const ENTRANCE = -1; // 入口（左下の部屋の下）
const THRONE = -2;   // 魔王の部屋（右上の部屋の上）

// ---- はじまり ----

export function newGame(nowMs) {
  const w = 4, h = 4;
  const grid = Array(w * h).fill(null);
  const room = (x, y, p = null) => { grid[y * w + x] = { p }; };
  // 左の列を上がり、上の行を右へ。落とし穴の下にスライム（連鎖の見本）
  room(0, 3); room(0, 2); room(0, 1); room(0, 0);
  room(1, 0, { k: 'pit', r: 1 }); room(2, 0); room(3, 0);
  room(1, 1, { k: 'slime', r: 1 });
  return {
    v: SAVE_VERSION,
    clockMs: nowMs,
    tick: 0,
    w, h, grid,
    inv: [{ k: 'bat', r: 1 }],
    magic: START_MAGIC,
    unlocked: [...START_PIECES],
    bossLevel: 0,
    meter: PARTY_COST - 30, // 初めの一団はすぐ来る
    partyNo: 0,
    chapter: 0,
    cmd: null,
    adLen: AD_DEFAULT,
    ad: { end: 0, len: 0, done: true },
    party: null,
    stats: { parties: 0, heroes: 0, dizzy: 0, throne: 0, bosses: 0, magicTotal: 0, maxChain: 0, playMs: 0 },
    log: [],
  };
}

// ---- 格子 ----

export const cellXY = (s, c) => [c % s.w, Math.floor(c / s.w)];
export const cellAt = (s, x, y) => (x >= 0 && y >= 0 && x < s.w && y < s.h ? y * s.w + x : -1);
export const entryCell = (w, h) => (h - 1) * w;     // 左下
export const throneCell = (w) => w - 1;              // 右上

// 上・右・左・下の順（分かれ道で同じ値なら、この順に選ぶ）
function neighbors(grid, w, h, c) {
  const x = c % w, y = Math.floor(c / w), out = [];
  if (y > 0 && grid[c - w]) out.push(c - w);
  if (x < w - 1 && grid[c + 1]) out.push(c + 1);
  if (x > 0 && grid[c - 1]) out.push(c - 1);
  if (y < h - 1 && grid[c + w]) out.push(c + w);
  return out;
}

// 部屋どうしのつながりで、ある部屋までの歩く数
export function distances(grid, w, h, from) {
  const d = Array(w * h).fill(-1);
  if (!grid[from]) return d;
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (const n of neighbors(grid, w, h, c)) if (d[n] < 0) { d[n] = d[c] + 1; q.push(n); }
  }
  return d;
}

const copyGrid = (g) => g.map((c) => (c ? { p: c.p ? { k: c.p.k, r: c.p.r } : null } : null));

// ---- 一団の顔ぶれ（運なし：番号で決まる） ----

const CYCLE = [
  ['fighter', 'fighter'],
  ['thief', 'fighter'],
  ['fighter', 'mage'],
  ['priest', 'thief'],
  ['mage', 'priest'],
  ['fighter', 'thief', 'priest'],
  ['thief', 'thief', 'mage'],
  ['fighter', 'priest', 'mage'],
];

// 古い記録に足りない物を足す
export function migrate(s) {
  if (!s.unlocked) s.unlocked = [...START_PIECES];
  if (s.bossLevel === undefined) s.bossLevel = 0;
  return s;
}

export function heroHp(type, chapter, boss, bossLevel = 0) {
  const base = HEROES[type].hp;
  const hp = Math.floor((base * (100 + 25 * chapter)) / 100);
  return boss ? hp * (BOSS_HP + bossLevel) : hp;
}

export const nextLineup = (s, no = s.partyNo) => lineup(no, s.chapter, s.bossLevel);

export function lineup(no, chapter = 0, bossLevel = 0) {
  const types = CYCLE[no % CYCLE.length].slice();
  const boss = no % BOSS_EVERY === BOSS_EVERY - 1;
  const ids = Object.keys(HEROES);
  const extra = Math.min(3, Math.floor(no / 24) + chapter);
  for (let j = 0; j < extra; j++) types.push(ids[(no + j) % ids.length]);
  return types.map((type, i) => ({ type, boss: boss && i === 0, hp: heroHp(type, chapter, boss && i === 0, bossLevel) }));
}

export const partiesToBoss = (no) => (BOSS_EVERY - 1 - (no % BOSS_EVERY));

// ---- 時間 ----

export function rateAt(s, ms, closed) {
  if (closed) return RATE.closed;
  return ms < s.ad.end ? RATE.ad : RATE.open;
}

// 次の刻みから数えて、同じ速さが何刻み続くか（宣伝の終わりで速さが変わる）
function sameRateTicks(s, closed) {
  if (!s.ad.end || s.clockMs + TICK_MS >= s.ad.end) return Infinity;
  // clockMs + k*TICK_MS < ad.end を満たす最大の k
  return Math.ceil((s.ad.end - s.clockMs) / TICK_MS) - 1;
}

// nowMs まで進める。closed なら「閉じている間」の速さ。戻り値は進めた刻み数
export function advance(s, nowMs, { closed = false, fx = null } = {}) {
  const n = Math.floor((nowMs - s.clockMs) / TICK_MS);
  let done = 0;
  while (done < n) {
    // 中に誰もいない間は、気配がたまるまでまとめて飛ばす（1刻みずつと同じ結果になる）
    if (!s.party) {
      const rate = rateAt(s, s.clockMs + TICK_MS, closed);
      const need = Math.ceil((PARTY_COST - s.meter) / rate); // この刻み数めで一団が入る
      const j = Math.min(need - 1, n - done - 1, sameRateTicks(s, closed));
      if (j > 0) {
        s.meter += j * rate;
        s.tick += j;
        s.clockMs += j * TICK_MS;
        if (!closed) s.stats.playMs += j * TICK_MS;
        done += j;
        continue;
      }
    }
    step(s, closed, fx);
    done++;
  }
  return n > 0 ? n : 0;
}

// 1刻み
export function step(s, closed = false, fx = null) {
  s.tick++;
  s.clockMs += TICK_MS;
  if (!closed) s.stats.playMs += TICK_MS;
  if (s.ad.end && !s.ad.done && s.clockMs >= s.ad.end) {
    s.ad.done = true;
    fx?.push({ t: s.tick, kind: 'adEnd' });
  }
  s.meter = Math.min(PARTY_COST, s.meter + rateAt(s, s.clockMs, closed));
  if (!s.party && s.meter >= PARTY_COST) {
    startParty(s, fx);
    s.meter = 0;
  }
  if (s.party) stepParty(s, fx);
}

// 閉じていた間をまとめて進める（12時間で止まる）。戻り値はその間のまとめ
export function catchUpClosed(s, nowMs) {
  const gap = nowMs - s.clockMs;
  if (gap < TICK_MS) return null;
  const before = { ...s.stats, magic: s.magic };
  const capMs = Math.min(gap, CLOSED_CAP_MS);
  advance(s, s.clockMs + capMs, { closed: true });
  // 12時間を超えた分は、勇者が来なかったことにする
  const rest = Math.floor((nowMs - s.clockMs) / TICK_MS) * TICK_MS;
  if (rest > 0) {
    s.clockMs += rest;
    if (s.ad.end && !s.ad.done && s.clockMs >= s.ad.end) s.ad.done = true;
  }
  return {
    awayMs: gap,
    countedMs: capMs,
    parties: s.stats.parties - before.parties,
    dizzy: s.stats.dizzy - before.dizzy,
    magic: s.stats.magicTotal - before.magicTotal,
    maxChain: s.stats.maxChain,
    bosses: s.stats.bosses - before.bosses,
  };
}

// ---- 一団 ----

function startParty(s, fx) {
  const no = s.partyNo++;
  const members = lineup(no, s.chapter, s.bossLevel);
  const live = copyGrid(s.grid);
  const p = {
    no,
    cmd: s.cmd,
    w: s.w, h: s.h,
    live,
    toThrone: distances(live, s.w, s.h, throneCell(s.w)),
    toEntry: distances(live, s.w, s.h, entryCell(s.w, s.h)),
    queue: members,
    spawnIn: 0,
    heroes: [],
    nextId: 0,
    sum: { heroes: members.length, dizzy: 0, throne: 0, magic: 0, maxChain: 0, boss: members.some((m) => m.boss), bossDizzy: false },
  };
  s.cmd = null;
  s.party = p;
  fx?.push({ t: s.tick, kind: 'party', no, boss: p.sum.boss, members: members.map((m) => m.type) });
}

function spawnHero(s, p, m) {
  const n = p.w * p.h;
  const prev = p.heroes[p.heroes.length - 1];
  let rule = HEROES[m.type].route;
  if (rule === 'follow') rule = prev ? prev.rule : 'straight';
  const hero = {
    id: p.nextId++,
    type: m.type,
    boss: m.boss,
    hp: m.hp,
    hpMax: m.hp,
    rule,
    st: null,       // いまの状態
    chain: 0,       // いまの連鎖
    first: true,    // まだ一度も驚いていない
    hit: Array(n).fill(0),
    seen: Array(n).fill(0),
    stack: [],
    steps: 0,
    mode: 'walk',
    from: ENTRANCE,
    to: entryCell(p.w, p.h),
    t: 0,
    dur: MOVE,
  };
  p.heroes.push(hero);
}

function stepParty(s, fx) {
  const p = s.party;
  if (p.queue.length) {
    if (p.spawnIn <= 0) {
      spawnHero(s, p, p.queue.shift());
      p.spawnIn = ENTER_GAP;
    }
    p.spawnIn--;
  }
  for (const h of p.heroes) {
    if (h.mode === 'out') continue;
    h.t++;
    if (h.t >= h.dur) arrive(s, p, h, fx);
  }
  if (!p.queue.length && p.heroes.every((h) => h.mode === 'out')) endParty(s, fx);
}

function endParty(s, fx) {
  const p = s.party;
  s.stats.parties++;
  if (p.sum.bossDizzy) {
    s.stats.bosses++;
    s.bossLevel++;
    // 当たり：新しい物が仲間になる（決まった順）。仲間になった物を1つ手持ちへ
    const k = UNLOCK_ORDER.find((x) => !s.unlocked.includes(x));
    if (k) { s.unlocked.push(k); s.inv.push({ k, r: 1 }); p.sum.reward = k; }
    else { s.inv.push({ k: s.unlocked[(s.bossLevel - 1) % s.unlocked.length], r: 2 }); p.sum.reward = 'rank2'; }
    fx?.push({ t: s.tick, kind: 'reward', piece: k || null });
  }
  s.log.unshift({ no: p.no, ...p.sum });
  if (s.log.length > 30) s.log.length = 30;
  s.party = null;
  fx?.push({ t: s.tick, kind: 'partyEnd', no: p.no, sum: p.sum });
}

function go(h, from, to, mode, dur) {
  h.from = from; h.to = to; h.mode = mode; h.t = 0; h.dur = dur;
}

function arrive(s, p, h, fx) {
  const c = h.to;
  switch (h.mode) {
    case 'walk':
    case 'fall': {
      h.seen[c] = 1;
      h.steps++;
      const dropped = roomActs(s, p, h, c, fx);
      if (h.hp <= 0) { go(h, c, c, 'dizzy', DIZZY_WAIT); return; }
      if (dropped >= 0) { go(h, c, dropped, 'fall', FALL); return; }
      if (c === throneCell(p.w)) { go(h, c, THRONE, 'throne', MOVE); return; }
      const next = chooseNext(p, h, c);
      go(h, c, next, 'walk', MOVE);
      return;
    }
    case 'throne': {
      const mul = p.cmd === 'lord' ? 5 : 1;
      const amount = THRONE_SURPRISE * mul * (h.boss ? 3 : 1);
      gain(s, p, amount);
      s.stats.throne++;
      p.sum.throne++;
      fx?.push({ t: s.tick, kind: 'throne', hero: h.id, amount });
      go(h, THRONE, THRONE, 'lord', THRONE_WAIT);
      return;
    }
    case 'lord':
      h.mode = 'out';
      return;
    case 'dizzy':
    case 'leave': {
      const at = h.mode === 'dizzy' ? h.from : c;
      if (at === ENTRANCE) { h.mode = 'out'; return; }
      if (at === entryCell(p.w, p.h)) { go(h, at, ENTRANCE, 'leave', LEAVE_MOVE); return; }
      go(h, at, stepToward(p, at, p.toEntry), 'leave', LEAVE_MOVE);
      return;
    }
    default:
      h.mode = 'out';
  }
}

function gain(s, p, amount) {
  s.magic += amount;
  s.stats.magicTotal += amount;
  p.sum.magic += amount;
}

// 部屋の魔物・罠が勇者を驚かせる。落とし穴で落ちる先の部屋を返す（なければ -1）
function roomActs(s, p, h, c, fx) {
  const cell = p.live[c];
  if (!cell || !cell.p || h.hit[c]) return -1;
  h.hit[c] = 1;
  const def = PIECES[cell.p.k];
  const hero = HEROES[h.type];
  const base = def.base[cell.p.r - 1];
  const weak = hero.weak.includes(cell.p.k) ? 200 : hero.tough.includes(cell.p.k) ? 50 : 100;
  const liked = h.st !== null && def.likes.includes(h.st);
  h.chain = liked ? h.chain + 1 : 0;
  const step = CHAIN_STEP * (p.cmd === 'together' ? 2 : 1);
  const chainPct = 100 + step * h.chain;
  const cmdPct = p.cmd === 'hide' && h.first ? 200 : 100;
  const amount = Math.max(1, Math.floor((base * weak * chainPct * cmdPct) / 1e6));
  h.first = false;
  if (liked) h.st = null;
  if (def.applies) h.st = def.applies;
  h.hp -= amount;
  gain(s, p, amount);
  if (h.chain > p.sum.maxChain) p.sum.maxChain = h.chain;
  if (h.chain > s.stats.maxChain) s.stats.maxChain = h.chain;
  fx?.push({ t: s.tick, kind: 'hit', cell: c, hero: h.id, amount, chain: h.chain, weak, piece: cell.p.k });
  if (h.hp <= 0) {
    h.hp = 0;
    const bonus = h.boss ? h.hpMax * BOSS_BONUS : h.hpMax;
    gain(s, p, bonus);
    s.stats.dizzy++;
    p.sum.dizzy++;
    if (h.boss) p.sum.bossDizzy = true;
    fx?.push({ t: s.tick, kind: 'dizzy', cell: c, hero: h.id, bonus, boss: h.boss });
    return -1;
  }
  if (def.drop) {
    const below = c + p.w;
    if (below < p.w * p.h && p.live[below]) {
      if (h.rule === 'explore') h.stack.push(c);
      return below;
    }
  }
  return -1;
}

function stepToward(p, c, dist) {
  let best = -1;
  for (const n of neighbors(p.live, p.w, p.h, c)) if (best < 0 || dist[n] < dist[best]) best = n;
  return best;
}

// 分かれ道の選び方（運なし）
function chooseNext(p, h, c) {
  const nb = neighbors(p.live, p.w, p.h, c);
  const d = p.toThrone;
  const straight = () => stepToward(p, c, d);
  if (h.steps > p.w * p.h * 4) return straight(); // 念のための歯止め
  if (h.rule === 'explore') {
    let best = -1;
    for (const n of nb) if (!h.seen[n] && (best < 0 || d[n] > d[best])) best = n;
    if (best >= 0) { h.stack.push(c); return best; }
    while (h.stack.length) {
      const back = h.stack.pop();
      if (back !== c && nb.includes(back)) return back;
    }
    return straight();
  }
  if (h.rule === 'monster') {
    // まだ会っていない魔物のうち、いちばん近い部屋へ向かう。全部会ったら近道
    const here = distances(p.live, p.w, p.h, c);
    let target = -1;
    for (let n = 0; n < p.live.length; n++) {
      const cell = p.live[n];
      if (!cell || !cell.p || h.hit[n] || PIECES[cell.p.k].kind !== 'monster' || here[n] < 0) continue;
      if (target < 0 || here[n] < here[target] || (here[n] === here[target] && d[n] < d[target])) target = n;
    }
    if (target >= 0) return stepToward(p, c, distances(p.live, p.w, p.h, target));
    return straight();
  }
  return straight();
}

// ---- 組む（タブの操作）。組み直しは次の一団から効く（中の一団は入った時の写しで動く） ----

export function roomsDug(s) { return s.grid.filter(Boolean).length; }
export function nextDigCost(s) { return digCost(roomsDug(s)); }

export function canDig(s, c) {
  if (c < 0 || c >= s.w * s.h || s.grid[c]) return false;
  return neighbors(s.grid, s.w, s.h, c).length > 0;
}

export function dig(s, c) {
  if (!canDig(s, c)) return false;
  const cost = nextDigCost(s);
  if (s.magic < cost) return false;
  s.magic -= cost;
  s.grid[c] = { p: null };
  return true;
}

export function buy(s, k) {
  const price = PIECES[k]?.price;
  if (price === undefined || s.magic < price || !s.unlocked.includes(k)) return false;
  s.magic -= price;
  s.inv.push({ k, r: 1 });
  return true;
}

// 手持ちの i 番を部屋 c へ。部屋に物があれば手持ちと入れ替える
export function place(s, i, c) {
  const item = s.inv[i];
  const cell = s.grid[c];
  if (!item || !cell) return false;
  s.inv.splice(i, 1);
  if (cell.p) s.inv.push(cell.p);
  cell.p = item;
  return true;
}

export function unplace(s, c) {
  const cell = s.grid[c];
  if (!cell || !cell.p) return false;
  s.inv.push(cell.p);
  cell.p = null;
  return true;
}

export function swapRooms(s, a, b) {
  const ca = s.grid[a], cb = s.grid[b];
  if (!ca || !cb || a === b) return false;
  [ca.p, cb.p] = [cb.p, ca.p];
  return true;
}

// 同じ物（同じ段）を3つ重ねると、必ず1段上がる。手持ちから使う
export function canMerge(s, k, r) {
  return r < MAX_RANK && s.inv.filter((it) => it.k === k && it.r === r).length >= MERGE_COUNT;
}

export function merge(s, k, r) {
  if (!canMerge(s, k, r)) return false;
  let left = MERGE_COUNT;
  s.inv = s.inv.filter((it) => {
    if (left > 0 && it.k === k && it.r === r) { left--; return false; }
    return true;
  });
  s.inv.push({ k, r: r + 1 });
  return true;
}

export function setCommand(s, id) {
  if (id !== null && !COMMANDS[id]) return false;
  s.cmd = s.cmd === id ? null : id;
  return true;
}

export function startAd(s, nowMs, minutes = s.adLen) {
  s.adLen = minutes;
  s.ad = { end: nowMs + minutes * 60000, len: minutes, done: false };
  return true;
}

export function stopAd(s, nowMs) {
  if (s.ad.done) return false;
  s.ad = { end: nowMs, len: s.ad.len, done: true };
  return true;
}

// ---- 見る物（画面とボットが使う） ----

export function adLeftMs(s) {
  return s.ad.done ? 0 : Math.max(0, s.ad.end - s.clockMs);
}

// 勇者1人が今の形を通る道（予告の線とテスト用）。驚きと連鎖も同じ計算。魔力は増やさない
export function traceHero(s, type, { rule = null, hp = null, cmd = null } = {}) {
  const t = {
    magic: 0, stats: { magicTotal: 0, maxChain: 0, dizzy: 0, throne: 0 }, tick: 0,
  };
  const live = copyGrid(s.grid);
  const p = {
    no: -1, cmd, w: s.w, h: s.h, live,
    toThrone: distances(live, s.w, s.h, throneCell(s.w)),
    toEntry: distances(live, s.w, s.h, entryCell(s.w, s.h)),
    queue: [], spawnIn: 0, heroes: [], nextId: 0,
    sum: { heroes: 1, dizzy: 0, throne: 0, magic: 0, maxChain: 0, boss: false, bossDizzy: false },
  };
  spawnHero(t, p, { type, boss: false, hp: hp ?? heroHp(type, s.chapter, false) });
  const h = p.heroes[0];
  if (rule) h.rule = rule;
  const cells = [];
  const hits = [];
  const fx = [];
  for (let i = 0; i < 20000 && h.mode !== 'out'; i++) {
    h.t++;
    if (h.t < h.dur) continue;
    const before = fx.length;
    const mode = h.mode;
    arrive(t, p, h, fx);
    if ((mode === 'walk' || mode === 'fall') && cells[cells.length - 1] !== h.from) cells.push(h.from);
    for (const e of fx.slice(before)) if (e.kind === 'hit') hits.push(e);
    if (mode === 'walk' || mode === 'fall') {
      if (h.mode === 'dizzy') return { cells, hits, dizzy: true, magic: t.magic };
    }
  }
  return { cells, hits, dizzy: h.hp <= 0, magic: t.magic };
}

export function heroPos(s, h, frac = 0) {
  // 部屋の中心を (x+0.5, y+0.5) とする座標。入口は左下の部屋の下、魔王の部屋は右上の部屋の上
  const p = s.party;
  const pt = (c) => {
    if (c === ENTRANCE) return [0.5, p.h + 0.6];
    if (c === THRONE) return [p.w - 0.5, -0.6];
    return [(c % p.w) + 0.5, Math.floor(c / p.w) + 0.5];
  };
  const a = pt(h.from), b = pt(h.to);
  const k = Math.min(1, (h.t + frac) / h.dur);
  if (h.mode === 'dizzy' || h.mode === 'lord') return a;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

export { ENTRANCE, THRONE };
