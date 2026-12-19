// タブ（組む画面）。ゲームの状態は1つで、タブと小窓が同じ物を見る（同じページの中なので共有はそのまま）
import { VERSION } from '../version.js';
import * as S from '../core/sim.js';
import {
  TICK_MS, MONSTERS, MONSTER_IDS, HEROES, HERO_IDS, ROUTES, STANCES, STANCE_IDS, STATUS, FAMILY, REACH, RARITY,
  AD_LENGTHS, MAX_RANK, SHOUT_FULL, FAME_STEPS, RANK_MAX, DEX_SIZE, GACHA_CAP, LV_MAX, FEED_LV,
  CHAPTERS, SIZES, BOSS_REWARDS, stanceOpen, placeCap, partySize, START_TICKETS, lvCost,
} from '../core/data.js';
import { now, TEST, skip, setSpeed, getSpeed, resetTestClock } from './clock.js';
import {
  load, save, wipe, exportText, importText, loadSettings, saveSettings, acquire, takeOver, whenAskedToYield,
} from './store.js';
import { render, moving, cellFromPoint, dropAt, reachCells } from './scene.js';
import { monSprite, monShadow, heroSprite, lordSprite, clerkSprite, dropSprite, spriteUrl, hasSprite } from './sprites.js';
import { pipSupported, openPip, updatePipHud } from './pip.js';
import { wake, play, setAudio } from './audio.js';
import { heroLine, immuneTag } from './text.js';
import { runSummon } from './summon.js';
import { mountHelp, figure } from './help.js';

const $ = (id) => document.getElementById(id);
const FRAME_MS = 1000 / 30;
const BIG_GAP_TICKS = 600; // 60秒より長く止まっていた（パソコンが眠ったなど）ときは、閉じていた間と同じに数えてお知らせを出す

const app = {
  s: null,
  fx: [],
  fxSeen: 0,
  active: false,
  dirty: true,
  pipDirty: true,
  pip: null,
  pipWasOpen: false,
  adEndGlow: false,
  sel: -1,         // 選んだマス
  selInv: null,    // 選んだ手持ち 'k:r'
  hoverInv: null,  // 手持ちの上にあるマウス 'k:r'（くわしくの欄に出す）
  hover: -1,
  hoverDrop: -1,
  paint: null,     // マップをなぞる：{ mode: 'dig'|'fill'|'move', from, moved }
  routeKey: '',    // 道を出している冒険者 'next:3' か 'all:knight'
  heroTab: 'next', // 冒険者の欄：次の一団 'next'・みんなの道 'all'
  settings: loadSettings(),
  lastSave: 0,
  lastSide: '',

  fmt(n) { return Math.floor(n).toLocaleString('ja-JP'); },
  // ボタンの中の大きな数は縮める（1.2万・3.4億）
  short(n) {
    n = Math.floor(n);
    if (n >= 1e8) return `${+(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}億`;
    if (n >= 1e4) return `${+(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}万`;
    return n.toLocaleString('ja-JP');
  },
  frac() { return Math.max(0, Math.min(0.999, (now() - this.s.clockMs) / TICK_MS)); },

  update() {
    if (!this.active) return;
    const t = now();
    const n = Math.floor((t - this.s.clockMs) / TICK_MS);
    if (n <= 0) return;
    if (n > BIG_GAP_TICKS) {
      // ワーカーの時計は裏でも止まらないので、60秒より長い空きは眠っていた間（閉じていた間と同じ速さ・12時間まで）
      const sum = S.catchUpClosed(this.s, t);
      this.fx.length = 0; this.fxSeen = 0;
      if (sum) {
        sum.open = true;
        if (this.s.ad.done && this.s.ad.end && t - this.s.ad.end < sum.awayMs) this.adEndGlow = true;
        sum.bag = S.openBag(this.s);
        showAway(sum);
      }
    } else {
      S.advance(this.s, t, { fx: this.fx });
      this.handleFx();
      // R3：タブを見ている間は、30秒で袋に入った落とし物もすぐ入る
      if (this.s.bag.n && !document.hidden) collectBag();
    }
    this.dirty = true;
    if (t - this.lastSave > 10000) this.store();
  },

  handleFx() {
    const fx = this.fx;
    for (let i = this.fxSeen; i < fx.length; i++) {
      const e = fx[i];
      if (e.kind === 'hit') play('hit', e);
      else if (e.kind === 'dizzy') play(e.boss ? 'bossWin' : 'dizzy');
      else if (e.kind === 'party') { if (e.boss) play('boss'); }
      else if (e.kind === 'adEnd') { this.adEndGlow = true; play('adEnd'); toast('宣伝の区切りが終わりました。召喚の札を1枚もらいました'); }
      else if (e.kind === 'reward') {
        play('bossWin');
        toast(`大物を追い返した！ 当たり：<b>${MONSTERS[e.k].name}</b>が仲間になりました`, e.k);
        refreshSide(true);
      } else if (e.kind === 'bossWin') {
        const nk = S.nextReward(this.s);
        toast(`大物を追い返した！${nk ? `（次の当たりは評判${MONSTERS[nk].tier}から）` : ''}`);
      } else if (e.kind === 'rank') {
        play('rank');
        toast(rankNews(e.rank));
        refreshSide(true);
        setTimeout(maybeStory, 1200);
      } else if (e.kind === 'drop') play('drop');
      else if (e.kind === 'shout') play('shout');
    }
    // 古いお知らせは捨てる（大きな知らせは長めに残す）
    const keepFrom = this.s.tick - 62;
    let w = 0;
    for (const e of fx) if (e.t >= keepFrom) fx[w++] = e;
    fx.length = w;
    if (fx.length > 500) fx.splice(0, fx.length - 500);
    this.fxSeen = fx.length;
  },

  store() {
    if (!this.active) return;
    this.lastSave = now();
    save(this.s);
  },

  act(fn) {
    if (!this.active) return false;
    this.update();
    const ok = fn(this.s);
    this.dirty = true; this.pipDirty = true;
    this.store();
    refreshSide(true);
    refreshHud(true);
    if (this.pip) updatePipHud(this, this.pip, true);
    return ok;
  },

  shout() { if (this.act((s) => S.shout(s, this.fx))) this.handleFx(); },
  pick(id) {
    const d = this.act((s) => S.pick(s, id, this.fx));
    if (d) { play('pick'); this.handleFx(); }
  },
  seenAdEnd() { this.adEndGlow = false; refreshHud(true); },

  pipClosed() {
    this.pip = null;
    this.pipWasOpen = true;
    this.store();
    refreshHud(true);
    if (this.active) toast('小窓が閉じました。上の「小窓をもう一度開く」で開けます');
  },
};

// ---- はじめる ----

async function boot() {
  $('ver').textContent = `v${VERSION}${TEST ? '（試し）' : ''}`;
  $('favicon').href = spriteUrl('lord:false', lordSprite(false));
  setAudio(app.settings);
  document.addEventListener('pointerdown', () => wake(), true);
  document.addEventListener('keydown', () => wake(), true);
  whenAskedToYield(() => {
    if (!app.active) return;
    app.store();
    app.active = false;
    app.pip?.win.close();
    showDialog('<h2>別のタブに移りました</h2><p>このタブは止めました。続きは、あとから開いたタブで遊べます。</p>', [{ label: 'このタブで続ける（読み込み直す）', fn: () => location.reload() }], { closable: false });
  });
  const ok = await acquire(lost);
  if (!ok) {
    showDialog('<h2>別のタブで遊んでいます</h2><p>同じ迷宮を2つのタブで動かすと、記録が食い違います。</p>', [
      { label: 'こちらで遊ぶ', primary: true, fn: async () => { closeDialog(); if (await takeOver(lost)) start(); } },
    ], { closable: false });
    return;
  }
  start();
}

function lost() {
  if (!app.active) return;
  app.active = false;
  app.pip?.win.close();
  showDialog('<h2>別のタブに移りました</h2><p>このタブは止めました。続きは、あとから開いたタブで遊べます。</p>', [{ label: 'このタブで続ける（読み込み直す）', fn: () => location.reload() }], { closable: false });
}

function start() {
  const t = now();
  const saved = load();
  app.s = saved ? S.migrate(saved) : S.newGame(t, (t ^ (Math.random() * 2 ** 31)) >>> 0);
  app.fx = []; app.fxSeen = 0;
  if (saved) {
    const sum = S.catchUpClosed(app.s, t);
    if (sum && sum.awayMs > 60000) {
      if (app.s.ad.done && app.s.ad.end && app.s.ad.end > t - sum.awayMs) app.adEndGlow = true;
      sum.bag = S.openBag(app.s);
      showAway(sum);
    } else collectBag();
  } else {
    showWelcome();
  }
  app.active = true;
  if (saved) setTimeout(maybeStory, 600);
  app.store();
  initTab();
  heartbeat();
  requestAnimationFrame(tabLoop);
}

// 袋の落とし物：タブに戻ったら入る
function collectBag() {
  const b = S.openBag(app.s);
  if (!b) return;
  toast(`落とし物を${b.n}個拾いました${b.magic ? `：<span class="ico-magic"></span><b>+${app.fmt(b.magic)}</b>` : ''}${b.tickets ? `　召喚の札 <b>+${b.tickets}</b>` : ''}`);
  refreshHud(true);
}

// ワーカーの時計は、裏のタブでも間引かれにくい（12/16 の調査：小窓がない裏のタブでも 10回/秒）
function heartbeat() {
  let lastHud = 0;
  const beat = () => {
    app.update();
    const t = performance.now();
    if (t - lastHud > 250) {
      lastHud = t;
      if (!document.hidden) { refreshHud(); refreshSide(); }
      if (app.pip) updatePipHud(app, app.pip);
    }
  };
  try {
    const src = 'setInterval(() => postMessage(0), 100);';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = beat;
  } catch {
    setInterval(beat, 100);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) app.store();
    else { app.update(); if (app.active) app.act(() => true); collectBag(); setTimeout(maybeStory, 400); }
  });
  window.addEventListener('pagehide', () => app.store());
}

// ---- タブの絵 ----

let lastFrame = 0;
let mapInfo = null;
function tabLoop(t) {
  requestAnimationFrame(tabLoop);
  if (document.hidden || !app.active) return; // 裏の間はタブの絵を描かない
  if (t - lastFrame < FRAME_MS - 2) return;
  app.update();
  const blink = app.sel >= 0 || app.selInv || app.hover >= 0;
  if (!moving(app.s, app.fx) && !app.dirty && !blink) return;
  lastFrame = t;
  app.dirty = false;
  mapInfo = render($('map'), app.s, { frac: app.frac(), fx: app.fx, sel: app.sel, ...overlay(), hoverDrop: app.hoverDrop });
}

function invIndex(key) {
  if (!key) return -1;
  const [k, r] = key.split(':');
  return app.s.inv.findIndex((it) => it.k === k && it.r === Number(r));
}

// 置く前の影・届く所・道
function overlay() {
  const s = app.s;
  const o = {};
  const route = routeCells();
  if (route) o.route = route;
  if (app.selInv && app.hover >= 0) {
    const k = app.selInv.split(':')[0];
    o.ghost = { k, c: app.hover, ok: S.canPut(s, k, app.hover) };
    o.reach = reachCells(s, k, app.hover);
  } else if (app.paint?.mode === 'move' && app.paint.moved && app.hover >= 0) {
    const k = s.mons[app.paint.from]?.k;
    if (k) { o.ghost = { k, c: app.hover, ok: S.canPut(s, k, app.hover) }; o.reach = reachCells(s, k, app.hover); }
  } else if (app.sel >= 0 && s.mons[app.sel]) o.reach = reachCells(s, s.mons[app.sel].k, app.sel);
  else if (app.hover >= 0 && s.mons[app.hover]) o.reach = reachCells(s, s.mons[app.hover].k, app.hover);
  return o;
}

// ---- 見込み（次の一団の冒険者が、いまの組み方を通ると） ----

let fcKey = '';
let fcRows = [];
function forecast() {
  const s = app.s;
  const next = S.nextLineup(s);
  const key = [s.ver, s.rank, s.stance, s.partyNo].join('|');
  if (key === fcKey) return fcRows;
  fcKey = key;
  const rows = [];
  let prevRule = null;
  for (const m of next) {
    let rule = HEROES[m.type].route;
    if (rule === 'follow') rule = prevRule || 'straight';
    prevRule = rule;
    const id = `${m.type}:${m.boss}:${rule}`;
    const row = rows.find((r) => r.id === id);
    if (row) { row.n++; continue; }
    const tr = S.traceHero(s, m.type, { rule, boss: m.boss });
    rows.push({ id, type: m.type, boss: m.boss, rule, hp: m.hp, n: 1, total: tr.total, cells: tr.cells });
  }
  fcRows = rows;
  return rows;
}

// 道の選び方の言葉（みんなの道の僧侶は、ひとりで来た時の道を見せる）
function routeText(r) {
  return r.rule === 'follow' ? '前の仲間と同じ選び方（ひとりなら近道。出ている道は近道）' : ROUTES[r.rule];
}

// みんなの道：来るようになった冒険者が、ひとりでいまの組み方を通ったとき
let faKey = '';
let faRows = [];
function forecastAll() {
  const s = app.s;
  const key = [s.ver, s.rank, s.stance].join('|');
  if (key === faKey) return faRows;
  faKey = key;
  faRows = S.heroTypes(s.rank).map((type) => {
    const route = HEROES[type].route;
    const rule = route === 'follow' ? 'straight' : route;
    const tr = S.traceHero(s, type, { rule });
    return { id: type, type, boss: false, rule: route, hp: S.heroHp(type, s.rank), n: 1, total: tr.total, cells: tr.cells };
  });
  return faRows;
}

function routeRow() {
  if (!app.routeKey) return null;
  const [tab, id] = app.routeKey.split(':');
  return tab === 'next' ? forecast()[Number(id)] : forecastAll().find((r) => r.type === id);
}
function routeCells() {
  const r = routeRow();
  return r ? [S.entryCell(app.s), ...r.cells] : null;
}

// ---- タブの操作 ----

function cellOf(e) {
  if (!mapInfo) return -1;
  const r = $('map').getBoundingClientRect();
  const dpr = devicePixelRatio || 1;
  return cellFromPoint(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
}
function dropOf(e) {
  if (!mapInfo) return null;
  const r = $('map').getBoundingClientRect();
  const dpr = devicePixelRatio || 1;
  return dropAt(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
}

function initTab() {
  const map = $('map');
  map.addEventListener('pointerdown', (e) => {
    const s = app.s;
    const d = dropOf(e);
    if (d && e.button === 0) { app.pick(d.id); return; }
    const c = cellOf(e);
    if (c < 0) { app.sel = -1; app.selInv = null; refreshSide(true); return; }
    map.setPointerCapture(e.pointerId);
    if (e.button === 2) { app.paint = { mode: 'fill', from: c, moved: false, last: -1 }; paintAt(c, true); return; }
    if (app.selInv) { placeAt(c); return; }
    if (s.mons[c]) { app.paint = { mode: 'move', from: c, moved: false, x: e.clientX, y: e.clientY }; return; }
    app.paint = { mode: 'dig', from: c, moved: false, last: -1 };
    paintAt(c, true);
  });
  map.addEventListener('pointermove', (e) => {
    const c = cellOf(e);
    const d = dropOf(e);
    const hd = d ? d.id : -1;
    if (c !== app.hover || hd !== app.hoverDrop) { app.hover = c; app.hoverDrop = hd; app.dirty = true; mapHint(); }
    map.style.cursor = d ? 'pointer' : app.selInv ? 'copy' : '';
    const p = app.paint;
    if (!p) return;
    if (p.mode === 'move') { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 6) p.moved = true; return; }
    if (c >= 0 && c !== p.last) { p.moved = p.moved || c !== p.from; paintAt(c, false); }
  });
  map.addEventListener('pointerup', (e) => {
    const p = app.paint; app.paint = null;
    if (!p) return;
    const c = cellOf(e);
    if (p.mode === 'move') {
      if (p.moved && c >= 0 && c !== p.from) {
        const k = app.s.mons[p.from]?.k;
        if (app.act((s) => S.moveMon(s, p.from, c))) { app.sel = c; play('click'); }
        else if (k) toast(putWhy(k));
      } else selectTile(p.from);
      app.dirty = true;
      return;
    }
    if (p.mode === 'dig' && !p.moved && !p.dug) selectTile(p.from);
  });
  map.addEventListener('pointerleave', () => { app.hover = -1; app.hoverDrop = -1; app.dirty = true; mapHint(); });
  map.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('resize', () => { app.dirty = true; });

  $('ad-len').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.act((s) => { s.adLen = Number(b.dataset.min); return true; });
  });
  $('ad-start').addEventListener('click', () => {
    app.act((s) => S.startAd(s, now(), s.adLen));
    app.adEndGlow = false; play('click'); refreshHud(true);
  });
  $('ring').addEventListener('click', () => app.seenAdEnd());
  $('pip-open').addEventListener('click', togglePip);
  $('btn-gacha').addEventListener('click', () => showGacha());
  $('btn-dex').addEventListener('click', () => showDex());
  $('btn-settings').addEventListener('click', showSettings);
  $('fame').addEventListener('click', () => showRoad());
  $('hero-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.heroTab = b.dataset.tab; app.routeKey = ''; app.dirty = true; play('click'); refreshSide(true);
  });
  $('goal').addEventListener('click', () => showRoad());
  $('btn-glossary').addEventListener('click', () => showHelp());
  initHandDrag();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { app.sel = -1; app.selInv = null; app.routeKey = ''; app.dirty = true; refreshSide(true); mapHint(); }
  });
  if (TEST) initTest();
  refreshHud(true);
  refreshSide(true);
  mapHint();
}

// なぞった所を掘る／埋める
function paintAt(c, first) {
  const s = app.s, p = app.paint;
  p.last = c;
  if (p.mode === 'dig') {
    if (!s.floor[c] && S.canDig(s, c)) {
      if (app.act((st) => S.dig(st, c))) { p.dug = true; play('dig'); }
      else if (first) { toast('魔力が足りません'); }
    }
  } else if (p.mode === 'fill') {
    if (first && s.mons[c]) { app.act((st) => S.unplace(st, c)); play('click'); p.mode = 'none'; return; }
    if (s.floor[c] && !s.mons[c]) {
      const why = S.fillBlock(s, c);
      if (!why) { app.act((st) => S.fill(st, c)); play('fill'); }
      else if (first) toast(FILL_WHY[why]);
    }
  }
}
const FILL_WHY = {
  gate: '入口と魔王の部屋の前は埋められません',
  hero: '冒険者が立っている所は、いまは埋められません',
  split: '床がひと続きでなくなるので、ここは埋められません（道の先から埋めます）',
  floor: '',
};

function placeAt(c) {
  const i = invIndex(app.selInv);
  if (i < 0) { app.selInv = null; refreshSide(true); return; }
  const k = app.s.inv[i].k;
  if (!S.canPut(app.s, k, c)) { toast(putWhy(k)); return; }
  if (!app.s.mons[c] && S.placedCount(app.s) >= S.capOf(app.s)) {
    toast(`置ける魔物は ${S.capOf(app.s)} まで（評判で増えます）。置いた魔物の上に置くと入れ替わります`);
    return;
  }
  app.act((s) => S.place(s, i, c));
  play('place');
  app.sel = c;
  if (invIndex(app.selInv) < 0) app.selInv = null;
  refreshSide(true);
}

function putWhy(k) {
  return MONSTERS[k].reach === 'step' ? `${MONSTERS[k].name}は踏ませる魔物なので、床に置きます` : '入口と魔王の部屋の前には置けません';
}

function selectTile(c) {
  app.sel = app.sel === c ? -1 : c;
  app.dirty = true;
  refreshSide(true);
}

// マップの下の「押すと何が起きるか」
function mapHint() {
  const s = app.s, c = app.hover, el = $('map-hint');
  if (!s) return;
  const ico = '<span class="ico-magic"></span>';
  let t = '';
  if (app.selInv) {
    const k = app.selInv.split(':')[0];
    t = c >= 0 ? (S.canPut(s, k, c) ? `押す：${MONSTERS[k].name}を置く` : '<em>ここには置けません</em>') : `${MONSTERS[k].name}を置くマスを押す（Esc でやめる）`;
  } else if (app.paint?.mode === 'move' && app.paint.moved) {
    const k = s.mons[app.paint.from]?.k;
    t = k && c >= 0 ? (S.canPut(s, k, c) ? `離す：${MONSTERS[k].name}をここへ動かす${s.mons[c] && c !== app.paint.from ? '（入れ替える）' : ''}` : '<em>ここには置けません</em>') : '';
  } else if (app.hoverDrop >= 0) t = '押す：落とし物を拾う';
  else if (c < 0) t = '岩をなぞると床を敷く／魔物はドラッグで動かす／右クリックで埋める・手持ちへ戻す';
  else if (s.mons[c]) t = `押す：${MONSTERS[s.mons[c].k].name}を見る　ドラッグ：動かす　右クリック：手持ちへ戻す`;
  else if (s.floor[c]) {
    const why = S.fillBlock(s, c);
    t = why ? `床　<em>${why === 'gate' ? '入口・魔王の部屋の前' : why === 'hero' ? '冒険者がいる' : 'ここを埋めると道が切れる'}</em>` : `右クリック：埋める（${ico}${S.fillRefund(s)} 戻る）`;
  } else if (S.canDig(s, c)) t = `押す・なぞる：床を敷く（${ico}${S.nextDigCost(s)}）`;
  else t = '岩　床のとなりだけ敷けます';
  el.innerHTML = t;
}

// 手持ちをマスへドラッグして置く。
// 画像はブラウザ自体のドラッグを始めないようにする（始まると指を離した合図が来ず、影が残る：0.3.0 の不具合）
function initHandDrag() {
  let d = null;
  const end = () => { d?.ghost?.remove(); d = null; };
  document.addEventListener('dragstart', (e) => e.preventDefault());
  $('hand-list').addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const chip = e.target.closest('.hcard'); if (!chip) return;
    end();
    d = { key: chip.dataset.key, x: e.clientX, y: e.clientY, ghost: null, src: chip.querySelector('img')?.src, id: e.pointerId };
  });
  const cancel = () => {
    if (d?.ghost) { app.selInv = null; app.dirty = true; refreshSide(true); mapHint(); }
    end();
  };
  document.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    if (!(e.buttons & 1)) { cancel(); return; } // 離したのに合図が来なかった

    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.ghost = document.createElement('img');
      d.ghost.src = d.src; d.ghost.className = 'drag-ghost';
      document.body.append(d.ghost);
      app.selInv = d.key; app.dirty = true;
    }
    if (d.ghost) { d.ghost.style.left = `${e.clientX}px`; d.ghost.style.top = `${e.clientY}px`; }
  });
  document.addEventListener('pointerup', (e) => {
    if (!d || e.pointerId !== d.id) return;
    const was = d; d = null;
    if (!was.ghost) return;
    was.ghost.remove();
    suppressClick = performance.now() + 250;
    const map = $('map');
    const r = map.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { app.selInv = null; refreshSide(true); return; }
    const c = cellOf(e);
    if (c >= 0) placeAt(c);
    app.selInv = null; refreshSide(true);
  });
}
let suppressClick = 0; // この時刻までの押しは、ドラッグを離した合図なので無視する

async function togglePip() {
  if (!pipSupported) return;
  if (app.pip) { app.pip.win.close(); return; }
  try {
    app.pip = await openPip(app);
    if (!app.settings.pipOnce) { app.settings.pipOnce = true; saveSettings(app.settings); }
    app.pipDirty = true;
    refreshHud(true);
    toast('小窓を開きました。このタブは裏に置いたままにしてください（タブを閉じると小窓も閉じます）');
  } catch (err) {
    console.warn(err);
  }
}

// ---- 上の帯 ----

const RING_LEN = 2 * Math.PI * 18;
let lastHudKey = '';
function refreshHud(force = false) {
  const s = app.s;
  if (!s) return;
  const left = S.adLeftMs(s);
  const key = [Math.floor(s.magic), s.tickets, s.fame, Math.ceil(left / 1000), s.adLen, app.adEndGlow, !!app.pip, app.pipWasOpen].join('|');
  if (!force && key === lastHudKey) return;
  lastHudKey = key;
  $('magic').textContent = s.magic >= 1e8 ? app.short(s.magic) : app.fmt(s.magic);
  $('magic').parentElement.title = `魔力 ${app.fmt(s.magic)}：冒険者を驚かせるとたまる。床・レベル・召喚に使う`;
  $('tickets').textContent = s.tickets;
  const lo = FAME_STEPS[s.rank - 1], hi = FAME_STEPS[s.rank];
  $('rank').textContent = `評判 ${s.rank}`;
  $('fame-bar').style.width = hi ? `${Math.min(100, ((s.fame - lo) / (hi - lo)) * 100)}%` : '100%';
  $('fame').title = hi ? `評判：目を回して帰った冒険者で上がる（次まで ${hi - s.fame}）` : '評判：いちばん上';
  const total = s.ad.len * 60000 || 1;
  const frac = s.ad.done ? 0 : left / total;
  const ring = $('ring');
  ring.querySelector('.ring-fg').style.strokeDasharray = `${RING_LEN * frac} ${RING_LEN}`;
  ring.querySelector('.ring-text').textContent = s.ad.done ? (app.adEndGlow ? '!' : '') : String(Math.ceil(left / 60000));
  ring.classList.toggle('glow', app.adEndGlow);
  ring.classList.toggle('on', !s.ad.done);
  if (s.ad.done) {
    $('ad-left').textContent = app.adEndGlow ? '宣伝が終わりました' : '宣伝していない';
    $('ad-rate').textContent = '冒険者はゆっくり来る';
  } else {
    const sec = Math.ceil(left / 1000);
    $('ad-left').textContent = `残り ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    $('ad-rate').textContent = '冒険者がたくさん来る';
  }
  for (const b of $('ad-len').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.min) === s.adLen);
  $('ad-start').textContent = s.ad.done ? `宣伝する（${s.adLen}分）` : `やり直す（${s.adLen}分）`;
  $('ad-start').classList.toggle('attn', s.ad.done && !s.stats.ads);
  $('btn-gacha').classList.toggle('attn', s.tickets > 0 || s.magic >= S.gachaCost(s, true));
  $('gacha-badge').textContent = s.tickets > 0 ? s.tickets : '';
  const pb = $('pip-open');
  pb.disabled = !pipSupported;
  pb.title = pipSupported ? '右下に浮く小窓で、迷宮を眺める' : 'このブラウザでは小窓が使えません（Chrome か Edge で開いてください）。このタブの画面で遊べます';
  pb.querySelector('span').textContent = app.pip ? '小窓を閉じる' : app.pipWasOpen ? '小窓をもう一度開く' : '小窓で見る';
  pb.classList.toggle('attn', !app.pip && (app.pipWasOpen || (!app.settings.pipOnce && !s.ad.done && pipSupported)));
}

// ---- 横の欄 ----

const stars = (r) => '★'.repeat(r);
function monImg(k, cls = '') {
  return `<img class="spr ${cls}" src="${spriteUrl(`m:${k}`, monSprite(k))}" alt="" draggable="false">`;
}
function shadowImg(k, cls = '') {
  return `<img class="spr ${cls}" src="${spriteUrl(`s:${k}`, monShadow(k))}" alt="" draggable="false">`;
}
function heroImg(type, boss = false) {
  return `<img class="spr hero ${boss ? 'boss' : ''}" src="${spriteUrl(`h:${type}:${boss}`, heroSprite(type, boss))}" alt="" draggable="false">`;
}
const statusTag = (st) => `<span class="st" style="--c:${STATUS[st].color}">${STATUS[st].name}</span>`;
const famTag = (f) => `<span class="fam" style="--c:${FAMILY[f].color}">${FAMILY[f].name}</span>`;
const rarFrame = (k) => `rar${MONSTERS[k].rar}`;

function reachMini(reach, cls = '') {
  const cells = REACH[reach].cells;
  let html = `<span class="reach-mini ${cls}" title="届く所：${REACH[reach].name}">`;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const on = cells.some(([a, b]) => a === x && b === y);
    html += `<i class="${on ? (x === 0 && y === 0 ? 'me' : 'on') : ''}"></i>`;
  }
  return html + '</span>';
}

// 横の欄は、欄ごとに変わった時だけ作り直す（魔力のように細かく変わる物は、作り直さずに書き換える）
const sideKeys = {};
function part(name, key, force, fn) {
  if (!force && sideKeys[name] === key) return;
  sideKeys[name] = key;
  fn();
}

function refreshSide(force = false) {
  const s = app.s;
  if (!s) return;

  // 冒険者：次の一団と見込み・みんなの道
  const tab = app.heroTab;
  const rows = tab === 'next' ? forecast() : forecastAll();
  part('next', [tab, tab === 'next' ? fcKey : faKey, app.routeKey, S.partiesToBoss(s.partyNo)].join('|'), force, () => {
    for (const b of $('hero-tabs').querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === tab);
    $('next-list').innerHTML = rows.map((r, i) => {
      const H = HEROES[r.type];
      const ok = r.total >= r.hp;
      const pct = Math.min(100, Math.round((r.total / r.hp) * 100));
      const key = tab === 'next' ? `next:${i}` : `all:${r.type}`;
      return `<button class="hchip ${ok ? 'ok' : ''} ${r.boss ? 'boss' : ''} ${app.routeKey === key ? 'on' : ''}" data-key="${key}" title="${r.boss ? '大物の' : ''}${heroLine(r.type, routeText(r))}。押すと通る道を出す">
        <span class="hchip-img">${heroImg(r.type, r.boss)}${r.n > 1 ? `<small>×${r.n}</small>` : ''}${H.immune.map((x) => `<i class="imm" style="--c:${STATUS[x].color}"></i>`).join('')}</span>
        <span class="fc"><span class="fc-bar"><i style="width:${pct}%"></i></span><em>${app.fmt(Math.min(r.total, 9999999))}<small>/${app.fmt(r.hp)}</small></em></span>
        <span class="fc-end">${ok ? '<i class="ico-dizzy"></i>' : '<i class="ico-throne"></i>'}</span>
      </button>`;
    }).join('');
    for (const b of $('next-list').querySelectorAll('.hchip')) {
      b.addEventListener('click', () => { app.routeKey = app.routeKey === b.dataset.key ? '' : b.dataset.key; app.dirty = true; refreshSide(true); });
    }
    const tb = S.partiesToBoss(s.partyNo);
    $('next-boss').innerHTML = tb === 0 ? '<b class="boss-now">次は大物！</b>' : `大物まで ${tb} 組`;
    const rr = routeRow();
    $('next-hint').title = rr ? heroLine(rr.type, routeText(rr)) : '';
    $('next-hint').innerHTML = rr ? `<b>${rr.boss ? '大物の' : ''}${HEROES[rr.type].name}</b><span class="nh-route">：${routeText(rr)}</span>${immuneTag(rr.type)}`
      : tab === 'next' ? '数字は、いまの組み方で驚く見込み／元気。押すと通る道が出る。'
        : `評判${s.rank}の冒険者がひとりで通ったとき。押すと通る道が出る。`;
  });

  // 目標（マップの左上）
  part('goal', [s.rank, s.fame, s.bossCount].join('|'), force, () => goalHtml(s));

  // 作戦と一声
  part('stance', [s.stance, s.rank].join('|'), force, () => {
    $('stance-list').innerHTML = STANCE_IDS.map((id) => {
      const open = stanceOpen(id, s.rank);
      return `<button class="cmd ${s.stance === id ? 'on' : ''} ${open ? '' : 'locked'}" data-id="${id}" title="${STANCES[id].name}：${STANCES[id].text}${open ? '' : `（評判${STANCES[id].rank}から）`}" ${open ? '' : 'disabled'}><i class="ico-stance-${id}"></i><b>${open ? STANCES[id].name : `評判${STANCES[id].rank}`}</b></button>`;
    }).join('');
    $('stance-text').textContent = s.stance ? `${STANCES[s.stance].name}：${STANCES[s.stance].text}` : '作戦を1つ選ぶと、変えるまで続きます';
    for (const b of $('stance-list').querySelectorAll('button')) b.addEventListener('click', () => { play('click'); app.act((st) => S.setStance(st, b.dataset.id)); });
    $('shout-row').innerHTML = `<button class="shout-btn"><img src="${spriteUrl('lord:true', lordSprite(true))}" alt=""><span><b>魔王の一声</b><small></small></span><span class="shout-bar"><i></i></span></button>`;
    $('shout-row').querySelector('button').addEventListener('click', () => app.shout());
  });
  const ready = S.shoutReady(s);
  const sb = $('shout-row').querySelector('button');
  sb.classList.toggle('ready', ready);
  sb.disabled = !ready;
  sb.title = ready ? '押すと、中の冒険者みんなが驚く' : `冒険者を驚かせるほどたまる（あと ${SHOUT_FULL - s.shout} 回）`;
  sb.querySelector('small').textContent = ready ? '押すと、みんなが驚く' : `あと ${SHOUT_FULL - s.shout} 回`;
  sb.querySelector('.shout-bar i').style.width = `${Math.round((s.shout / SHOUT_FULL) * 100)}%`;

  // くわしく（手持ちに乗せた魔物 → 選んだ手持ち → 選んだマス の順に出す）
  const c = app.sel;
  const it = c >= 0 ? s.mons[c] : null;
  const invKey = app.hoverInv || app.selInv;
  const ik = invKey ? invKey.split(':')[0] : '';
  part('tile', [c, s.ver, invKey, ik ? s.dex[ik]?.lv : '', c >= 0 ? s.floor[c] : '', it ? `${it.k}${it.r}${s.dex[it.k]?.lv}` : '', c >= 0 && !it && s.floor[c] ? S.fillBlock(s, c) : '', S.floorCount(s)].join('|'), force, () => {
    const t = invKey ? invHtml(s, invKey) : tileHtml(s, c);
    $('tile-title').innerHTML = t.title;
    $('tile-info').innerHTML = t.html;
    const ti = $('tile-info');
    ti.querySelector('[data-act="dig"]')?.addEventListener('click', () => { if (app.act((st) => S.dig(st, app.sel))) play('dig'); });
    ti.querySelector('[data-act="fill"]')?.addEventListener('click', () => { if (app.act((st) => S.fill(st, app.sel))) play('fill'); });
    ti.querySelector('[data-act="unplace"]')?.addEventListener('click', () => { app.act((st) => S.unplace(st, app.sel)); play('click'); });
    ti.querySelector('[data-act="level"]')?.addEventListener('click', (e) => { if (app.act((st) => S.levelUp(st, e.currentTarget.dataset.k))) play('level'); });
    ti.querySelector('[data-act="merge"]')?.addEventListener('click', (e) => mergeKey(e.currentTarget.dataset.key));
    ti.querySelector('[data-act="feed"]')?.addEventListener('click', (e) => feedKey(e.currentTarget.dataset.key));
    ti.querySelector('[data-act="feedall"]')?.addEventListener('click', (e) => feedKey(e.currentTarget.dataset.key, true));
    ti.querySelector('[data-act="levelmax"]')?.addEventListener('click', (e) => levelMax(e.currentTarget.dataset.k));
  });

  // 手持ち（同じ物はまとめる）
  part('hand', JSON.stringify([s.inv, app.selInv, S.placedCount(s), s.rank]), force, () => {
    $('hand-cap').textContent = `置いた魔物 ${S.placedCount(s)} / ${S.capOf(s)}`;
    $('hand-cap').classList.toggle('full', S.placedCount(s) >= S.capOf(s));
    const groups = [];
    for (const x of s.inv) {
      const key2 = `${x.k}:${x.r}`;
      const g = groups.find((y) => y.key === key2);
      if (g) g.n++; else groups.push({ key: key2, k: x.k, r: x.r, n: 1 });
    }
    groups.sort((a, b) => MONSTER_IDS.indexOf(a.k) - MONSTER_IDS.indexOf(b.k) || b.r - a.r);
    $('hand-list').innerHTML = groups.length ? groups.map((g) => `<button class="hcard ${rarFrame(g.k)} ${app.selInv === g.key ? 'on' : ''} ${MONSTERS[g.k].reach === 'step' ? 'step' : ''}" data-key="${g.key}" aria-label="${MONSTERS[g.k].name}${stars(g.r)}">
        <span class="hc-img">${monImg(g.k)}<span class="hc-star r${g.r}">${stars(g.r)}</span>${g.n > 1 ? `<em>×${g.n}</em>` : ''}</span>
        ${S.canMerge(s, g.k, g.r) ? `<span class="hc-up" data-merge title="3つ重ねて★${g.r + 1}にする">★↑</span>` : ''}
        <span class="hc-pow">${reachMini(MONSTERS[g.k].reach, 'tiny')}${MONSTERS[g.k].cheer ? `<b class="cheer">+${MONSTERS[g.k].cheer}%</b>` : `<b>${S.monPower(s, g.k, g.r)}</b>`}</span>
      </button>`).join('')
      : '<p class="hint">手持ちはありません。上の「召喚」で魔物を呼べます。</p>';
    for (const b of $('hand-list').querySelectorAll('.hcard')) {
      b.addEventListener('click', (e) => {
        if (performance.now() < suppressClick) { suppressClick = 0; return; }
        if (e.target.closest('[data-merge]')) { mergeKey(b.dataset.key); return; }
        app.selInv = app.selInv === b.dataset.key ? null : b.dataset.key;
        app.sel = -1; app.dirty = true; refreshSide(true); mapHint();
      });
      b.addEventListener('pointerenter', () => { app.hoverInv = b.dataset.key; refreshSide(); });
      b.addEventListener('pointerleave', () => { if (app.hoverInv === b.dataset.key) { app.hoverInv = null; refreshSide(); } });
    }
    let nm = 0;
    for (const k of MONSTER_IDS) for (let r = 1; r < MAX_RANK; r++) if (S.canMerge(s, k, r)) nm++;
    $('merge-list').innerHTML = nm ? `<button class="btn merge" id="merge-all" title="★を上げられる魔物を全部重ねる">★↑ 全部重ねる（${nm}）</button>` : '';
    $('merge-all')?.addEventListener('click', () => {
      app.act((st) => { let any = false; for (let r = 1; r < MAX_RANK; r++) for (const k of MONSTER_IDS) while (S.canMerge(st, k, r)) { S.merge(st, k, r); any = true; } return any; });
      play('level'); toast('★を上げました');
    });
  });

  updateCosts(document);
}

// 魔力の要るボタン：足りないあいだは押せない（作り直さずに書き換える）
function updateCosts(root) {
  for (const b of root.querySelectorAll('[data-cost]')) {
    const short = Number(b.dataset.cost) - Math.floor(app.s.magic);
    if (b.dataset.tip === undefined) b.dataset.tip = b.title;
    b.disabled = short > 0;
    b.title = short > 0 ? `魔力が足りません（あと ${app.fmt(short)}）` : b.dataset.tip;
  }
}

function monDetail(s, k, r = 1) {
  const M = MONSTERS[k];
  const d = s.dex[k];
  const lv = d?.lv || 1;
  const amount = S.monPower(s, k, r);
  const weakBy = Object.keys(HEROES).filter((t) => HEROES[t].weak === M.fam).map((t) => heroImg(t)).join('');
  const toughBy = Object.keys(HEROES).filter((t) => HEROES[t].tough === M.fam).map((t) => heroImg(t)).join('');
  return `<div class="mon-head"><span class="mon-big ${rarFrame(k)}">${monImg(k, 'big')}</span><div>
      <p class="mon-name"><b>${M.name}</b> <small class="rar-name" style="--c:${RARITY[M.rar].color}">${RARITY[M.rar].name}</small> <span class="gold">${stars(r)}</span></p>
      <p>${famTag(M.fam)} Lv <b>${lv}</b>　<small class="hint">届く所 <b>${REACH[M.reach].name}</b>${M.reach === 'step' ? '（床に置く）' : ''}</small></p>
      <p class="mon-stat"><i class="ico-pow"></i>1回 <b>${amount}</b>　<small>${(M.every / 10).toFixed(1)}秒ごと</small></p>
    </div>${reachMini(M.reach)}</div>
    ${M.cheer ? `<p class="mon-line cheer"><i class="ico-note"></i>おうえん：届く所の仲間の驚き <b>+${M.cheer}%</b></p>` : ''}
    ${M.applies || M.likes.length ? `<p class="mon-line">${M.applies ? `付ける ${statusTag(M.applies)}` : ''}${M.likes.length ? `${M.applies ? '　' : ''}好物 ${M.likes.map(statusTag).join('')}<small>の冒険者に${s.stance === 'slow' ? '3倍（じっくり）' : '2倍'}</small>` : ''}</p>` : ''}
    ${weakBy || toughBy ? `<p class="mon-line who">${weakBy ? `苦手 ${weakBy}` : ''}${toughBy ? `　平気 ${toughBy}` : ''}</p>` : ''}`;
}

// いまの魔力で上げられるレベルの数
function levelsAffordable(s, k) {
  let lv = s.dex[k].lv, m = s.magic, n = 0;
  while (lv < LV_MAX) { const c = lvCost(k, lv); if (m < c) break; m -= c; lv++; n++; }
  return n;
}

function levelBtn(s, k) {
  const d = s.dex[k];
  if (!d) return '';
  if (d.lv >= LV_MAX) return '<span class="hint">レベルはいちばん上（30）</span>';
  const cost = S.levelCost(s, k);
  const n = levelsAffordable(s, k);
  return `<button class="btn primary" data-act="level" data-k="${k}" data-cost="${cost}" ${s.magic < cost ? 'disabled' : ''} title="レベルを上げる（Lv${d.lv}→${d.lv + 1}、魔力 ${app.fmt(cost)}）。同じ魔物みんなに効く">Lv+1（<span class="ico-magic"></span>${app.short(cost)}）</button>`
    + (n >= 2 ? `<button class="btn" data-act="levelmax" data-k="${k}" title="いまの魔力で上げられるだけ上げる（Lv${d.lv}→${d.lv + n}）">Lv${d.lv + n}まで</button>` : '');
}

function mergeKey(key) {
  const [k, rs] = key.split(':');
  const r = Number(rs);
  if (!app.act((st) => S.merge(st, k, r))) return;
  play('level');
  const nk = `${k}:${r + 1}`;
  if (app.selInv === key) app.selInv = invIndex(key) >= 0 ? key : nk;
  if (app.hoverInv === key) app.hoverInv = null;
  toast(`${MONSTERS[k].name}が <b>${stars(r + 1)}</b> になりました（1回の驚き <b>${S.monPower(app.s, k, r + 1)}</b>）`, k);
  refreshSide(true);
}

function levelMax(k) {
  const lv = app.s.dex[k].lv;
  if (!app.act((st) => { let n = 0; while (S.levelUp(st, k)) n++; return n > 0; })) return;
  play('level');
  toast(`${MONSTERS[k].name}が Lv<b>${lv}</b> → Lv<b>${app.s.dex[k].lv}</b> になりました`, k);
}

function feedKey(key, all = false) {
  const [k, rs] = key.split(':');
  const r = Number(rs);
  const lv = app.s.dex[k].lv;
  if (!app.act((st) => { let n = 0; while (S.feed(st, k, r)) { n++; if (!all) break; } return n > 0; })) return;
  play('level');
  if (invIndex(key) < 0) { if (app.selInv === key) app.selInv = null; if (app.hoverInv === key) app.hoverInv = null; }
  toast(`${MONSTERS[k].name}が Lv<b>${lv}</b> → Lv<b>${app.s.dex[k].lv}</b> になりました（みんなに効きます）`, k);
  refreshSide(true);
}

function invHtml(s, key) {
  if (invIndex(key) < 0) return tileHtml(s, -1);
  const [k, rs] = key.split(':');
  const r = Number(rs);
  const n = s.inv.filter((x) => x.k === k && x.r === r).length;
  const next = r < MAX_RANK ? `<small class="hint">${n >= 3 ? '3つあるので★を上げられます' : `あと${3 - n}つで★${r + 1}`}</small>` : '';
  const up = S.canMerge(s, k, r) ? `<button class="btn merge-one" data-act="merge" data-key="${key}" title="3つ重ねて★${r + 1}にする（1回の驚き ${S.monPower(s, k, r + 1)}）">★${r + 1}に</button>` : '';
  const room = LV_MAX - s.dex[k].lv;
  const feed = S.canFeed(s, k, r) ? `<button class="btn feed" data-act="feed" data-key="${key}" title="この1つを食べさせて、${MONSTERS[k].name}みんなのレベルを上げる">食べる +${Math.min(FEED_LV[r - 1], room)}</button>`
    + (n > 1 && !S.canMerge(s, k, r) && room > FEED_LV[r - 1] ? `<button class="btn feed" data-act="feedall" data-key="${key}" title="この段の${n}つを全部食べさせる">全部 +${Math.min(FEED_LV[r - 1] * n, room)}</button>` : '') : '';
  return { title: `くわしく <small>手持ち ×${n} ${next}</small>`, html: `${monDetail(s, k, r)}<div class="row-btns">${levelBtn(s, k)}${feed}${up}</div>` };
}

function tileHtml(s, c) {
  const ico = '<span class="ico-magic"></span>';
  if (c < 0) {
    return { title: 'くわしく', html: '<p class="hint">マスや手持ちの魔物を押すと、ここに中身が出ます。</p><ul class="howto small"><li>岩をなぞる：床を敷いて道をのばす</li><li>右クリックでなぞる：床を埋める</li><li>手持ちをマスへドラッグ（押してからマスでも）：魔物を置く</li><li>魔物をドラッグ：動かす</li></ul>' };
  }
  const [x, y] = S.cellXY(s, c);
  const where = c === S.entryCell(s) ? '入口' : c === S.throneCell(s) ? '魔王の部屋の前' : '';
  const it = s.mons[c];
  if (it) {
    return { title: 'くわしく <small>置いた魔物</small>', html: `${monDetail(s, it.k, it.r)}<div class="row-btns">${levelBtn(s, it.k)}<button class="btn" data-act="unplace">手持ちへ戻す</button></div>` };
  }
  if (s.floor[c]) {
    const why = S.fillBlock(s, c);
    return {
      title: where || '床',
      html: `<p class="hint">(${x + 1}, ${y + 1}) 冒険者が歩く床。魔物も置けます。</p>${why ? `<p class="hint">${why === 'gate' ? '入口と魔王の部屋の前は埋められません。' : why === 'hero' ? '冒険者が立っている間は埋められません。' : 'ここを埋めると床がひと続きでなくなります。'}</p>`
        : `<button class="btn" data-act="fill">埋める（${ico}${S.fillRefund(s)} 戻る）</button>`}`,
    };
  }
  if (S.canDig(s, c)) {
    const cost = S.nextDigCost(s);
    return { title: '岩', html: `<p class="hint">(${x + 1}, ${y + 1}) 魔物を置けます（踏ませる魔物は床だけ）。</p><button class="btn primary" data-act="dig" data-cost="${cost}" ${s.magic < cost ? 'disabled' : ''}>床を敷く（${ico}${app.fmt(cost)}）</button>` };
  }
  return { title: '岩', html: `<p class="hint">(${x + 1}, ${y + 1}) 床のとなりだけ敷けます。魔物は置けます（踏ませる魔物は床だけ）。</p>` };
}

// ---- 召喚 ----

let stopSummon = null;
function showGacha(results = null) {
  const s = app.s;
  stopSummon?.(); stopSummon = null;
  const pool = S.gachaPool(s);
  const unowned = pool.filter((k) => !s.dex[k]);
  const ico = '<span class="ico-magic"></span>';
  const priceTip = S.gachaCost(s) >= GACHA_CAP ? `魔力の値段は ${GACHA_CAP.toLocaleString('ja-JP')} で止まっています` : `魔力の値段は、魔力で召喚するほど少しずつ上がり、${GACHA_CAP.toLocaleString('ja-JP')} で止まります（評判では上がりません）`;
  const info = `<div class="g-top">
      <div class="g-rates">${[1, 2, 3].map((r) => `<span class="rar-pill" style="--c:${RARITY[r].color}">${RARITY[r].name} ${RARITY[r].rate}%</span>`).join('')}</div>
      <div class="g-pity">${unowned.length ? `あと <b>${S.pityLeft(s)}</b> 回で、まだいない魔物が必ず出ます` : 'いまの評判で出る魔物は、全部そろいました'}</div>
    </div>`;
  const poolHtml = `<div class="g-pool">${pool.map((k) => s.dex[k] ? `<span class="g-pool-m ${rarFrame(k)}" title="${MONSTERS[k].name}">${monImg(k)}</span>` : `<span class="g-pool-m ${rarFrame(k)}" title="まだいない魔物">${shadowImg(k)}</span>`).join('')}</div>
    <p class="hint">同じ魔物が出たら手持ちに増えます。3つ重ねると★が上がり、あまりは食べさせてレベルを上げられます。${MONSTER_IDS.some((k) => !MONSTERS[k].boss && MONSTERS[k].tier > s.rank) ? '評判が上がると、出る魔物が増えます。' : '召喚に出る魔物は、これで全部です。'}</p>`;
  showDialog(`<h2>召喚 <small>魔物を呼ぶ</small></h2>
    ${results ? '<div id="g-show"></div><p class="g-sum" id="g-sum"></p>' : info + poolHtml}
    <div class="g-btns ${results ? 'wait' : ''}">
      <div class="g-col"><span class="g-col-h"><i class="ico-ticket"></i>札 <b>${s.tickets}</b>枚</span>
        <button class="btn g-btn" data-how="ticket" ${s.tickets < 1 ? 'disabled title="札がありません"' : ''}>1回<small><i class="ico-ticket"></i>1枚</small></button>
        <button class="btn g-btn ${s.tickets >= 10 ? 'primary' : ''}" data-how="ticket10" ${s.tickets < 10 ? `disabled title="札が足りません（10枚いる。あと${10 - s.tickets}枚）"` : ''}>10回<small><i class="ico-ticket"></i>10枚</small></button>
      </div>
      <div class="g-col"><span class="g-col-h">${ico}魔力</span>
        <button class="btn g-btn" data-how="one" ${s.magic < S.gachaCost(s) ? 'disabled title="魔力が足りません"' : `title="${priceTip}"`}>1回<small>${ico}${app.fmt(S.gachaCost(s))}</small></button>
        <button class="btn g-btn ${s.tickets < 10 ? 'primary' : ''}" data-how="ten" ${s.magic < S.gachaCost(s, true) ? 'disabled title="魔力が足りません"' : `title="${priceTip}"`}>10回<small>${ico}${app.fmt(S.gachaCost(s, true))}（1回分おまけ）</small></button>
      </div>
    </div>`, [{ label: '閉じる' }]);
  $('dialog').classList.add('wide', 'gacha-dlg');
  for (const b of $('dialog').querySelectorAll('.g-btn')) {
    b.addEventListener('click', () => {
      const got = app.act((st) => S.gacha(st, b.dataset.how));
      if (got) showGacha(got);
    });
  }
  if (!results) return;
  const btns = $('dialog').querySelector('.g-btns');
  stopSummon = runSummon($('g-show'), results, {
    play,
    cardHtml: (r) => `${monImg(r.k, 'big')}<b>${MONSTERS[r.k].name}</b><span class="g-pow"><i class="ico-pow"></i>${S.monPower(s, r.k, 1)}</span>${r.isNew ? '<em class="new">NEW</em>' : '<small>★の材料</small>'}`,
    onDone: () => {
      btns.classList.remove('wait');
      const nNew = results.filter((r) => r.isNew).length;
      const best = Math.max(...results.map((r) => MONSTERS[r.k].rar));
      $('g-sum').innerHTML = (nNew ? `<b class="new-sum">新しい仲間 ${nNew}体！</b>` : '新しい仲間はいませんでした。★の材料にしましょう') + (best === 3 ? '　<b class="gold">金が出た！</b>' : '');
      refreshSide(true);
    },
  });
}

// ---- 道のり（目標）と節目の場面 ----

// 評判が上がったお知らせ：その評判で開いた物だけを書く
function rankNews(r) {
  const u = unlocksOf(r);
  const got = [];
  if (u.party > partySize(r - 1)) got.push(`一団が${u.party}人に`);
  got.push(`置ける魔物が${u.cap}に`);
  if (u.mons.length) got.push(`召喚に新しい魔物${u.mons.length}`);
  if (u.heroes.length) got.push(`${u.heroes.map((h) => HEROES[h].name).join('・')}が来る`);
  if (u.stances.length) got.push(`作戦「${u.stances.map((id) => STANCES[id].name).join('・')}」`);
  if (u.size) got.push(`迷宮が${u.size[1]}×${u.size[2]}に`);
  if (u.boss.length) got.push('大物の当たりが1つ開く');
  return `評判が <b>${r}</b> に上がりました！ ${got.join('・')}（札+1）`;
}

// その評判で開く物
function unlocksOf(r) {
  return {
    mons: MONSTER_IDS.filter((k) => MONSTERS[k].tier === r && !MONSTERS[k].boss),
    boss: BOSS_REWARDS.filter((k) => MONSTERS[k].tier === r),
    heroes: HERO_IDS.filter((h) => HEROES[h].rank === r),
    stances: STANCE_IDS.filter((id) => (STANCES[id].rank || 1) === r),
    size: SIZES.find(([x]) => x === r),
    cap: placeCap(r),
    party: partySize(r),
  };
}

function getsHtml(s, r, { small = false } = {}) {
  const u = unlocksOf(r);
  const mon = (k) => s.dex[k] ? monImg(k, small ? 'tiny2' : '') : shadowImg(k, small ? 'tiny2' : '');
  const parts = [];
  if (u.mons.length) parts.push(`<span class="gets-mons" title="召喚に出る魔物 ${u.mons.length}">${u.mons.map(mon).join('')}</span>`);
  if (u.boss.length) parts.push(`<span class="gets-boss" title="大物を追い返すと仲間になる">${u.boss.map(mon).join('')}${small ? '' : '<small>大物の当たり</small>'}</span>`);
  if (u.heroes.length && r > 1) parts.push(`<span class="gets-heroes" title="新しい冒険者">${u.heroes.map((h) => heroImg(h)).join('')}<small>${u.heroes.map((h) => HEROES[h].name).join('・')}</small>${u.heroes.map((h) => immuneTag(h)).join('')}</span>`);
  if (small) return parts.join('');
  if (u.stances.length && r > 1) parts.push(...u.stances.map((id) => `<span class="tag stance"><i class="ico-stance-${id}"></i>作戦「${STANCES[id].name}」</span>`));
  if (u.size && r > 1) parts.push(`<span class="tag grow">迷宮が ${u.size[1]}×${u.size[2]} に広がる</span>`);
  parts.push(`<span class="tag">置ける魔物 ${u.cap}</span>`, `<span class="tag">一団 ${u.party}人</span>`);
  return parts.join('');
}

// マップの左上：次の節目まで
function goalHtml(s) {
  const el = $('goal');
  if (s.rank >= RANK_MAX) {
    el.innerHTML = `<span class="goal-k">道のり</span><b>三つ星迷宮！ 完成しました</b><small>押すと道のりと場面</small>`;
    el.classList.add('done');
    return;
  }
  el.classList.remove('done');
  const r = s.rank + 1;
  const lo = FAME_STEPS[s.rank - 1], hi = FAME_STEPS[s.rank];
  const left = hi - s.fame;
  el.innerHTML = `<span class="goal-k">次の節目</span>
    <span class="goal-main"><b>評判${r}「${CHAPTERS[r - 1].title}」</b><span class="goal-bar"><i style="width:${Math.min(100, ((s.fame - lo) / (hi - lo)) * 100)}%"></i></span><small>あと <em>${app.fmt(left)}</em>（目を回して帰ると +1・大物 +10）</small></span>
    <span class="goal-gets">${getsHtml(s, r, { small: true })}</span>`;
}

function showRoad() {
  const s = app.s;
  const rows = CHAPTERS.map((ch, i) => {
    const r = i + 1;
    const st = r <= s.rank ? 'done' : r === s.rank + 1 ? 'now' : 'todo';
    const need = FAME_STEPS[i];
    return `<div class="road-row ${st}">
      <span class="road-no">${r}</span>
      <div class="road-body">
        <p class="road-h"><b>${ch.title}</b> <small>${r === 1 ? 'はじまり' : `評判の数 ${app.fmt(need)}`}${st === 'now' ? `（あと ${app.fmt(need - s.fame)}）` : ''}</small>${r === RANK_MAX ? '<span class="tag fin">完成</span>' : ''}</p>
        <div class="road-gets">${getsHtml(s, r)}</div>
      </div>
      ${st === 'done' ? `<button class="btn small" data-replay="${r}">場面</button>` : st === 'now' ? '<span class="road-next">次</span>' : ''}
    </div>`;
  }).join('');
  const bossHave = BOSS_REWARDS.filter((k) => s.dex[k]).length;
  const nextBoss = S.nextReward(s);
  showDialog(`<h2>道のり <small>評判 ${s.rank} / ${RANK_MAX}　評判${RANK_MAX}で三つ星迷宮（完成）。評判の数は、目を回して帰った冒険者（大物は10）</small></h2>
    <div class="road-side">
      <div class="road-goal"><b>大物の当たり</b> <small>${bossHave} / ${BOSS_REWARDS.length}</small>
        <div class="gets-mons">${BOSS_REWARDS.map((k) => s.dex[k] ? monImg(k) : shadowImg(k)).join('')}</div>
        <small>${!nextBoss ? '全部そろいました' : s.rank >= MONSTERS[nextBoss].tier ? '次の大物を追い返すと、新しい金の魔物が仲間に' : `評判${MONSTERS[nextBoss].tier}から、大物を追い返すと新しい金の魔物が仲間に`}</small></div>
      <div class="road-goal"><b>図鑑</b> <small>${Object.keys(s.dex).length} / ${DEX_SIZE}</small>
        <span class="road-bar"><i style="width:${(Object.keys(s.dex).length / DEX_SIZE) * 100}%"></i></span></div>
    </div>
    <div class="road">${rows}</div>`);
  $('dialog').classList.add('wide', 'road-dlg');
  for (const b of $('dialog').querySelectorAll('[data-replay]')) b.addEventListener('click', () => showChapter(Number(b.dataset.replay), () => showRoad()));
  $('dialog').querySelector('.road-row.now')?.scrollIntoView({ block: 'center' });
}

// 場面：魔王と番頭のホネが話す。押すと次の言葉
const WHO = { lord: '魔王', clerk: '番頭のホネ' };
function showChapter(n, onEnd) {
  const ch = CHAPTERS[n - 1];
  let i = 0;
  const lordUrl = (talk) => spriteUrl(`lord:${talk}`, lordSprite(talk));
  const clerkUrl = (talk) => spriteUrl(`clerk:${talk}`, clerkSprite(talk));
  const draw = () => {
    const [who, text] = ch.lines[i];
    const last = i === ch.lines.length - 1;
    showDialog(`<p class="scene-title">第${n}話　${ch.title}</p>
      <div class="scene">
        <img class="scene-pic lord ${who === 'lord' ? 'talk' : ''}" src="${lordUrl(who === 'lord')}" alt="魔王" draggable="false">
        <img class="scene-pic clerk ${who === 'clerk' ? 'talk' : ''}" src="${clerkUrl(who === 'clerk')}" alt="番頭のホネ" draggable="false">
      </div>
      <div class="scene-say ${who}"><b>${WHO[who]}</b><p>${text}</p><span class="scene-n">${i + 1} / ${ch.lines.length}</span></div>`,
    [{ label: last ? 'とじる' : 'つぎへ', primary: true, fn: () => { if (last) { closeDialog(true); onEnd?.(); } else { i++; draw(); } } }], { closable: false });
    $('dialog').classList.add('scene-dlg');
    $('dialog').querySelector('.scene-say').addEventListener('click', () => $('dialog').querySelector('.dlg-btns button').click());
  };
  draw();
}

// 見ていない節目の場面があれば、1つずつ見せる（ほかのお知らせが開いている間は待つ）
function maybeStory() {
  const s = app.s;
  if (!s || !app.active || document.hidden || !$('overlay').hidden) return;
  if (s.chapter >= s.rank) return;
  const n = s.chapter + 1;
  s.chapter = n;
  app.store();
  play('rank');
  showChapter(n, () => {
    if (n === RANK_MAX) showComplete();
    else setTimeout(maybeStory, 200);
  });
}

function showComplete() {
  const st = app.s.stats;
  showDialog(`<h2>三つ星迷宮、完成！</h2>
    <p>新米魔王さまの迷宮は、一人前のアトラクションになりました。</p>
    <ul class="away">
      <li>目を回して帰った冒険者 <b>${app.fmt(st.dizzy)}</b> 人</li>
      <li>追い返した大物 <b>${app.fmt(st.bosses)}</b></li>
      <li>いちばん長い連鎖 <b>${app.fmt(st.maxCombo)}</b></li>
      <li>図鑑 <b>${Object.keys(app.s.dex).length}</b> / ${DEX_SIZE}</li>
    </ul>
    <p class="hint">これからも迷宮は動き続けます。組み直したり、小窓で眺めたりして遊べます（新しい物はもう出ません）。</p>`, [{ label: 'これからも、右下より失礼します', primary: true }]);
}

// ---- 図鑑 ----

function showDex(focus = null) {
  const s = app.s;
  const owned = Object.keys(s.dex).length;
  const cells = [];
  for (let i = 0; i < DEX_SIZE; i++) {
    const k = MONSTER_IDS[i];
    if (!k) { cells.push('<div class="dex-cell unknown"><span class="q">？</span><small>まだ見ぬ魔物</small></div>'); continue; }
    const M = MONSTERS[k];
    if (s.dex[k]) cells.push(`<button class="dex-cell ${rarFrame(k)} ${focus === k ? 'on' : ''}" data-k="${k}">${monImg(k)}<small>${M.name}</small><em>Lv${s.dex[k].lv}</em></button>`);
    else {
      const how = M.boss ? `大物・評判${M.tier}` : M.tier > s.rank ? `評判${M.tier}から` : '召喚で出る';
      cells.push(`<div class="dex-cell ${rarFrame(k)} locked">${hasSprite(k) ? shadowImg(k) : ''}<small>？？？</small><em>${how}</em></div>`);
    }
  }
  showDialog(`<h2>図鑑 <small>${owned} / ${DEX_SIZE}</small></h2>
    <div class="dex-wrap"><div class="dex">${cells.join('')}</div>
    <div class="dex-detail">${focus ? `${monDetail(s, focus)}<div class="row-btns">${levelBtn(s, focus)}</div>` : '<p class="hint">仲間の魔物を押すと、ここにくわしく出ます。レベルは同じ魔物みんなに効きます。</p>'}</div></div>`);
  $('dialog').classList.add('wide', 'dex-dlg');
  for (const b of $('dialog').querySelectorAll('.dex-cell[data-k]')) b.addEventListener('click', () => showDex(b.dataset.k));
  $('dialog').querySelector('[data-act="level"]')?.addEventListener('click', (e) => { if (app.act((st) => S.levelUp(st, e.currentTarget.dataset.k))) { play('level'); showDex(focus); } });
  $('dialog').querySelector('[data-act="levelmax"]')?.addEventListener('click', (e) => { levelMax(e.currentTarget.dataset.k); showDex(focus); });
}

// 選んでいた物を消す（記録を入れ替えた時）
function clearPicks() { app.sel = -1; app.selInv = null; app.hoverInv = null; app.routeKey = ''; app.paint = null; }

// ---- 遊び方と用語集：左で項目を選ぶと、右に図と短い説明 ----
function showHelp(id = app.helpId) {
  showDialog('<h2>遊び方と用語集</h2><div id="help-root"></div>');
  $('dialog').classList.add('help-dlg');
  const pick = (x) => { app.helpId = x; play('click'); mountHelp($('help-root'), app.s, x, pick); };
  mountHelp($('help-root'), app.s, id, pick);
}

// ---- お知らせ ----

function showDialog(html, buttons = [{ label: '閉じる', primary: true }], { closable = true } = {}) {
  stopSummon?.(); stopSummon = null;
  const ov = $('overlay');
  $('dialog').className = 'dialog';
  $('dialog').innerHTML = html + `<div class="dlg-btns">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${b.label}</button>`).join('')}</div>`;
  ov.hidden = false;
  ov.dataset.closable = closable ? '1' : '';
  for (const btn of $('dialog').querySelectorAll('.dlg-btns button')) {
    btn.addEventListener('click', () => { const b = buttons[Number(btn.dataset.i)]; if (b.fn) b.fn(); else closeDialog(); });
  }
}
function closeDialog(quiet = false) {
  stopSummon?.(); stopSummon = null;
  $('overlay').hidden = true; $('dialog').className = 'dialog';
  if (!quiet) setTimeout(maybeStory, 300);
}

let toastTimer = 0;
function toast(html, k = null) {
  const el = $('toast');
  el.innerHTML = (k ? monImg(k, 'big') : '') + `<span>${html}</span>`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
}
$('overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && $('overlay').dataset.closable) closeDialog(); });

function dur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`;
}

function showAway(sum) {
  if (!sum || (sum.parties <= 0 && !sum.bag)) return;
  const capped = sum.awayMs > sum.countedMs;
  const b = sum.bag;
  showDialog(`<img class="dlg-face" src="${spriteUrl('clerk:true', clerkSprite(true))}" alt="" draggable="false"><h2>おかえりなさい</h2>
    <p>${sum.open ? '止まっていた' : '留守の'}間（${dur(sum.awayMs)}）に、冒険者の一団が <b>${app.fmt(sum.parties)}</b> 組来ました。</p>
    <ul class="away">
      <li>目を回して帰った冒険者 <b>${app.fmt(sum.dizzy)}</b> 人</li>
      <li>たまった魔力 <span class="ico-magic"></span><b>+${app.fmt(sum.magic + (b?.magic || 0))}</b></li>
      ${b ? `<li>落とし物 <b>${b.n}</b> 個${b.tickets ? `（召喚の札 <b>${b.tickets}</b> 枚）` : ''}</li>` : ''}
      ${sum.bosses ? `<li>追い返した大物 <b>${sum.bosses}</b></li>` : ''}
      ${sum.ranks ? `<li>評判が <b>${sum.ranks}</b> 上がった</li>` : ''}
      ${sum.tickets > 0 ? `<li>召喚の札 <b>+${sum.tickets}</b>（宣伝の区切り・評判）</li>` : ''}
    </ul>
    ${capped ? '<p class="hint">12時間を超えた分は、冒険者が来ません。</p>' : ''}`);
}

function showWelcome() {
  app.s.chapter = 1;
  showChapter(1, showHowto);
}

function showHowto() {
  showDialog(`<img class="dlg-face" src="${spriteUrl('clerk:true', clerkSprite(true))}" alt="" draggable="false"><h2>新米魔王さま、ようこそ</h2>
    <p>冒険者を驚かせて、目を回して帰ってもらう迷宮です。驚きが魔力になります。</p>
    <div class="howto-fig">${figure('cycle').html}</div>
    <ol class="howto">
      <li>岩をなぞって床を敷き、道を曲げて長くします。</li>
      <li>魔物を道のそばに置きます。届く所を通る間、何度も驚かせます。</li>
      <li>「召喚」で魔物を呼びます。<b>札が${START_TICKETS}枚</b>あります。</li>
      <li>左上の「次の節目」が目標です。押すと道のりが出ます。</li>
      <li>「宣伝する」で冒険者がたくさん来る区切りを始め、「小窓で見る」で右下に小窓を出して仕事へ。</li>
    </ol>
    <p class="hint">${pipSupported ? '小窓では、魔王の一声と落とし物を押せます。このタブを閉じると小窓も閉じます。' : 'このブラウザでは小窓が使えません。Chrome か Edge なら右下の小窓で眺められます。'}　くわしくは右上の「？」（遊び方と用語集）。</p>`, [{ label: 'はじめる', primary: true }]);
  $('dialog').classList.add('wide');
}

function showSettings() {
  const st = app.settings;
  showDialog(`<h2>設定</h2>
    <label class="row">音の大きさ <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${st.volume}"></label>
    <label class="row"><input type="checkbox" id="set-mute" ${st.mute ? 'checked' : ''}> 音を切る</label>
    <h3>記録</h3>
    <div class="row-btns"><button class="btn" id="set-export">書き出す</button><button class="btn" id="set-import">読み込む</button><button class="btn danger" id="set-reset">はじめから</button></div>
    <p class="hint">記録はこのブラウザに自動で保存しています。</p>`);
  $('set-vol').addEventListener('input', (e) => { st.volume = Number(e.target.value); setAudio(st); saveSettings(st); play('click'); });
  $('set-mute').addEventListener('change', (e) => { st.mute = e.target.checked; setAudio(st); saveSettings(st); });
  $('set-export').addEventListener('click', () => {
    const blob = new Blob([exportText(app.s)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    a.download = `meikyu-kaien-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    a.click();
  });
  $('set-import').addEventListener('click', () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        let o;
        try { o = importText(await inp.files[0].text()); } catch (err) { alert(err.code === 'old' ? '古い版（0.2 まで）の記録なので読み込めません。' : '読み込めませんでした。迷宮開園の「書き出す」で作ったファイルを選んでください。'); return; }
        app.s = S.migrate(o); app.fx = []; app.fxSeen = 0;
        clearPicks();
        S.catchUpClosed(app.s, now());
        app.store(); app.dirty = true; refreshSide(true); refreshHud(true); closeDialog();
      } catch (err) { console.warn(err); alert('読み込めませんでした。'); }
    };
    inp.click();
  });
  $('set-reset').addEventListener('click', () => {
    showDialog('<h2>はじめから</h2><p>いまの迷宮を消して、はじめからにします。元には戻せません（先に「書き出す」で残せます）。</p>', [
      { label: 'やめる', primary: true },
      { label: '消してはじめから', fn: () => { app.s = S.newGame(now(), (Date.now() ^ (Math.random() * 2 ** 31)) >>> 0); app.fx = []; app.fxSeen = 0; clearPicks(); app.store(); app.dirty = true; refreshSide(true); refreshHud(true); closeDialog(); showWelcome(); } },
    ]);
  });
}

// ---- 試し（?test） ----

function initTest() {
  const p = $('test-panel');
  p.hidden = false;
  const H = 3600000;
  p.innerHTML = `<b>試し</b>
    <button data-skip="60000">+1分</button><button data-skip="600000">+10分</button><button data-skip="${H}">+1時間</button>
    <button data-away="${3 * H}">閉じて3時間</button><button data-away="${13 * H}">閉じて13時間</button>
    <span>速さ</span><button data-speed="1">×1</button><button data-speed="10">×10</button><button data-speed="60">×60</button>
    <button data-magic="5000">魔力+5000</button><button data-tix="10">札+10</button><button data-fame="1">評判+1</button><button data-shout>一声満タン</button><button data-reset>試しを消す</button><span id="test-speed"></span>`;
  p.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.skip) { skip(Number(b.dataset.skip)); S.advance(app.s, now(), { fx: null }); app.update(); } // 開いたまま進めた形
    if (b.dataset.away) {
      app.store(); app.active = false;
      skip(Number(b.dataset.away));
      app.s = S.migrate(load()); app.fx = []; app.fxSeen = 0;
      const sum = S.catchUpClosed(app.s, now());
      if (sum && app.s.ad.done && app.s.ad.end && app.s.ad.end > now() - sum.awayMs) app.adEndGlow = true;
      if (sum) sum.bag = S.openBag(app.s);
      app.active = true; app.store();
      showAway(sum);
    }
    if (b.dataset.speed) setSpeed(Number(b.dataset.speed));
    if (b.dataset.magic) app.act((s) => { s.magic += Number(b.dataset.magic); return true; });
    if (b.dataset.tix) app.act((s) => { s.tickets += Number(b.dataset.tix); return true; });
    if (b.dataset.fame) { app.act((s) => { if (s.rank < RANK_MAX) S.gainFame(s, FAME_STEPS[s.rank] - s.fame, app.fx); return true; }); app.handleFx(); }
    if (b.dataset.shout !== undefined) app.act((s) => { s.shout = SHOUT_FULL; return true; });
    if (b.dataset.reset !== undefined) { app.active = false; wipe(); resetTestClock(); location.reload(); return; }
    $('test-speed').textContent = `いま ×${getSpeed()}`;
    app.dirty = true; refreshHud(true); refreshSide(true);
  });
  $('test-speed').textContent = `いま ×${getSpeed()}`;
}

// 今の状態を文字で返す（U12：AI が読める。マップは canvas なので）
window.describeUI = () => {
  const s = app.s;
  if (!s) return '始まっていない';
  const next = forecast().map((r) => `${r.boss ? '大物の' : ''}${HEROES[r.type].name}×${r.n} 見込み${r.total}/元気${r.hp}`).join('、');
  const hand = [...new Set(s.inv.map((x) => `${MONSTERS[x.k].name}★${x.r}`))].join('、');
  const placed = s.mons.map((m, c) => m && `${MONSTERS[m.k].name}★${m.r}@(${c % s.w},${Math.floor(c / s.w)})`).filter(Boolean).join('、');
  return [
    `評判${s.rank}（${s.fame}）・魔力${Math.floor(s.magic)}・札${s.tickets}・宣伝${s.ad.done ? 'なし' : `残り${Math.ceil(S.adLeftMs(s) / 60000)}分`}・一声${s.shout}/${SHOUT_FULL}・作戦${s.stance ? STANCES[s.stance].name : 'なし'}`,
    `迷宮 ${s.w}×${s.h}・床${S.floorCount(s)}・置いた魔物${S.placedCount(s)}/${S.capOf(s)}：${placed || 'なし'}`,
    `次の一団（大物まで${S.partiesToBoss(s.partyNo)}組）：${next}`,
    `手持ち：${hand || 'なし'}`,
    `中の冒険者${s.heroes.length}人・落とし物${s.drops.length}`,
    `お知らせ：${$('overlay').hidden ? 'なし' : ($('dialog').querySelector('h2, .scene-title')?.textContent || '').trim()}`,
  ].join('\n');
};
window.__mk = app; // 確かめ用
window.__mkS = S;
void AD_LENGTHS; void dropSprite;
boot();
