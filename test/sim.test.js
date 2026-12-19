// 心臓部のテスト（作り直し版）。まとめて計算しても同じ・12時間で止まる・3段の速さ・顔ぶれ・必ず帰る・
// 道の選び方・届く所と間・好物と連鎖・掘る／埋める・置ける所・重ねる・召喚・広がる・一声・落とし物・見込み・
// 中身の数・おうえん・作戦・付かない状態・武闘家の道・食べさせる
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/sim.js';
import {
  PARTY_COST, RATE, BOSS_EVERY, MONSTERS, PITY, SHOUT_FULL, DROP_LIFE, partySize, MOVE, COMBO_GAP, START_TICKETS, placeCap,
  DEX_SIZE, BOSS_REWARDS, HEROES, STANCES, CHAPTERS, RANK_MAX, HERO_IDS, GACHA_PRICE, GACHA_CAP, gachaPrice,
} from '../src/core/data.js';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const clone = (o) => JSON.parse(JSON.stringify(o));

// 線で床を引いた迷宮を作る。lines は [[x,y],[x,y],...] の折れ線の並び
function maze(lines, mons = [], w = 16, h = 12) {
  const s = S.newGame(T0);
  s.w = w; s.h = h;
  s.floor = Array(w * h).fill(0);
  s.mons = Array(w * h).fill(null);
  s.inv = [];
  for (const pts of lines) {
    for (let i = 1; i < pts.length; i++) {
      let [x, y] = pts[i - 1];
      const [bx, by] = pts[i];
      while (true) {
        s.floor[y * w + x] = 1;
        if (x === bx && y === by) break;
        x += Math.sign(bx - x); y += Math.sign(by - y);
      }
    }
  }
  for (const [k, x, y, r = 1] of mons) { s.mons[y * w + x] = { k, r }; if (!s.dex[k]) s.dex[k] = { lv: 1, got: 1 }; }
  s.ver++;
  return s;
}
// 入口 (1,11) からまっすぐ上がって右へ、魔王の部屋の前 (14,0) へ
const LINE = [[1, 11], [1, 0], [14, 0]];

function busyGame() {
  const s = S.newGame(T0);
  s.magic = 5000;
  // 道を曲げて、魔物を詰める
  for (const [x, y] of [[3, 7], [4, 7], [5, 7], [6, 7]]) S.dig(s, S.cellAt(s, x, y));
  s.inv.push({ k: 'bucket', r: 1 }, { k: 'spin', r: 1 }, { k: 'ghost', r: 2 });
  s.dex.bucket = { lv: 1, got: 1 }; s.dex.spin = { lv: 1, got: 1 }; s.dex.ghost = { lv: 3, got: 3 };
  assert.ok(S.place(s, 0, S.cellAt(s, 1, 9)));         // 落とし穴
  assert.ok(S.place(s, 0, S.cellAt(s, 5, 6)));         // 水がめ
  assert.ok(S.place(s, 0, S.cellAt(s, 9, 3)));         // ぐるぐる床
  assert.ok(S.place(s, 0, S.cellAt(s, 4, 5)));         // おばけ★2
  S.startAd(s, T0, 50);
  return s;
}

test('まとめて計算しても、1秒ずつ・1刻みずつと同じ', () => {
  const a = busyGame(), b = clone(a), c = clone(a);
  S.advance(a, T0 + 40 * MIN);
  for (let t = T0; t < T0 + 40 * MIN; t += 1000) S.advance(b, t + 1000);
  for (let t = T0; t < T0 + 40 * MIN; t += 100) S.advance(c, t + 100);
  assert.ok(a.stats.parties > 20, `一団が来ている (${a.stats.parties})`);
  assert.ok(a.stats.dizzy > 0, '目を回した冒険者がいる');
  assert.deepEqual(clone(a), clone(b));
  assert.deepEqual(clone(a), clone(c));
});

test('閉じている間は12時間で止まる', () => {
  const a = S.newGame(T0), b = S.newGame(T0);
  const sumA = S.catchUpClosed(a, T0 + 20 * HOUR);
  S.advance(b, T0 + 12 * HOUR, { closed: true });
  assert.equal(sumA.countedMs, 12 * HOUR);
  assert.equal(a.stats.parties, b.stats.parties);
  assert.equal(a.clockMs, T0 + 20 * HOUR);
});

test('来る速さ：宣伝中 > 宣伝のあと > 閉じている間（1/4・1/10）', () => {
  const run = (mode) => {
    const s = S.newGame(T0);
    s.meter = 0;
    if (mode === 'ad') S.startAd(s, T0, 61);
    S.advance(s, T0 + HOUR, { closed: mode === 'closed' });
    return s.partyNo;
  };
  const ad = run('ad'), open = run('open'), closed = run('closed');
  assert.equal(ad, Math.floor((HOUR / 100) * RATE.ad / PARTY_COST));
  assert.ok(ad > open && open > closed);
  assert.ok(open / closed >= 2 && open / closed <= 3);
});

test('顔ぶれは番号で決まり、10組ごとに大物。人数は評判で増える', () => {
  assert.deepEqual(S.lineup(5, 1), S.lineup(5, 1));
  for (let no = 0; no < 40; no++) {
    const l = S.lineup(no, 1);
    assert.equal(l.length, partySize(1));
    assert.equal(l.some((m) => m.boss), no % BOSS_EVERY === BOSS_EVERY - 1);
  }
  assert.ok(S.lineup(0, 5).length > S.lineup(0, 1).length);
  assert.ok(S.lineup(0, 5)[0].hp > S.lineup(0, 1)[0].hp);
});

test('どの組み方でも、冒険者は必ず帰る（行き止まり・はまる・戻る）', () => {
  const layouts = [
    busyGame(),
    maze([LINE, [[1, 6], [8, 6], [8, 9]], [[1, 3], [5, 3]]], [['pit', 8, 9], ['spin', 5, 3], ['spin', 1, 5], ['slime', 2, 4], ['jackbox', 3, 0]]),
    maze([[[1, 11], [1, 9], [12, 9], [12, 7], [2, 7], [2, 5], [12, 5], [12, 3], [2, 3], [2, 1], [14, 1], [14, 0]]],
      [['spin', 6, 9], ['spin', 6, 7], ['goo', 6, 5], ['icicle', 6, 3], ['ghost', 7, 6], ['wisp', 7, 4]]),
  ];
  for (const s of layouts) {
    S.startAd(s, T0, 50);
    S.advance(s, T0 + 30 * MIN);
    assert.ok(s.stats.heroes > 50);
    s.meter = -1e12; // もう来ない
    S.advance(s, s.clockMs + 20 * MIN);
    assert.equal(s.heroes.length, 0, '中に残っている冒険者がいない');
    assert.equal(s.parties.length, 0);
  }
});

test('分かれ道：剣士は近道、盗賊は寄り道、魔法使いは魔物のそばへ', () => {
  // 本道のとちゅうに行き止まりの横道（4,6)-(8,6)。横道の先に魔物
  const s = maze([LINE, [[1, 6], [8, 6]]], [['rat', 8, 7]]);
  const side = S.cellAt(s, 8, 6);
  const f = S.traceHero(s, 'fighter');
  const th = S.traceHero(s, 'thief');
  const m = S.traceHero(s, 'mage');
  assert.ok(!f.cells.includes(side), '剣士は横道に入らない');
  assert.ok(th.cells.includes(side), '盗賊は横道の奥まで行く');
  assert.ok(m.cells.includes(side), '魔法使いは魔物のそばへ寄る');
  assert.equal(f.cells[f.cells.length - 1], S.throneCell(s));
  assert.equal(th.cells[th.cells.length - 1], S.throneCell(s));
  // 魔物がいなければ、魔法使いも近道
  const s2 = maze([LINE, [[1, 6], [8, 6]]]);
  assert.ok(!S.traceHero(s2, 'mage').cells.includes(S.cellAt(s2, 8, 6)));
});

test('届く所にいる間は、魔物の間ごとに何度でも驚く。ねばねばで遅くなると増える', () => {
  // まっすぐの道のわきに、まわり（3×3）の魔物。届く道は3マス = 12刻み
  const s = maze([LINE], [['shroom', 2, 6]]);
  const one = S.traceHero(s, 'fighter');
  const every = MONSTERS.shroom.every;
  assert.equal(one.hits, Math.ceil((3 * MOVE) / every), `驚いた回数 ${one.hits}`);
  // 手前にねばねば床：同じ所を2倍の時間かけて歩く
  const s2 = maze([LINE], [['shroom', 2, 6], ['goo', 1, 8]]);
  const two = S.traceHero(s2, 'fighter');
  assert.ok(two.hits - 1 > one.hits, `ねばねばで増える (${two.hits - 1} > ${one.hits})`);
});

test('好物の状態なら2倍、苦手のなかまなら2倍、続けて驚くと連鎖が伸びる', () => {
  const s = maze([LINE], [['candle', 2, 5]]);
  const h = { type: 'thief', st: {}, boss: false };
  const it = { k: 'candle', r: 1 };
  const plain = S.surpriseAmount(s, h, it, false, 1).amount;
  h.st.sticky = s.tick + 50;
  assert.equal(S.surpriseAmount(s, h, it, false, 1).amount, plain * 2);
  const ghost = S.surpriseAmount(s, { type: 'fighter', st: {} }, { k: 'ghost', r: 1 }, false, 1).amount;
  const ghostP = S.surpriseAmount(s, { type: 'priest', st: {} }, { k: 'ghost', r: 1 }, false, 1).amount;
  assert.ok(ghost > ghostP * 3, '剣士はおばけが苦手、僧侶は平気');
  assert.ok(S.surpriseAmount(s, { type: 'thief', st: {} }, it, false, 11).amount > plain, '連鎖で増える');
  // 魔物を詰めると連鎖が伸びる
  const dense = maze([LINE], [['rat', 0, 9], ['rat', 2, 8], ['rat', 0, 7], ['rat', 2, 6], ['rat', 0, 5], ['rat', 2, 4]]);
  assert.equal(S.traceHero(dense, 'fighter').maxCombo, 6, '6マス続けて驚く');
  void COMBO_GAP;
});

test('掘るのは床のとなりだけ。埋めると1枚分戻る。入口・魔王の部屋・ひと続きでなくなる所・冒険者がいる所は埋めない', () => {
  const s = S.newGame(T0);
  s.magic = 1000;
  assert.ok(!S.canDig(s, S.cellAt(s, 5, 11)), '床から離れた岩は掘れない');
  const c = S.cellAt(s, 2, 11);
  const m0 = s.magic, cost = S.nextDigCost(s);
  assert.ok(S.dig(s, c));
  assert.equal(s.magic, m0 - cost);
  assert.equal(S.fill(s, c), true);
  assert.equal(s.magic, m0, '埋めると敷いた分が戻る');
  assert.equal(S.fillBlock(s, S.entryCell(s)), 'gate');
  assert.equal(S.fillBlock(s, S.cellAt(s, 1, 10)), 'split', '道の途中は埋められない');
  S.dig(s, c);
  s.heroes.push({ from: c, to: c, mode: 'walk' });
  assert.equal(S.fillBlock(s, c), 'hero');
});

test('置ける所：踏ませる魔物は床だけ。ほかは岩にも床にも。入口と魔王の部屋の前には置かない', () => {
  const s = S.newGame(T0);
  const rock = S.cellAt(s, 6, 11), floor = S.cellAt(s, 1, 10);
  assert.equal(S.canPut(s, 'pit', rock), false);
  assert.equal(S.canPut(s, 'pit', floor), true);
  assert.equal(S.canPut(s, 'bat', rock), true);
  assert.equal(S.canPut(s, 'bat', floor), true);
  assert.equal(S.canPut(s, 'bat', S.entryCell(s)), false);
  assert.equal(S.canPut(s, 'bat', S.throneCell(s)), false);
});

test('置ける魔物の数は評判で決まる。いっぱいでも、置いた魔物の上なら入れ替えられる', () => {
  const s = S.newGame(T0);
  s.inv = Array.from({ length: 20 }, () => ({ k: 'bat', r: 1 }));
  let placed = S.placedCount(s);
  for (let x = 0; x < 16 && placed < placeCap(1); x++) if (S.place(s, 0, S.cellAt(s, x, 0))) placed++;
  assert.equal(S.placedCount(s), placeCap(1));
  assert.equal(S.place(s, 0, S.cellAt(s, 5, 11)), false, 'いっぱい');
  assert.ok(S.place(s, 0, S.cellAt(s, 2, 10)), '置いた魔物と入れ替え');
  assert.equal(S.placedCount(s), placeCap(1));
});

test('同じ物を3つ重ねると必ず1段上がる', () => {
  const s = S.newGame(T0);
  s.inv = [{ k: 'slime', r: 1 }, { k: 'slime', r: 1 }, { k: 'bat', r: 1 }, { k: 'slime', r: 1 }];
  assert.ok(S.canMerge(s, 'slime', 1));
  assert.ok(S.merge(s, 'slime', 1));
  assert.deepEqual(s.inv, [{ k: 'bat', r: 1 }, { k: 'slime', r: 2 }]);
  assert.equal(S.canMerge(s, 'slime', 2), false);
});

test('召喚：同じ種なら同じ結果。10回でまだいない魔物が必ず出る。札でも呼べる', () => {
  const a = S.newGame(T0, 123), b = S.newGame(T0, 123);
  a.magic = b.magic = 1e6;
  const ga = S.gacha(a, 'ten');
  assert.equal(ga.length, 10);
  assert.deepEqual(ga, S.gacha(b, 'ten'));
  for (let seed = 1; seed < 60; seed++) {
    const s = S.newGame(T0, seed);
    s.magic = 1e7;
    for (let i = 0; i < 6; i++) {
      const before = Object.keys(s.dex).length;
      const pool = S.gachaPool(s).filter((k) => !s.dex[k]).length;
      const got = S.gacha(s, 'ten');
      if (pool > 0) assert.ok(Object.keys(s.dex).length > before, `種${seed}：10回で新しい魔物`);
      assert.equal(got.length, 10);
    }
  }
  const s = S.newGame(T0);
  assert.equal(s.tickets, START_TICKETS);
  assert.equal(S.gacha(s, 'ticket').length, 1);
  assert.equal(s.tickets, START_TICKETS - 1);
  s.tickets = 9;
  assert.equal(S.gacha(s, 'ticket10'), null, '札10回は10枚いる');
  assert.equal(s.tickets, 9);
  s.tickets = 12;
  assert.equal(S.gacha(s, 'ticket10').length, 10);
  assert.equal(s.tickets, 2, '札10回はおまけなしで10枚');
  s.tickets = 0;
  assert.equal(S.gacha(s, 'ticket'), null);
  void PITY;
});

test('召喚の値段：魔力で召喚した回数で上がり、上限で止まる。評判と札では上がらない（12/19 人）', () => {
  const s = S.newGame(T0);
  const p0 = S.gachaCost(s);
  assert.equal(p0, GACHA_PRICE);
  assert.equal(S.gachaCost(s, true), p0 * 9, '10回は1回分おまけ');
  s.rank = 7;
  assert.equal(S.gachaCost(s), p0, '評判では上がらない');
  s.tickets = 10;
  S.gacha(s, 'ticket10');
  assert.equal(S.gachaCost(s), p0, '札では上がらない');
  s.magic = 1e9;
  S.gacha(s, 'one');
  assert.equal(s.bought, 1);
  assert.ok(S.gachaCost(s) > p0, '魔力で1回引くと上がる');
  const before = S.gachaCost(s);
  S.gacha(s, 'ten');
  assert.equal(s.bought, 11, '10回は10回と数える');
  assert.ok(S.gachaCost(s) > before);
  for (let n = 0; n < 5000; n += 50) assert.ok(gachaPrice(n) <= GACHA_CAP && gachaPrice(n + 50) >= gachaPrice(n));
  assert.equal(gachaPrice(100000), GACHA_CAP, '上限で止まる');
  // 1.0 の記録は、これまでの召喚の回数から数える
  const old = S.newGame(T0);
  delete old.bought;
  old.pulls = 40;
  assert.equal(S.migrate(old).bought, 40);
});

test('評判で広がる：床と魔物はそのまま、入口と魔王の部屋へ床がのびる', () => {
  const s = busyGame();
  S.advance(s, T0 + 5 * MIN);
  const before = S.floorCount(s);
  const mons = s.mons.filter(Boolean).length;
  const w2 = s.w + 2;
  assert.ok(S.expand(s, w2, s.h + 2));
  assert.equal(s.w, w2);
  assert.ok(S.floorCount(s) > before);
  assert.equal(s.mons.filter(Boolean).length, mons);
  assert.ok(S.distToThrone(s)[S.entryCell(s)] > 0, '入口から魔王の部屋へ行ける');
  s.meter = -1e12;
  S.advance(s, s.clockMs + 20 * MIN);
  assert.equal(s.heroes.length, 0, '広がった後も冒険者は帰る');
});

test('魔王の一声：たまったら、中の冒険者みんなが驚く', () => {
  const s = S.newGame(T0);
  S.startAd(s, T0, 25);
  S.advance(s, T0 + 30_000);
  const walking = s.heroes.filter((h) => S.heroCell(h) >= 0).length;
  assert.ok(walking > 0);
  assert.equal(S.shout(s), false, 'たまる前は押せない');
  s.shout = SHOUT_FULL;
  const fx = [];
  assert.ok(S.shout(s, fx));
  assert.equal(fx.filter((e) => e.kind === 'hit').length, walking);
  assert.equal(s.shout, 0);
});

test('落とし物：30秒で袋へ。拾うとすぐ入る。閉じている間は袋へ', () => {
  const s = S.newGame(T0);
  s.drops.push({ id: 0, c: 20, t: s.tick, kind: 'bag', amount: 50 }, { id: 1, c: 21, t: s.tick, kind: 'ticket', amount: 1 });
  s.nextDropId = 2;
  const m = s.magic;
  assert.ok(S.pick(s, 0));
  assert.equal(s.magic, m + 50);
  for (let i = 0; i < DROP_LIFE; i++) S.step(s);
  assert.equal(s.drops.length, 0);
  assert.equal(s.bag.tickets, 1);
  const t = s.tickets;
  S.openBag(s);
  assert.equal(s.tickets, t + 1);
  const c = busyGame();
  S.catchUpClosed(c, T0 + 6 * HOUR);
  assert.equal(c.drops.length, 0);
  assert.ok(c.bag.n > 0);
});

test('閉じていた間のまとめは、閉じている速さで進めたのと同じ', () => {
  const a = busyGame(), b = clone(a);
  S.catchUpClosed(a, T0 + 5 * HOUR);
  S.advance(b, T0 + 5 * HOUR, { closed: true });
  assert.deepEqual(clone(a), clone(b));
});

test('見込みは、本当に歩いた冒険者と同じ', () => {
  const s = busyGame();
  const first = S.lineup(0, s.rank)[0];
  const tr = S.traceHero(s, first.type, { hp: first.hp });
  const fx = [];
  S.advance(s, T0 + 3 * MIN, { fx });
  const mine = fx.filter((e) => e.id === 0 && e.kind === 'hit');
  assert.equal(mine.reduce((a, e) => a + e.amount, 0), tr.total);
  assert.equal(fx.some((e) => e.id === 0 && e.kind === 'dizzy'), tr.end === 'dizzy');
});

test('中身の数：魔物42（踏ませる魔物12・大物の当たり6）・冒険者8・作戦5・節目は評判の数', () => {
  const ids = Object.keys(MONSTERS);
  assert.equal(ids.length, DEX_SIZE);
  assert.equal(ids.filter((k) => MONSTERS[k].reach === 'step').length, 12);
  assert.equal(BOSS_REWARDS.length, 6);
  assert.equal(Object.keys(HEROES).length, 8);
  assert.equal(Object.keys(STANCES).length, 5);
  assert.equal(CHAPTERS.length, RANK_MAX);
  for (const k of ids) assert.ok(MONSTERS[k].tier >= 1 && MONSTERS[k].tier < RANK_MAX, `${k} は評判${RANK_MAX - 1}までに開く`);
  // 評判8では8種類の冒険者が来る
  const seen = new Set();
  for (let no = 0; no < 40; no++) for (const m of S.lineup(no, 8)) seen.add(m.type);
  assert.equal(seen.size, 8);
});

test('おうえん：応援する魔物の届く所にいる仲間は驚きが上がる（重なると足す）', () => {
  const s = maze([LINE], [['slime', 2, 5, 3]]);
  s.dex.slime.lv = 11;
  const c = S.cellAt(s, 2, 5);
  const h = { type: 'thief', st: {}, boss: false };
  const base = S.surpriseAmount(s, h, { k: 'slime', r: 3, c }, false, 1).amount;
  s.mons[S.cellAt(s, 3, 5)] = { k: 'imp', r: 1 }; s.dex.imp = { lv: 1, got: 1 }; s.ver++;
  assert.equal(S.boostOf(s, c), 25);
  assert.equal(S.boostOf(s, S.cellAt(s, 3, 5)), 0, '自分はおうえんしない');
  const up = S.surpriseAmount(s, h, { k: 'slime', r: 3, c }, false, 1).amount;
  assert.ok(Math.abs(up - base * 1.25) <= 1, `+25% (${base} → ${up})`);
  s.mons[S.cellAt(s, 3, 4)] = { k: 'imp', r: 1 }; s.ver++;
  assert.equal(S.boostOf(s, c), 50, '重なると足す');
});

test('作戦：大物ねらい（大物3倍・ふつう半分）、じっくり（好物3倍・状態が長い）。開く評判までは選べない', () => {
  const s = maze([LINE], [['slime', 2, 5]]);
  s.dex.slime.lv = 11;
  const it = { k: 'slime', r: 3, c: S.cellAt(s, 2, 5) };
  const norm = { type: 'thief', st: {}, boss: false }, boss = { type: 'thief', st: {}, boss: true };
  const a = S.surpriseAmount(s, norm, it, false, 1).amount;
  assert.equal(S.setStance(s, 'boss'), false, '評判1では大物ねらいはまだ');
  s.rank = 3;
  assert.ok(S.setStance(s, 'boss'));
  const near = (x, y, msg) => assert.ok(Math.abs(x - y) <= 2, `${msg} (${x} と ${y})`);
  near(S.surpriseAmount(s, boss, it, false, 1).amount, a * 3, '大物は3倍');
  near(S.surpriseAmount(s, norm, it, false, 1).amount, a / 2, 'ふつうは半分');
  assert.equal(S.setStance(s, 'slow'), false, '評判3ではじっくりはまだ');
  s.rank = 6;
  assert.ok(S.setStance(s, 'slow'));
  s.tick = 100;
  const stuck = { type: 'thief', st: { stuck: 999 }, boss: false };
  near(S.surpriseAmount(s, stuck, it, false, 1).amount, a * 3, '好物1つで3倍');
});

test('付かない状態：騎士はふらふらにならない（戻らない）', () => {
  const s = maze([LINE], [['spin', 1, 8]]);
  s.rank = 3;
  const f = S.traceHero(s, 'fighter');
  const k = S.traceHero(s, 'knight');
  assert.ok(f.cells.length > k.cells.length, `剣士は戻る (${f.cells.length} > ${k.cells.length})`);
  assert.equal(k.cells.length, new Set(k.cells).size, '騎士は同じマスを2度歩かない');
});

test('武闘家は、魔物の届く数が少ない分かれ道を選ぶ', () => {
  // 入口から上の道（左）と右の道（下）の2つで魔王の部屋へ。上の道の入口に魔物
  const s = maze([LINE, [[1, 11], [14, 11], [14, 0]]], [['shroom', 0, 9]]);
  const right = S.cellAt(s, 14, 11);
  assert.ok(!S.traceHero(s, 'fighter').cells.includes(right), '剣士は上の道');
  const m = S.traceHero(s, 'monk');
  assert.ok(m.cells.includes(right), '武闘家は魔物のいない右の道');
  assert.equal(m.cells[m.cells.length - 1], S.throneCell(s));
});

test('あまりを食べさせると、レベルが上がる（★1で1、★2で3）', () => {
  const s = maze([LINE]);
  s.dex.slime = { lv: 1, got: 3 };
  s.inv = [{ k: 'slime', r: 1 }, { k: 'slime', r: 2 }, { k: 'bat', r: 1 }];
  assert.ok(S.feed(s, 'slime', 1));
  assert.equal(s.dex.slime.lv, 2);
  assert.ok(S.feed(s, 'slime', 2));
  assert.equal(s.dex.slime.lv, 5);
  assert.equal(S.feed(s, 'slime', 1), false, 'もう手持ちにない');
  assert.deepEqual(s.inv, [{ k: 'bat', r: 1 }]);
});

test('評判8の冒険者（8種類）も、どの組み方でも必ず帰る', () => {
  const layouts = [
    maze([LINE, [[1, 6], [8, 6], [8, 9]], [[1, 3], [5, 3]], [[1, 11], [14, 11], [14, 0]]], [['pit', 8, 9], ['spin', 5, 3], ['spin', 1, 5], ['slime', 2, 4], ['jackbox', 3, 0], ['imp', 2, 6], ['shroom', 0, 9]]),
    maze([[[1, 11], [1, 9], [12, 9], [12, 7], [2, 7], [2, 5], [12, 5], [12, 3], [2, 3], [2, 1], [14, 1], [14, 0]]],
      [['spin', 6, 9], ['cushion', 6, 7], ['goo', 6, 5], ['icicle', 6, 3], ['ghost', 7, 6], ['flytrap', 7, 5]]),
  ];
  for (const s of layouts) {
    s.rank = 8;
    S.startAd(s, T0, 50);
    S.advance(s, T0 + 30 * MIN);
    const types = new Set(s.log.flatMap(() => []));
    void types;
    assert.ok(s.stats.heroes > 50);
    s.meter = -1e12;
    S.advance(s, s.clockMs + 20 * MIN);
    assert.equal(s.heroes.length, 0, '中に残っている冒険者がいない');
  }
  void HERO_IDS;
});


// ---- 見せる物の総点検：物語・表・呼び名が食い違わない ----
import { readFileSync, readdirSync } from 'node:fs';

test('節目の場面は、その評判で来る冒険者と開く作戦の名前を言う', () => {
  for (const [id, h] of Object.entries(HEROES)) {
    if (h.rank <= 1) continue;
    const text = CHAPTERS[h.rank - 1].lines.map((l) => l[1]).join('') + CHAPTERS[h.rank - 1].title;
    assert.ok(text.includes(h.name), `第${h.rank}話は${h.name}（${id}）のことを言う`);
  }
  for (const st of Object.values(STANCES)) {
    if (!st.rank) continue;
    assert.ok(CHAPTERS[st.rank - 1].lines.some((l) => l[1].includes(st.name)), `第${st.rank}話は作戦「${st.name}」のことを言う`);
  }
});

test('大物の当たりは評判の順に開き、召喚には出ない。召喚に出る魔物はいまの評判まで', () => {
  const tiers = BOSS_REWARDS.map((k) => MONSTERS[k].tier);
  assert.deepEqual(tiers, [...tiers].sort((a, b) => a - b));
  for (let rank = 1; rank <= RANK_MAX; rank++) {
    const s = S.newGame(T0); s.rank = rank;
    const pool = S.gachaPool(s);
    assert.ok(pool.every((k) => !MONSTERS[k].boss && MONSTERS[k].tier <= rank));
    assert.equal(pool.length, Object.values(MONSTERS).filter((m) => !m.boss && m.tier <= rank).length);
  }
});

test('呼び名：画面の言葉に「勇者」は出ない（冒険者の1種類の勇者と第8話だけ）', () => {
  const files = ['index.html', ...readdirSync('src/ui').filter((f) => f.endsWith('.js')).map((f) => `src/ui/${f}`)];
  for (const f of files) assert.ok(!readFileSync(f, 'utf8').includes('勇者'), `${f} に「勇者」がある`);
  CHAPTERS.forEach((ch, i) => {
    if (i === 7) return; // 第8話：本物の勇者さまが遊びに来る
    assert.ok(!(ch.title + ch.lines.map((l) => l[1]).join('')).includes('勇者'), `第${i + 1}話に「勇者」がある`);
  });
});

test('召喚の「あと N 回」は、出る魔物が全部そろった後に引いても 1〜10 のまま（下請けの確かめ 0.5.1 の7）', () => {
  const s = S.newGame(T0, 7); s.tickets = 400;
  for (let i = 0; i < 20; i++) S.gacha(s, 'ticket10');
  assert.ok(S.pityLeft(s) >= 1 && S.pityLeft(s) <= PITY);
  s.rank = 2;
  assert.ok(S.pityLeft(s) >= 1 && S.pityLeft(s) <= PITY);
});
