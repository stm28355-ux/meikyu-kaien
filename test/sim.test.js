import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newGame, advance, step, catchUpClosed, lineup, startAd, dig, buy, place, merge, canMerge,
  swapRooms, setCommand, distances, throneCell, entryCell, traceHero,
} from '../src/core/sim.js';
import { TICK_MS, PARTY_COST, CLOSED_CAP_MS, HERO_IDS, PIECE_IDS, BOSS_EVERY } from '../src/core/data.js';

const T0 = Date.UTC(2026, 11, 16, 12, 0, 0);
const MIN = 60000;
const HOUR = 60 * MIN;
const clone = (s) => JSON.parse(JSON.stringify(s));

// テストだけで使う決まった数の並び（ゲームの中では乱数を使わない）
function seq(seed) {
  let x = seed >>> 0;
  return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
}

function richGame(seed) {
  const s = newGame(T0);
  const r = seq(seed);
  s.magic = 1e6;
  for (let i = 0; i < 40; i++) { const c = Math.floor(r() * s.w * s.h); dig(s, c); }
  for (let c = 0; c < s.grid.length; c++) {
    if (!s.grid[c] || r() < 0.3) continue;
    const k = PIECE_IDS[Math.floor(r() * PIECE_IDS.length)];
    s.grid[c].p = { k, r: 1 + Math.floor(r() * 3) };
  }
  return s;
}

test('まとめて進めても、小分けに進めても、1刻みずつでも同じになる', () => {
  for (const seed of [1, 2, 3]) {
    const a = richGame(seed);
    startAd(a, T0 + 5 * MIN, 15);
    const b = clone(a), c = clone(a);
    const end = T0 + 2 * HOUR + 1234;
    advance(a, end);
    const r = seq(seed + 100);
    let t = T0;
    while (t < end) { t = Math.min(end, t + Math.floor(r() * 90000)); advance(b, t); }
    const n = Math.floor((end - T0) / TICK_MS);
    for (let i = 0; i < n; i++) step(c);
    assert.deepEqual(b, a);
    assert.deepEqual(c, a);
    assert.ok(a.stats.parties > 50, `一団が来ている（${a.stats.parties}）`);
  }
});

test('閉じている間は12時間で止まる', () => {
  const a = newGame(T0), b = newGame(T0);
  const sa = catchUpClosed(a, T0 + 12 * HOUR);
  const sb = catchUpClosed(b, T0 + 30 * HOUR);
  assert.equal(sa.parties, sb.parties);
  assert.equal(a.magic, b.magic);
  assert.equal(b.clockMs, T0 + 30 * HOUR);
  assert.ok(sa.parties > 0);
});

test('来る速さは 宣伝中 > 宣伝のあと > 閉じている間', () => {
  const ad = newGame(T0); startAd(ad, T0, 600);
  const open = newGame(T0);
  const closed = newGame(T0);
  ad.meter = open.meter = closed.meter = 0;
  advance(ad, T0 + 4 * HOUR);
  advance(open, T0 + 4 * HOUR);
  advance(closed, T0 + 4 * HOUR, { closed: true });
  const [a, o, c] = [ad, open, closed].map((s) => s.stats.parties);
  assert.ok(a > o && o > c, `${a} > ${o} > ${c}`);
  // 一団が歩く時間があるので比はちょうど 4・10 にはならないが、近い
  assert.ok(o / c > 2 && o / c < 3, `宣伝のあと / 閉じている間 = ${(o / c).toFixed(2)}`);
});

test('顔ぶれは番号で決まり、10組ごとに大物', () => {
  assert.deepEqual(lineup(7), lineup(7));
  for (let no = 0; no < 40; no++) {
    const l = lineup(no);
    assert.equal(l.some((m) => m.boss), no % BOSS_EVERY === BOSS_EVERY - 1);
    assert.ok(l.length >= 2 && l.length <= 6);
  }
});

test('はじめの形で、落とし穴 → 下のスライム の連鎖が起きる', () => {
  const s = newGame(T0);
  const fx = [];
  advance(s, T0 + 2 * MIN, { fx });
  const chain = fx.find((e) => e.kind === 'hit' && e.piece === 'slime' && e.chain >= 1);
  assert.ok(chain, '連鎖したスライムの驚きがある');
});

test('どの形・どの勇者でも、一団は必ず帰る', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = richGame(seed);
    s.meter = PARTY_COST;
    for (let k = 0; k < 8; k++) {
      const no = s.partyNo;
      let guard = 0;
      while (s.partyNo === no || s.party) {
        step(s);
        assert.ok(++guard < 20000, `seed ${seed} の一団 ${no} が帰らない`);
      }
    }
  }
});

test('勇者の種類ごとに、ちがう道を通る', () => {
  // 4×4 を全部掘り、魔物を1つだけ置く
  const s = newGame(T0);
  s.magic = 1e6;
  for (let i = 0; i < 4; i++) for (let c = 0; c < 16; c++) dig(s, c);
  for (const c of s.grid) c.p = null;
  s.grid[10].p = { k: 'ghost', r: 1 }; // (2,2)
  const d = distances(s.grid, s.w, s.h, throneCell(s.w));
  const big = 999;
  const fighter = traceHero(s, 'fighter', { hp: big });
  const thief = traceHero(s, 'thief', { hp: big });
  const mage = traceHero(s, 'mage', { hp: big });
  assert.equal(fighter.cells.length, d[entryCell(s.w, s.h)] + 1, '剣士は近道');
  const thiefRooms = new Set(thief.cells).size;
  assert.ok(thiefRooms >= 10, `盗賊は寄り道して多くの部屋に寄る（${thiefRooms}）`);
  assert.ok(mage.cells.includes(10), '魔法使いは魔物の部屋へ寄る');
  assert.ok(!fighter.cells.includes(10) || d[10] + 1 === d[fighter.cells[fighter.cells.indexOf(10) - 1]]);
});

test('一団が中にいる間の組み直しは、次の一団から効く', () => {
  const s = newGame(T0);
  s.meter = PARTY_COST;
  step(s); // 一団が入る
  assert.ok(s.party);
  const live = JSON.stringify(s.party.live);
  swapRooms(s, 4, 9); // 落とし穴とスライムを入れ替える（中の一団には効かない）
  assert.equal(JSON.stringify(s.party.live), live);
  while (s.party) step(s);
  s.meter = PARTY_COST;
  step(s);
  assert.equal(JSON.stringify(s.party.live), JSON.stringify(s.grid));
});

test('同じ物を3つ重ねると必ず1段上がる', () => {
  const s = newGame(T0);
  s.magic = 1000;
  for (let i = 0; i < 3; i++) assert.ok(buy(s, 'slime'));
  assert.ok(canMerge(s, 'slime', 1));
  assert.ok(merge(s, 'slime', 1));
  assert.ok(s.inv.some((it) => it.k === 'slime' && it.r === 2));
  assert.ok(!canMerge(s, 'slime', 1));
  assert.ok(!buy(s, 'ghost'), 'まだ仲間になっていない物は呼べない');
});

test('大物を追い返すと、決まった順に新しい物が仲間になる', () => {
  const s = richGame(3);
  for (const c of s.grid) if (c) c.p = { k: 'ghost', r: 3 };
  s.partyNo = 9; // 次が大物
  s.meter = PARTY_COST;
  const fx = [];
  for (let i = 0; i < 5000 && s.stats.parties < 1; i++) step(s, false, fx);
  assert.equal(s.stats.bosses, 1);
  assert.equal(s.bossLevel, 1);
  assert.ok(s.unlocked.includes('ghost'));
  assert.ok(fx.some((e) => e.kind === 'reward' && e.piece === 'ghost'));
});

test('号令は次の一団の間だけ効く', () => {
  const s = newGame(T0);
  setCommand(s, 'hide');
  s.meter = PARTY_COST;
  step(s);
  assert.equal(s.party.cmd, 'hide');
  assert.equal(s.cmd, null);
});

test('部屋は、掘った部屋のとなりにだけ掘れる', () => {
  const s = newGame(T0);
  s.magic = 1000;
  assert.ok(!dig(s, 15)); // 右下は離れている
  assert.ok(dig(s, 6));   // (2,1) は (2,0) と (1,1) のとなり
  place(s, 0, 6);
  assert.equal(s.grid[6].p.k, 'bat');
});

test('勇者は全種類が顔ぶれに出る', () => {
  const seen = new Set();
  for (let no = 0; no < 20; no++) for (const m of lineup(no)) seen.add(m.type);
  assert.deepEqual([...seen].sort(), [...HERO_IDS].sort());
});

test('閉じていた間のまとめは、刻みと同じ計算', () => {
  const a = richGame(5), b = clone(a);
  catchUpClosed(a, T0 + 3 * HOUR);
  advance(b, T0 + 3 * HOUR, { closed: true });
  assert.deepEqual(a, b);
  assert.ok(CLOSED_CAP_MS === 12 * HOUR);
});
