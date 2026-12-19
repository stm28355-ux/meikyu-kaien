// 心臓部：1刻みの計算。冒険者の動きと驚きは運なしなので、まとめて計算しても見ていた時と同じになる。
// 運は召喚だけ（種つきの乱数。種は記録に入る）。画面に関わる物（DOM・時計）はここに入れない。
// テスト・ボット・画面が同じ関数を使う。
import {
  TICK_MS, MOVE, ENTER_GAP, DIZZY_WAIT, LEAVE_MOVE, THRONE_WALK, SCARED_WAIT,
  STATUS_TICKS, STUCK_TICKS, SPUN_BACK, COMBO_GAP, COMBO_STEP, COMBO_MAX,
  RATE, PARTY_COST, CLOSED_CAP_MS, AD_DEFAULT,
  REACH, RARITY, MONSTERS, MONSTER_IDS, BOSS_REWARDS, MAX_RANK, MERGE_COUNT, STAR_PCT, LV_MAX, lvPct, lvCost,
  HEROES, HERO_IDS, STANCES, stanceOpen, FEED_LV, THRONE_PCT, SHOUT_FULL, SHOUT_PCT, BOSS_EVERY, BOSS_HP, DIZZY_PCT, BOSS_DIZZY_PCT, placeCap, gachaPrice,
  DROP_EVERY, DROP_TICKET, DROP_LIFE, DROP_BAG, PICK_SHOUT, FAME_STEPS, RANK_MAX, partySize, hpPct, SIZES,
  PITY, START_MAGIC, START_TICKETS, digCost,
} from './data.js';

export const SAVE_VERSION = 2;
export const ENTRANCE = -1; // 入口の門（入口のマスの下）
export const THRONE = -2;   // 魔王の部屋（魔王の部屋の前のマスの上）

// ---- マス ----

export const cellXY = (s, c) => [c % s.w, Math.floor(c / s.w)];
export const cellAt = (s, x, y) => (x >= 0 && y >= 0 && x < s.w && y < s.h ? y * s.w + x : -1);
export const entryCell = (s) => (s.h - 1) * s.w + 1;   // 左下（入口のマス）
export const throneCell = (s) => s.w - 2;              // 右上（魔王の部屋の前のマス）

// 上・右・左・下の順（分かれ道で同じ値なら、この順に選ぶ）
function neighbors(s, c) {
  const w = s.w, x = c % w, y = Math.floor(c / w), out = [];
  if (y > 0 && s.floor[c - w]) out.push(c - w);
  if (x < w - 1 && s.floor[c + 1]) out.push(c + 1);
  if (x > 0 && s.floor[c - 1]) out.push(c - 1);
  if (y < s.h - 1 && s.floor[c + w]) out.push(c + w);
  return out;
}

function bfs(s, from, skip = -1) {
  const d = new Int16Array(s.w * s.h).fill(-1);
  if (!s.floor[from] || from === skip) return d;
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (const n of neighbors(s, c)) if (n !== skip && d[n] < 0) { d[n] = d[c] + 1; q.push(n); }
  }
  return d;
}

// 組み方から決まる物（届く所・道の長さ）は、組み直すまで使い回す
const caches = new WeakMap();
function layout(s) {
  let c = caches.get(s.floor);
  if (c && c.ver === s.ver && c.w === s.w) return c;
  const n = s.w * s.h;
  const cover = Array.from({ length: n }, () => []);
  for (let m = 0; m < n; m++) {
    const it = s.mons[m];
    if (!it) continue;
    const [mx, my] = [m % s.w, Math.floor(m / s.w)];
    for (const [dx, dy] of REACH[MONSTERS[it.k].reach].cells) {
      const x = mx + dx, y = my + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      cover[y * s.w + x].push(m);
    }
  }
  // おうえん：応援する魔物の届く所にいる、ほかの魔物の驚きが上がる
  const boost = new Int16Array(n);
  for (let m = 0; m < n; m++) {
    const it = s.mons[m];
    const pct = it ? MONSTERS[it.k].cheer : 0;
    if (!pct) continue;
    const [mx, my] = [m % s.w, Math.floor(m / s.w)];
    for (const [dx, dy] of REACH[MONSTERS[it.k].reach].cells) {
      const x = mx + dx, y = my + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h || (dx === 0 && dy === 0)) continue;
      const o = y * s.w + x;
      if (s.mons[o]) boost[o] += pct;
    }
  }
  let floors = 0;
  for (let i = 0; i < n; i++) floors += s.floor[i];
  c = {
    ver: s.ver, w: s.w, cover, floors, boost,
    toThrone: bfs(s, throneCell(s)),
    toEntry: bfs(s, entryCell(s)),
  };
  caches.set(s.floor, c);
  return c;
}
export const coverOf = (s, c) => layout(s).cover[c] || [];
export const boostOf = (s, c) => layout(s).boost[c] || 0;
export const floorCount = (s) => layout(s).floors;
export const distToThrone = (s) => layout(s).toThrone;

// ---- はじまり ----

export function newGame(nowMs, seed = 20261217) {
  const [, w, h] = SIZES[0];
  const s = {
    v: SAVE_VERSION,
    clockMs: nowMs,
    tick: 0,
    w, h,
    floor: Array(w * h).fill(0),
    mons: Array(w * h).fill(null),
    ver: 1,
    inv: [],
    dex: {},
    magic: START_MAGIC,
    tickets: START_TICKETS,
    fame: 0,
    rank: 1,
    stance: null,
    chapter: 0,      // 見せた節目の場面（評判の数まで見せる）
    shout: 0,
    meter: PARTY_COST - 40, // 初めの一団はすぐ来る
    partyNo: 0,
    parties: [],
    heroes: [],
    nextHeroId: 0,
    drops: [],
    nextDropId: 0,
    dropNo: 0,
    bag: { magic: 0, tickets: 0, n: 0 },
    bossCount: 0,    // 追い返した大物の数
    rewardNo: 0,     // もらった大物の当たりの数
    seed: seed >>> 0 || 1,
    pulls: 0,
    bought: 0,       // 魔力で召喚した回数（値段が上がる）
    sinceNew: 0,
    adLen: AD_DEFAULT,
    ad: { end: 0, len: 0, done: true },
    stats: { parties: 0, heroes: 0, dizzy: 0, throne: 0, bosses: 0, magicTotal: 0, maxCombo: 0, playMs: 0, shouts: 0, picks: 0, ads: 0 },
    log: [],
  };
  // 初めの道：入口から右へ、折り返して左へ、また右へ上がって魔王の部屋の前へ
  const path = [[1, 11], [1, 9], [12, 9], [12, 6], [3, 6], [3, 3], [14, 3], [14, 0]];
  for (let i = 1; i < path.length; i++) {
    let [x, y] = path[i - 1];
    const [bx, by] = path[i];
    while (true) {
      s.floor[y * w + x] = 1;
      if (x === bx && y === by) break;
      x += Math.sign(bx - x); y += Math.sign(by - y);
    }
  }
  for (const k of ['slime', 'bat', 'pit']) s.dex[k] = { lv: 1, got: 1 };
  s.mons[cellAt(s, 2, 10)] = { k: 'slime', r: 1 };
  s.mons[cellAt(s, 8, 7)] = { k: 'bat', r: 1 };
  s.inv.push({ k: 'pit', r: 1 });
  return s;
}

export function migrate(s) {
  if (!s.bag) s.bag = { magic: 0, tickets: 0, n: 0 };
  if (s.chapter === undefined) s.chapter = s.rank; // 0.3 の記録：前の場面はとばす
  if (s.rewardNo === undefined) s.rewardNo = BOSS_REWARDS.filter((k) => s.dex[k]).length;
  if (s.sinceNew > PITY - 1) s.sinceNew = 0;
  if (s.stance && !STANCES[s.stance]) s.stance = null;
  if (s.bought === undefined) s.bought = s.pulls || 0; // 1.0 の記録：これまでの召喚の回数から
  return s;
}

// ---- 一団の顔ぶれ（運なし：番号で決まる） ----

const PAT = [[0, 1, 2, 3], [0, 0, 1, 1], [1, 2, 2, 3], [0, 0, 3, 2], [1, 1, 3, 3], [0, 2, 1, 3], [2, 2, 0, 0], [3, 3, 1, 0]];

export const heroTypes = (rank) => HERO_IDS.filter((k) => HEROES[k].rank <= rank);

export function heroHp(type, rank, boss = false) {
  const hp = Math.floor((HEROES[type].hp * hpPct(rank)) / 100);
  return boss ? hp * BOSS_HP : hp;
}

export const partiesToBoss = (no) => BOSS_EVERY - 1 - (no % BOSS_EVERY);
export const nextLineup = (s, no = s.partyNo) => lineup(no, s.rank);

export function lineup(no, rank = 1) {
  const types = heroTypes(rank);
  const boss = no % BOSS_EVERY === BOSS_EVERY - 1;
  const n = partySize(rank);
  const out = [];
  for (let i = 0; i < n; i++) {
    const type = types[(PAT[no % PAT.length][i % 4] + Math.floor(i / 4) * 2 + Math.floor(no / PAT.length)) % types.length];
    const isBoss = boss && i === 0;
    out.push({ type, boss: isBoss, hp: heroHp(type, rank, isBoss) });
  }
  return out;
}

// ---- 時間 ----

export function rateAt(s, ms, closed) {
  if (closed) return RATE.closed;
  return ms < s.ad.end ? RATE.ad : RATE.open;
}

// 次の刻みから数えて、同じ速さが何刻み続くか（宣伝の終わりで速さが変わる）
function sameRateTicks(s) {
  if (!s.ad.end || s.clockMs + TICK_MS >= s.ad.end) return Infinity;
  return Math.ceil((s.ad.end - s.clockMs) / TICK_MS) - 1;
}

const idle = (s) => !s.heroes.length && !s.parties.length && !s.drops.length;

// nowMs まで進める。closed なら「閉じている間」の速さ。戻り値は進めた刻み数
export function advance(s, nowMs, { closed = false, fx = null } = {}) {
  const n = Math.floor((nowMs - s.clockMs) / TICK_MS);
  let done = 0;
  while (done < n) {
    // 中に誰もいない間は、気配がたまるまでまとめて飛ばす（1刻みずつと同じ結果になる）
    if (idle(s)) {
      const rate = rateAt(s, s.clockMs + TICK_MS, closed);
      const need = Math.ceil((PARTY_COST - s.meter) / rate);
      const j = Math.min(need - 1, n - done - 1, sameRateTicks(s));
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
    s.tickets++; // 宣伝の区切りを最後まで：召喚の札1枚
    fx?.push({ t: s.tick, kind: 'adEnd' });
  }
  s.meter += rateAt(s, s.clockMs, closed);
  if (s.meter >= PARTY_COST) {
    s.meter -= PARTY_COST;
    startParty(s, fx);
  }
  for (const p of s.parties) {
    if (!p.queue.length) continue;
    if (p.spawnIn <= 0) { spawnHero(s, p, p.queue.shift()); p.spawnIn = ENTER_GAP; }
    p.spawnIn--;
  }
  for (const h of s.heroes) moveHero(s, h, fx);
  for (const h of s.heroes) surprise(s, h, fx);
  if (s.heroes.some((h) => h.mode === 'out')) {
    for (const h of s.heroes) if (h.mode === 'out') partyOf(s, h).left--;
    s.heroes = s.heroes.filter((h) => h.mode !== 'out');
  }
  for (let i = s.parties.length - 1; i >= 0; i--) {
    const p = s.parties[i];
    if (!p.queue.length && p.left <= 0) endParty(s, p, fx);
  }
  if (s.drops.length) {
    const keep = [];
    for (const d of s.drops) {
      if (closed || s.tick - d.t >= DROP_LIFE) toBag(s, d); else keep.push(d);
    }
    s.drops = keep;
  }
}

// 閉じていた間をまとめて進める（12時間で止まる）。戻り値はその間のまとめ
export function catchUpClosed(s, nowMs) {
  const gap = nowMs - s.clockMs;
  if (gap < TICK_MS) return null;
  const before = { ...s.stats, rank: s.rank, tickets: s.tickets };
  const capMs = Math.min(gap, CLOSED_CAP_MS);
  advance(s, s.clockMs + capMs, { closed: true });
  const rest = Math.floor((nowMs - s.clockMs) / TICK_MS) * TICK_MS;
  if (rest > 0) {
    s.clockMs += rest;
    if (s.ad.end && !s.ad.done && s.clockMs >= s.ad.end) { s.ad.done = true; s.tickets++; }
  }
  return summary(s, before, gap, capMs);
}

export function summary(s, before, awayMs, countedMs) {
  return {
    awayMs, countedMs,
    parties: s.stats.parties - before.parties,
    heroes: s.stats.heroes - before.heroes,
    dizzy: s.stats.dizzy - before.dizzy,
    magic: s.stats.magicTotal - before.magicTotal,
    bosses: s.stats.bosses - before.bosses,
    ranks: s.rank - before.rank,
    tickets: before.tickets === undefined ? 0 : s.tickets - before.tickets,
  };
}

// ---- 一団と冒険者 ----

const partyOf = (s, h) => s.parties.find((p) => p.no === h.party);

function startParty(s, fx) {
  const no = s.partyNo++;
  const members = lineup(no, s.rank);
  const p = {
    no, queue: members, spawnIn: 0, left: members.length,
    sum: { heroes: members.length, dizzy: 0, throne: 0, magic: 0, maxCombo: 0, boss: members.some((m) => m.boss), bossDizzy: false },
  };
  s.parties.push(p);
  s.stats.heroes += members.length;
  fx?.push({ t: s.tick, kind: 'party', no, boss: p.sum.boss });
}

function spawnHero(s, p, m) {
  const prev = [...s.heroes].reverse().find((h) => h.party === p.no);
  let rule = HEROES[m.type].route;
  if (rule === 'follow') rule = prev ? prev.rule : 'straight';
  s.heroes.push(makeHero(s, s.nextHeroId++, p.no, m, rule));
}

function makeHero(s, id, party, m, rule) {
  return {
    id, party, type: m.type, boss: m.boss, hp: m.hp, hpMax: m.hp, rule,
    mode: 'walk', from: ENTRANCE, to: entryCell(s), t: 0, dur: MOVE,
    st: {}, stopUntil: 0, back: 0, backing: false,
    combo: 0, lastHit: -1000, ready: {},
    seen: [], stack: [], hist: [], steps: 0,
  };
}

const active = (s, h, st) => (h.st[st] || 0) > s.tick;
const moveDur = (s, h) => (MOVE + (h.boss ? 1 : 0)) * (active(s, h, 'sticky') ? 2 : 1);

function go(h, from, to, mode, dur) {
  h.from = from; h.to = to; h.mode = mode; h.t = 0; h.dur = dur;
}

// いま冒険者がいるマス（歩く途中は、半分を過ぎたら次のマス）
export function heroCell(h) {
  if (h.mode !== 'walk') return -1;
  return h.t * 2 < h.dur ? h.from : h.to;
}

function moveHero(s, h, fx) {
  if (h.mode === 'out') return;
  if (h.mode === 'walk' && s.tick < h.stopUntil) return; // はまって止まっている
  h.t++;
  if (h.t < h.dur) return;
  const c = h.to;
  switch (h.mode) {
    case 'walk': arriveWalk(s, h, c); return;
    case 'throne': {
      const pct = THRONE_PCT * (s.stance === 'lord' ? 5 : 1);
      const amount = Math.max(1, Math.floor((h.hpMax * pct) / 100));
      gain(s, h, amount);
      s.stats.throne++;
      partyOf(s, h).sum.throne++;
      fx?.push({ t: s.tick, kind: 'throne', id: h.id, amount });
      go(h, THRONE, THRONE, 'scared', SCARED_WAIT);
      return;
    }
    case 'scared': h.mode = 'out'; return;
    case 'dizzy':
    case 'leave': {
      const at = h.mode === 'dizzy' ? h.from : c;
      if (at === ENTRANCE || at < 0) { h.mode = 'out'; return; }
      if (at === entryCell(s)) { go(h, at, ENTRANCE, 'leave', LEAVE_MOVE); return; }
      const next = stepToward(s, at, layout(s).toEntry);
      if (next < 0) { h.mode = 'out'; return; }
      go(h, at, next, 'leave', LEAVE_MOVE);
      return;
    }
    default: h.mode = 'out';
  }
}

function arriveWalk(s, h, c) {
  if (c < 0 || !s.floor[c]) { h.mode = 'out'; return; } // 念のため（組み直しで床がなくなった）
  if (!h.backing) { h.hist.push(c); if (h.hist.length > 6) h.hist.shift(); }
  h.backing = false;
  if (!h.seen.includes(c)) h.seen.push(c);
  h.steps++;
  if (c === throneCell(s)) { go(h, c, THRONE, 'throne', THRONE_WALK); return; }
  if (h.back > 0 && h.hist.length >= 2) {
    h.hist.pop();
    h.back--;
    h.backing = true;
    go(h, c, h.hist[h.hist.length - 1], 'walk', moveDur(s, h));
    return;
  }
  h.back = 0;
  const next = chooseNext(s, h, c);
  if (next < 0) { go(h, c, c, 'leave', 1); return; } // 念のため（行き先がない）：帰る
  go(h, c, next, 'walk', moveDur(s, h));
}

function stepToward(s, c, dist) {
  let best = -1;
  for (const n of neighbors(s, c)) if (dist[n] >= 0 && (best < 0 || dist[n] < dist[best])) best = n;
  return best;
}

// 分かれ道の選び方（運なし）
function chooseNext(s, h, c) {
  const L = layout(s);
  const d = L.toThrone;
  const straight = () => stepToward(s, c, d);
  if (h.steps > L.floors * 4) return straight(); // 念のための歯止め
  const nb = neighbors(s, c);
  if (h.rule === 'explore') {
    let best = -1;
    for (const n of nb) if (!h.seen.includes(n) && d[n] >= 0 && (best < 0 || d[n] > d[best])) best = n;
    if (best >= 0) { h.stack.push(c); return best; }
    while (h.stack.length) {
      const back = h.stack.pop();
      if (back !== c && nb.includes(back)) return back;
    }
    return straight();
  }
  if (h.rule === 'avoid') {
    // まだ歩いていない床のうち、魔物の届く数がいちばん少ない方（同じなら近い方）。なければ近道
    let best = -1, bc = 0;
    for (const n of nb) {
      if (h.seen.includes(n) || d[n] < 0) continue;
      const cn = L.cover[n].length;
      if (best < 0 || cn < bc || (cn === bc && d[n] < d[best])) { best = n; bc = cn; }
    }
    return best >= 0 ? best : straight();
  }
  if (h.rule === 'monster') {
    // まだ会っていない魔物の届く所のうち、いちばん近い床へ。全部会ったら近道
    const n = s.w * s.h;
    const from = new Int16Array(n).fill(-1);
    from[c] = c;
    const q = [c];
    let target = -1;
    for (let i = 0; i < q.length && target < 0; i++) {
      const x = q[i];
      if (x !== c && L.cover[x].some((m) => h.ready[m] === undefined)) { target = x; break; }
      for (const y of neighbors(s, x)) if (from[y] < 0) { from[y] = x; q.push(y); }
    }
    if (target >= 0) {
      let x = target;
      while (from[x] !== c) x = from[x];
      return x;
    }
    return straight();
  }
  return straight();
}

// ---- 驚き ----

function gain(s, h, amount) {
  s.magic += amount;
  s.stats.magicTotal += amount;
  const p = partyOf(s, h);
  if (p) p.sum.magic += amount;
}

// 魔物の強さ：苦手・好物・連鎖・作戦の前の1回の驚き（★とレベルは入る）。手持ちと見る欄に出す
export function monPower(s, k, r = 1) {
  const lv = s.dex[k]?.lv || 1;
  let a = MONSTERS[k].pow * 100;
  a = Math.floor((a * STAR_PCT[r - 1]) / 100);
  a = Math.floor((a * lvPct(lv)) / 100);
  return Math.max(1, Math.floor(a / 100));
}

export function surpriseAmount(s, h, it, first, combo) {
  const def = MONSTERS[it.k];
  const hero = HEROES[h.type];
  const lv = s.dex[it.k]?.lv || 1;
  let a = def.pow * 100;
  a = Math.floor((a * STAR_PCT[it.r - 1]) / 100);
  a = Math.floor((a * lvPct(lv)) / 100);
  const weak = def.fam === hero.weak ? 200 : def.fam === hero.tough ? 50 : 100;
  a = Math.floor((a * weak) / 100);
  let liked = 0;
  for (const st of def.likes) if (active(s, h, st)) liked++;
  a = Math.floor((a * (100 + (s.stance === 'slow' ? 200 : 100) * liked)) / 100);
  const boost = it.c >= 0 ? layout(s).boost[it.c] : 0;
  if (boost) a = Math.floor((a * (100 + boost)) / 100);
  if (s.stance === 'hide' && first) a *= 3;
  if (s.stance === 'boss') a = h.boss ? a * 3 : Math.floor(a / 2);
  const stepPct = s.stance === 'together' ? COMBO_STEP * 2 : COMBO_STEP;
  a = Math.floor((a * (100 + stepPct * Math.min(combo - 1, COMBO_MAX))) / 100);
  return { amount: Math.max(1, Math.floor(a / 100)), weak, liked };
}

function surprise(s, h, fx) {
  const at = heroCell(h);
  if (at < 0) return;
  const list = layout(s).cover[at];
  for (const m of list) {
    if (h.mode !== 'walk') return; // 目を回したら終わり
    const it = s.mons[m];
    if (!it) continue;
    const r = h.ready[m];
    if (r !== undefined && r > s.tick) continue;
    const def = MONSTERS[it.k];
    h.combo = s.tick - h.lastHit <= COMBO_GAP ? h.combo + 1 : 1;
    h.lastHit = s.tick;
    const { amount, weak, liked } = surpriseAmount(s, h, { k: it.k, r: it.r, c: m }, r === undefined, h.combo);
    h.ready[m] = s.tick + def.every;
    if (def.applies && !HEROES[h.type].immune.includes(def.applies)) {
      const was = active(s, h, def.applies);
      h.st[def.applies] = s.tick + STATUS_TICKS * (s.stance === 'slow' ? 2 : 1);
      if (!was && def.applies === 'stuck') h.stopUntil = s.tick + STUCK_TICKS;
      if (!was && def.applies === 'spun') h.back = SPUN_BACK;
    }
    hurt(s, h, amount, fx, { kind: 'hit', c: m, at, amount, combo: h.combo, weak, liked, k: it.k });
  }
}

// 驚きで入る魔力は、冒険者の残りの元気まで（大きな数は見せるが、魔力は冒険者の元気で決まる）
function hurt(s, h, amount, fx, e) {
  gain(s, h, Math.min(amount, Math.max(0, h.hp)));
  h.hp -= amount;
  s.shout = Math.min(SHOUT_FULL, s.shout + (s.stance === 'lord' ? 2 : 1));
  const p = partyOf(s, h);
  if (h.combo > s.stats.maxCombo) s.stats.maxCombo = h.combo;
  if (p && h.combo > p.sum.maxCombo) p.sum.maxCombo = h.combo;
  fx?.push({ t: s.tick, id: h.id, ...e });
  if (h.hp <= 0) dizzy(s, h, fx);
}

function dizzy(s, h, fx) {
  const at = heroCell(h);
  h.hp = 0;
  const bonus = Math.floor((h.hpMax * (h.boss ? BOSS_DIZZY_PCT : DIZZY_PCT)) / 100);
  gain(s, h, bonus);
  s.stats.dizzy++;
  const p = partyOf(s, h);
  if (p) { p.sum.dizzy++; if (h.boss) p.sum.bossDizzy = true; }
  go(h, at, at, 'dizzy', DIZZY_WAIT);
  fx?.push({ t: s.tick, kind: 'dizzy', id: h.id, at, bonus, boss: h.boss });
  // 落とし物
  s.dropNo++;
  if (s.dropNo % DROP_EVERY === 0) {
    const tix = (s.dropNo / DROP_EVERY) % DROP_TICKET === 0;
    const d = { id: s.nextDropId++, c: at, t: s.tick, kind: tix ? 'ticket' : 'bag', amount: tix ? 1 : h.hpMax * DROP_BAG };
    s.drops.push(d);
    fx?.push({ t: s.tick, kind: 'drop', drop: d.id, c: at, what: d.kind });
  }
  addFame(s, h.boss ? 10 : 1, fx);
}

export function gainFame(s, n, fx = null) { addFame(s, n, fx); }

function addFame(s, n, fx) {
  s.fame += n;
  while (s.rank < RANK_MAX && s.fame >= FAME_STEPS[s.rank]) {
    s.rank++;
    s.tickets++;
    const size = SIZES.find(([r]) => r === s.rank);
    if (size) expand(s, size[1], size[2]);
    fx?.push({ t: s.tick, kind: 'rank', rank: s.rank, grew: !!size });
  }
}

function endParty(s, p, fx) {
  s.stats.parties++;
  if (p.sum.bossDizzy) {
    s.stats.bosses++;
    s.bossCount++;
    const k = nextReward(s);
    if (k && s.rank >= MONSTERS[k].tier) {
      s.rewardNo++;
      const isNew = !s.dex[k];
      addMonster(s, k);
      p.sum.reward = k;
      fx?.push({ t: s.tick, kind: 'reward', k, isNew });
    } else fx?.push({ t: s.tick, kind: 'bossWin' });
  }
  s.log.unshift({ no: p.no, ...p.sum });
  if (s.log.length > 30) s.log.length = 30;
  s.parties.splice(s.parties.indexOf(p), 1);
  fx?.push({ t: s.tick, kind: 'partyEnd', no: p.no, sum: p.sum });
}

// 次の大物の当たり（まだなら、開く評判は MONSTERS[k].tier）
export const nextReward = (s) => BOSS_REWARDS[s.rewardNo] || null;

// ---- 魔王の一声・作戦・落とし物 ----

export const shoutReady = (s) => s.shout >= SHOUT_FULL;

export function shout(s, fx = null) {
  if (!shoutReady(s)) return false;
  s.shout = 0;
  s.stats.shouts++;
  fx?.push({ t: s.tick, kind: 'shout' });
  for (const h of s.heroes) {
    const at = heroCell(h);
    if (at < 0) continue;
    h.combo = s.tick - h.lastHit <= COMBO_GAP ? h.combo + 1 : 1;
    h.lastHit = s.tick;
    const amount = Math.max(1, Math.floor((h.hpMax * (h.boss ? 10 : SHOUT_PCT)) / 100));
    hurt(s, h, amount, fx, { kind: 'hit', c: -1, at, amount, combo: h.combo, weak: 100, liked: 0, k: null });
  }
  s.shout = 0;
  return true;
}

export function setStance(s, id) {
  if (id !== null && (!STANCES[id] || !stanceOpen(id, s.rank))) return false;
  s.stance = s.stance === id ? null : id;
  return true;
}

function toBag(s, d) {
  if (d.kind === 'ticket') s.bag.tickets += d.amount; else s.bag.magic += d.amount;
  s.bag.n++;
}

export function pick(s, id, fx = null) {
  const i = s.drops.findIndex((d) => d.id === id);
  if (i < 0) return null;
  const [d] = s.drops.splice(i, 1);
  if (d.kind === 'ticket') s.tickets += d.amount; else { s.magic += d.amount; s.stats.magicTotal += d.amount; }
  s.shout = Math.min(SHOUT_FULL, s.shout + PICK_SHOUT);
  s.stats.picks++;
  fx?.push({ t: s.tick, kind: 'pick', drop: d.id, c: d.c, what: d.kind, amount: d.amount });
  return d;
}

// タブに戻ったら、袋の落とし物が入る
export function openBag(s) {
  if (!s.bag.n) return null;
  const b = { ...s.bag };
  s.magic += b.magic;
  s.stats.magicTotal += b.magic;
  s.tickets += b.tickets;
  s.bag = { magic: 0, tickets: 0, n: 0 };
  return b;
}

// ---- 広がる（評判の節目） ----

export function expand(s, w2, h2) {
  const { w, h } = s;
  if (w2 < w || h2 < h || (w2 === w && h2 === h)) return false;
  const re = (c) => (c < 0 ? c : (Math.floor(c / w)) * w2 + (c % w));
  const floor = Array(w2 * h2).fill(0);
  const mons = Array(w2 * h2).fill(null);
  for (let c = 0; c < w * h; c++) { floor[re(c)] = s.floor[c]; mons[re(c)] = s.mons[c]; }
  const oldE = entryCell(s), oldT = throneCell(s);
  for (const hr of s.heroes) {
    hr.from = re(hr.from); hr.to = re(hr.to);
    hr.seen = hr.seen.map(re); hr.stack = hr.stack.map(re); hr.hist = hr.hist.map(re);
    const ready = {};
    for (const [k, v] of Object.entries(hr.ready)) ready[re(Number(k))] = v;
    hr.ready = ready;
  }
  for (const d of s.drops) d.c = re(d.c);
  // 入口は下へ、魔王の部屋は右へ。前の入口・魔王の部屋から床をのばしてつなぐ
  const [ex, ey] = [oldE % w, Math.floor(oldE / w)];
  for (let y = ey; y < h2; y++) floor[y * w2 + ex] = 1;
  const tx = oldT % w;
  for (let x = tx; x <= w2 - 2; x++) floor[x] = 1;
  s.w = w2; s.h = h2; s.floor = floor; s.mons = mons; s.ver++;
  return true;
}

// ---- 組む（タブの操作）。組み直しは中の冒険者にもすぐ効く ----

const busy = (s, c) => s.heroes.some((h) => h.from === c || h.to === c);

export function nextDigCost(s) { return digCost(floorCount(s)); }
export function fillRefund(s) { return digCost(floorCount(s) - 1); }

export function canDig(s, c) {
  if (c < 0 || c >= s.w * s.h || s.floor[c]) return false;
  return neighbors(s, c).length > 0;
}

export function dig(s, c) {
  if (!canDig(s, c)) return false;
  const cost = nextDigCost(s);
  if (s.magic < cost) return false;
  s.magic -= cost;
  s.floor[c] = 1;
  s.ver++;
  return true;
}

// 埋められないわけ（埋められるなら null）
export function fillBlock(s, c) {
  if (c < 0 || !s.floor[c]) return 'floor';
  if (c === entryCell(s) || c === throneCell(s)) return 'gate';
  if (busy(s, c)) return 'hero';
  // 床はひと続きのまま（入口から全部の床へ行ける）
  const d = bfs(s, entryCell(s), c);
  let n = 0;
  for (let i = 0; i < d.length; i++) if (d[i] >= 0) n++;
  if (n !== floorCount(s) - 1) return 'split';
  return null;
}

export function fill(s, c) {
  if (fillBlock(s, c)) return false;
  s.magic += fillRefund(s);
  s.floor[c] = 0;
  const it = s.mons[c];
  if (it && MONSTERS[it.k].reach === 'step') { s.inv.push(it); s.mons[c] = null; }
  s.ver++;
  return true;
}

export const isGate = (s, c) => c === entryCell(s) || c === throneCell(s);

// 置けるか：踏ませる魔物は床だけ。入口と魔王の部屋の前には置かない
export function canPut(s, k, c) {
  if (c < 0 || c >= s.w * s.h || isGate(s, c)) return false;
  if (MONSTERS[k].reach === 'step' && !s.floor[c]) return false;
  return true;
}

export const placedCount = (s) => s.mons.reduce((n, m) => n + (m ? 1 : 0), 0);
export const capOf = (s) => placeCap(s.rank);

// 手持ちの i 番をマス c へ。魔物がいれば手持ちと入れ替える。置ける数は評判で決まる
export function place(s, i, c) {
  const it = s.inv[i];
  if (!it || !canPut(s, it.k, c)) return false;
  if (!s.mons[c] && placedCount(s) >= capOf(s)) return false;
  s.inv.splice(i, 1);
  if (s.mons[c]) s.inv.push(s.mons[c]);
  s.mons[c] = it;
  s.ver++;
  return true;
}

export function unplace(s, c) {
  if (!s.mons[c]) return false;
  s.inv.push(s.mons[c]);
  s.mons[c] = null;
  s.ver++;
  return true;
}

// 置いた魔物を動かす（行き先に魔物がいれば入れ替え）
export function moveMon(s, a, b) {
  const A = s.mons[a], B = s.mons[b];
  if (!A || a === b || !canPut(s, A.k, b) || (B && !canPut(s, B.k, a))) return false;
  s.mons[a] = B; s.mons[b] = A;
  s.ver++;
  return true;
}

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

export function levelCost(s, k) { return lvCost(k, s.dex[k]?.lv || 1); }
// あまりを食べさせる：手持ちの1つ（★1・★2・★3）を消して、レベルが 1・3・9 上がる（重ねた数と同じ）
export function canFeed(s, k, r) {
  return !!s.dex[k] && s.dex[k].lv < LV_MAX && s.inv.some((x) => x.k === k && x.r === r);
}
export function feed(s, k, r) {
  if (!canFeed(s, k, r)) return false;
  const i = s.inv.findIndex((x) => x.k === k && x.r === r);
  s.inv.splice(i, 1);
  s.dex[k].lv = Math.min(LV_MAX, s.dex[k].lv + FEED_LV[r - 1]);
  s.ver++;
  return true;
}

export function levelUp(s, k) {
  const d = s.dex[k];
  if (!d || d.lv >= LV_MAX) return false;
  const cost = lvCost(k, d.lv);
  if (s.magic < cost) return false;
  s.magic -= cost;
  d.lv++;
  s.ver++;
  return true;
}

export function startAd(s, nowMs, minutes = s.adLen) {
  s.adLen = minutes;
  s.ad = { end: nowMs + minutes * 60000, len: minutes, done: false };
  s.stats.ads++;
  return true;
}

export function adLeftMs(s) {
  return s.ad.done ? 0 : Math.max(0, s.ad.end - s.clockMs);
}

// ---- 召喚（運はここだけ） ----

function rand(s) {
  let x = s.seed;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  s.seed = x || 1;
  return s.seed;
}

export function addMonster(s, k) {
  if (!s.dex[k]) s.dex[k] = { lv: 1, got: 0 };
  s.dex[k].got++;
  s.inv.push({ k, r: 1 });
}

export const gachaPool = (s) => MONSTER_IDS.filter((k) => !MONSTERS[k].boss && MONSTERS[k].tier <= s.rank);
export const pityLeft = (s) => PITY - s.sinceNew;

function pickRarity(s, pool) {
  const have = [1, 2, 3].filter((r) => pool.some((k) => MONSTERS[k].rar === r));
  const total = have.reduce((a, r) => a + RARITY[r].rate, 0);
  let x = rand(s) % total;
  for (const r of have) { if (x < RARITY[r].rate) return r; x -= RARITY[r].rate; }
  return have[0];
}

function pullOne(s) {
  const pool = gachaPool(s);
  const unowned = pool.filter((k) => !s.dex[k]);
  const from = s.sinceNew >= PITY - 1 && unowned.length ? unowned : pool;
  const r = pickRarity(s, from);
  const list = from.filter((k) => MONSTERS[k].rar === r);
  const k = list[rand(s) % list.length];
  const isNew = !s.dex[k];
  addMonster(s, k);
  s.sinceNew = isNew || !unowned.length ? 0 : s.sinceNew + 1; // 全部そろっている間は数えない（あと N 回が負にならない）
  s.pulls++;
  return { k, isNew };
}

// 召喚の値段（魔力）。いまの状態から
export const gachaCost = (s, ten = false) => gachaPrice(s.bought || 0, ten);

// how: 'one'（魔力1回）・'ten'（魔力10回）・'ticket'（札1枚で1回）・'ticket10'（札10枚で10回、おまけなし）
export function gacha(s, how) {
  const n = how === 'ten' || how === 'ticket10' ? 10 : 1;
  if (how === 'ticket' || how === 'ticket10') { if (s.tickets < n) return null; s.tickets -= n; }
  else {
    const price = gachaCost(s, how === 'ten');
    if (s.magic < price) return null;
    s.magic -= price;
    s.bought = (s.bought || 0) + n;
  }
  const out = [];
  for (let i = 0; i < n; i++) out.push(pullOne(s));
  return out;
}

// ---- 見込み（同じ計算で、冒険者1人がいまの組み方を通る） ----

export function traceHero(s, type, { rule = null, hp = 1e9, boss = false } = {}) {
  const t = {
    ...s,
    tick: 0, clockMs: 0, magic: 0, shout: 0, heroes: [], parties: [], drops: [],
    stats: { ...s.stats }, fame: 0, rank: RANK_MAX, log: [], bag: { magic: 0, tickets: 0, n: 0 }, dropNo: 1,
  };
  const p = { no: -1, queue: [], spawnIn: 0, left: 1, sum: { heroes: 1, dizzy: 0, throne: 0, magic: 0, maxCombo: 0, boss, bossDizzy: false } };
  t.parties.push(p);
  const h = makeHero(t, 0, -1, { type, boss, hp }, rule || (HEROES[type].route === 'follow' ? 'straight' : HEROES[type].route));
  t.heroes.push(h);
  const cells = [];
  let total = 0, hits = 0, maxCombo = 0, end = 'throne';
  for (let i = 0; i < 20000 && h.mode !== 'out'; i++) {
    t.tick++;
    const prevTo = h.to, prevMode = h.mode;
    moveHero(t, h, null);
    if (prevMode === 'walk' && h.t === 0 && h.from === prevTo && prevTo >= 0) cells.push(prevTo);
    const fx = [];
    surprise(t, h, fx);
    for (const e of fx) if (e.kind === 'hit') { total += e.amount; hits++; if (e.combo > maxCombo) maxCombo = e.combo; }
    if (h.mode === 'dizzy') { end = 'dizzy'; break; }
    if (h.mode === 'scared') break;
  }
  return { cells, total, hits, maxCombo, end, ticks: t.tick };
}

export function heroPos(s, h, frac = 0) {
  const ex = 1, tx = s.w - 2;
  const pt = (c) => {
    if (c === ENTRANCE) return [ex + 0.5, s.h + 0.7];
    if (c === THRONE) return [tx + 0.5, -1.2];
    return [(c % s.w) + 0.5, Math.floor(c / s.w) + 0.5];
  };
  const a = pt(h.from), b = pt(h.to);
  if (h.mode === 'dizzy' || h.mode === 'scared') return a;
  const stopped = h.mode === 'walk' && s.tick < h.stopUntil;
  const k = Math.min(1, (h.t + (stopped ? 0 : frac)) / h.dur);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
