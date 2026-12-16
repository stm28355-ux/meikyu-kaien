// タブ（組む画面）。ゲームの状態は1つで、タブと小窓が同じ物を見る（同じページの中なので共有はそのまま）
import { VERSION } from '../version.js';
import {
  newGame, advance, catchUpClosed, nextLineup, migrate, partiesToBoss, adLeftMs, canDig, dig, nextDigCost, buy, place, unplace,
  swapRooms, canMerge, merge, setCommand, startAd, traceHero, throneCell, entryCell,
} from '../core/sim.js';
import {
  TICK_MS, PIECES, PIECE_IDS, UNLOCK_ORDER, HEROES, ROUTES, COMMANDS, COMMAND_IDS, STATUS, AD_LENGTHS, MAX_RANK,
} from '../core/data.js';
import { now, TEST, skip, setSpeed, getSpeed, resetTestClock } from './clock.js';
import {
  load, save, wipe, exportText, importText, loadSettings, saveSettings, acquire, takeOver, whenAskedToYield,
} from './store.js';
import { render, moving, cellFromPoint } from './scene.js';
import { pieceSprite, heroSprite, lordSprite, setArtStyle, artStyle, ART_STYLES } from './sprites.js';
import { pipSupported, openPip, updatePipHud, CMD_ICON } from './pip.js';
import { wake, play, setAudio } from './audio.js';
import { GLOSSARY } from './text.js';

const $ = (id) => document.getElementById(id);
const FRAME_MS = 1000 / 30;
const BIG_GAP_TICKS = 600; // 60秒より長く止まっていた（スリープなど）ときは、まとめて計算してお知らせを出す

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
  sel: -1,
  selInv: -1,
  settings: loadSettings(),
  lastSave: 0,
  lastSide: '',
  drag: null,

  fmt(n) { return Math.floor(n).toLocaleString('ja-JP'); },
  frac() { return Math.max(0, Math.min(0.999, (now() - this.s.clockMs) / TICK_MS)); },

  update() {
    if (!this.active) return;
    const t = now();
    const n = Math.floor((t - this.s.clockMs) / TICK_MS);
    if (n <= 0) return;
    if (n > BIG_GAP_TICKS) {
      const before = { ...this.s.stats };
      advance(this.s, t);
      const sum = {
        awayMs: n * TICK_MS, countedMs: n * TICK_MS, open: true,
        parties: this.s.stats.parties - before.parties,
        dizzy: this.s.stats.dizzy - before.dizzy,
        magic: this.s.stats.magicTotal - before.magicTotal,
        bosses: this.s.stats.bosses - before.bosses,
      };
      this.fx.length = 0; this.fxSeen = 0;
      if (this.s.ad.done && this.s.ad.end && t - this.s.ad.end < n * TICK_MS) this.adEndGlow = true;
      showAway(sum);
    } else {
      advance(this.s, t, { fx: this.fx });
      this.handleFx();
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
      else if (e.kind === 'party') play(nextLineup(this.s, e.no).some((m) => m.boss) ? 'boss' : 'party');
      else if (e.kind === 'adEnd') { this.adEndGlow = true; play('adEnd'); toast('宣伝の区切りが終わりました。組み直して、もう一度宣伝しましょう'); }
      else if (e.kind === 'reward') {
        toast(e.piece ? `大物を追い返した！ <b>${PIECES[e.piece].name}</b>が仲間になりました` : '大物を追い返した！ ★2 の魔物が届きました', e.piece);
        refreshSide(true);
      }
    }
    // 古いお知らせは捨てる（当たりは長めに残す）
    const keepFrom = this.s.tick - 40;
    for (let i = fx.length - 1; i >= 0; i--) {
      const e = fx[i];
      if (e.t < keepFrom && !(e.kind === 'reward' && e.t >= this.s.tick - 80)) fx.splice(i, 1);
    }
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
    return ok;
  },

  command(id) { this.act((s) => setCommand(s, id)); },
  seenAdEnd() { this.adEndGlow = false; refreshHud(true); },

  pipClosed() {
    this.pip = null;
    this.pipWasOpen = true;
    this.store();
    refreshHud(true);
  },
};

// ---- はじめる ----

async function boot() {
  $('ver').textContent = `v${VERSION}${TEST ? '（試し）' : ''}`;
  setAudio(app.settings);
  setArtStyle(app.settings.art || 'A');
  document.addEventListener('pointerdown', () => wake(), true);
  document.addEventListener('keydown', () => wake(), true);
  whenAskedToYield(() => {
    if (!app.active) return;
    app.store();
    app.active = false;
    app.pip?.win.close();
    showDialog(`<h2>別のタブに移りました</h2><p>このタブは止めました。続きは、あとから開いたタブで遊べます。</p>`, []);
  });
  const ok = await acquire(lost);
  if (!ok) {
    showDialog(`<h2>別のタブで遊んでいます</h2><p>同じダンジョンを2つのタブで動かすと、記録が食い違います。</p>`, [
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
  showDialog(`<h2>別のタブに移りました</h2><p>このタブは止めました。続きは、あとから開いたタブで遊べます。</p>`, []);
}

function start() {
  const t = now();
  const saved = load();
  app.s = saved ? migrate(saved) : newGame(t);
  app.fx = []; app.fxSeen = 0;
  if (saved) {
    const sum = catchUpClosed(app.s, t);
    if (sum && sum.awayMs > 60000) {
      if (app.s.ad.done && app.s.ad.end && app.s.ad.end > t - sum.awayMs) app.adEndGlow = true;
      showAway(sum);
    }
  } else {
    showWelcome();
  }
  app.active = true;
  app.store();
  initTab();
  heartbeat();
  requestAnimationFrame(tabLoop);
}

// ワーカーの時計は、裏のタブでも間引かれにくい（12/16 の調査：小窓がない裏のタブでも 10回/秒）
function heartbeat() {
  let lastHud = 0;
  const beat = () => {
    app.update();
    const t = performance.now();
    if (t - lastHud > 250) {
      lastHud = t;
      if (!document.hidden) refreshHud();
      if (app.pip) updatePipHud(app, app.pip);
      if (!document.hidden) refreshSide();
    }
  };
  try {
    const src = 'setInterval(() => postMessage(0), 100);';
    const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    w.onmessage = beat;
  } catch {
    setInterval(beat, 100);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) app.store(); else { app.update(); refreshHud(true); refreshSide(true); } });
  window.addEventListener('pagehide', () => app.store());
}

// ---- タブの絵 ----

let lastFrame = 0;
let mapInfo = null;
function tabLoop(t) {
  requestAnimationFrame(tabLoop);
  if (document.hidden || !app.active) return; // 裏の間はタブの絵を描かない（ブラウザは止めてくれない）
  if (t - lastFrame < FRAME_MS - 2) return;
  app.update();
  const blink = app.sel >= 0 || app.selInv >= 0;
  if (!moving(app.s, app.fx) && !app.dirty && !blink && !app.drag) return;
  lastFrame = t;
  app.dirty = false;
  const route = previewRoute();
  mapInfo = render($('map'), app.s, { frac: app.frac(), fx: app.fx, sel: app.sel, changed: true, route });
}

// 選んだ勇者の予告の道（次の一団の欄で押した勇者）
let routeType = null;
function previewRoute() {
  if (!routeType) return null;
  return [entryCell(app.s.w, app.s.h), ...traceHero(app.s, routeType, { hp: 9999 }).cells.slice(1)];
}

// ---- タブの操作 ----

function initTab() {
  const map = $('map');
  map.addEventListener('pointerdown', (e) => {
    if (!mapInfo) return;
    const r = map.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const c = cellFromPoint(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
    app.drag = { c, x: e.clientX, y: e.clientY, moved: false };
    map.setPointerCapture(e.pointerId);
  });
  map.addEventListener('pointermove', (e) => {
    if (app.drag && Math.hypot(e.clientX - app.drag.x, e.clientY - app.drag.y) > 6) app.drag.moved = true;
  });
  map.addEventListener('pointerup', (e) => {
    const d = app.drag; app.drag = null;
    if (!d || !mapInfo) return;
    const r = map.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const c = cellFromPoint(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
    if (d.moved && d.c >= 0 && c >= 0 && d.c !== c && app.s.grid[d.c]?.p && app.s.grid[c]) {
      app.act((s) => swapRooms(s, d.c, c)); app.sel = c; play('click'); refreshSide(true); return;
    }
    clickCell(c);
  });
  map.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!mapInfo) return;
    const r = map.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    const c = cellFromPoint(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
    if (c >= 0 && app.s.grid[c]?.p) { app.act((s) => unplace(s, c)); app.sel = c; }
  });
  window.addEventListener('resize', () => { app.dirty = true; });

  $('ad-len').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    app.act((s) => { s.adLen = Number(b.dataset.min); return true; });
    refreshHud(true);
  });
  $('ad-start').addEventListener('click', () => {
    app.act((s) => { s.stats.ads = (s.stats.ads || 0) + 1; return startAd(s, now(), s.adLen); });
    app.adEndGlow = false; play('click'); refreshHud(true);
  });
  $('ring').addEventListener('click', () => app.seenAdEnd());
  $('pip-open').addEventListener('click', togglePip);
  $('btn-settings').addEventListener('click', showSettings);
  $('btn-glossary').addEventListener('click', () => {
    showDialog(`<h2>用語集</h2><dl class="gloss">${GLOSSARY.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`);
    $('dialog').classList.add('wide');
  });
  initHandDrag();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { app.sel = -1; app.selInv = -1; routeType = null; app.dirty = true; refreshSide(true); }
  });
  if (TEST) initTest();
  refreshHud(true);
  refreshSide(true);
}

// 手持ちを部屋へドラッグして置く
function initHandDrag() {
  let d = null;
  $('hand-list').addEventListener('pointerdown', (e) => {
    const chip = e.target.closest('.chip'); if (!chip) return;
    d = { i: Number(chip.dataset.i), x: e.clientX, y: e.clientY, ghost: null, src: chip.querySelector('img')?.src };
  });
  document.addEventListener('pointermove', (e) => {
    if (!d) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.ghost = document.createElement('img');
      d.ghost.src = d.src; d.ghost.className = 'drag-ghost';
      document.body.append(d.ghost);
    }
    if (d.ghost) { d.ghost.style.left = `${e.clientX}px`; d.ghost.style.top = `${e.clientY}px`; }
  });
  document.addEventListener('pointerup', (e) => {
    if (!d) return;
    const was = d; d = null;
    if (!was.ghost) return;
    was.ghost.remove();
    const map = $('map');
    const r = map.getBoundingClientRect();
    if (!mapInfo || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    const dpr = devicePixelRatio || 1;
    const c = cellFromPoint(mapInfo, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
    if (c >= 0 && app.s.grid[c]) { app.selInv = -1; app.act((s) => place(s, was.i, c)); app.sel = c; play('click'); suppressClick = true; }
  });
}
let suppressClick = false;

function clickCell(c) {
  const s = app.s;
  if (c < 0) { app.sel = -1; app.dirty = true; refreshSide(true); return; }
  if (app.selInv >= 0 && s.grid[c]) {
    const i = app.selInv; app.selInv = -1;
    app.act((st) => place(st, i, c)); app.sel = c; play('click'); return;
  }
  app.sel = app.sel === c ? -1 : c;
  app.dirty = true;
  refreshSide(true);
}

async function togglePip() {
  if (!pipSupported) return;
  if (app.pip) { app.pip.win.close(); return; }
  try {
    app.pip = await openPip(app);
    if (!app.settings.pipOnce) { app.settings.pipOnce = true; saveSettings(app.settings); }
    app.pipDirty = true;
    refreshHud(true);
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
  const left = adLeftMs(s);
  const key = [Math.floor(s.magic), Math.ceil(left / 1000), s.adLen, app.adEndGlow, !!app.pip, app.pipWasOpen].join('|');
  if (!force && key === lastHudKey) return;
  lastHudKey = key;
  $('magic').textContent = app.fmt(s.magic);
  const total = s.ad.len * 60000 || 1;
  const frac = s.ad.done ? 0 : left / total;
  const ring = $('ring');
  ring.querySelector('.ring-fg').style.strokeDasharray = `${RING_LEN * frac} ${RING_LEN}`;
  ring.querySelector('.ring-text').textContent = s.ad.done ? (app.adEndGlow ? '!' : '') : String(Math.ceil(left / 60000));
  ring.classList.toggle('glow', app.adEndGlow);
  ring.classList.toggle('on', !s.ad.done);
  if (s.ad.done) {
    $('ad-left').textContent = app.adEndGlow ? '宣伝が終わりました' : '宣伝していない';
    $('ad-rate').textContent = '勇者はゆっくり来る';
  } else {
    const sec = Math.ceil(left / 1000);
    $('ad-left').textContent = `残り ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    $('ad-rate').textContent = '勇者がたくさん来る';
  }
  for (const b of $('ad-len').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.min) === s.adLen);
  $('ad-start').textContent = s.ad.done ? `宣伝する（${s.adLen}分）` : `やり直す（${s.adLen}分）`;
  const pb = $('pip-open');
  pb.disabled = !pipSupported;
  pb.title = pipSupported ? '右下に浮く小窓で、ダンジョンを眺める' : 'このブラウザでは小窓が使えません（Chrome か Edge で開いてください）。このタブの画面で遊べます';
  pb.querySelector('span').textContent = app.pip ? '小窓を閉じる' : app.pipWasOpen ? '小窓をもう一度開く' : '小窓で見る';
  pb.classList.toggle('attn', !app.pip && (app.pipWasOpen || (!app.settings.pipOnce && !s.ad.done && pipSupported)));
  $('ad-start').classList.toggle('attn', s.ad.done && !s.stats.ads);
  const note = $('stage-note');
  note.textContent = !pipSupported ? 'このブラウザでは小窓が使えません。Chrome か Edge なら、右下の小窓で眺められます。'
    : app.pip ? 'このタブは裏に置いたままにしてください（閉じると小窓も閉じます）。'
      : app.pipWasOpen ? '小窓が閉じました。上の「小窓をもう一度開く」で開けます。' : '';
}

// ---- 横の欄 ----

const stars = (r) => '★'.repeat(r);
function spriteImg(cv, cls = '') {
  return `<img class="spr ${cls}" src="${cv.toDataURL()}" alt="">`;
}
const sprCache = new Map();
function pieceImg(k, r = 1, cls = '') {
  const key = `${k}:${r}`;
  if (!sprCache.has(key)) sprCache.set(key, pieceSprite(k, r).toDataURL());
  return `<img class="spr ${cls}" src="${sprCache.get(key)}" alt="">`;
}
function heroImg(type, boss) {
  const key = `h:${type}:${boss}`;
  if (!sprCache.has(key)) sprCache.set(key, heroSprite(type, boss).toDataURL());
  return `<img class="spr hero ${boss ? 'boss' : ''}" src="${sprCache.get(key)}" alt="">`;
}
const statusTag = (st) => `<span class="st" style="--c:${STATUS[st].color}">${STATUS[st].name}</span>`;

function refreshSide(force = false) {
  const s = app.s;
  if (!s) return;
  const key = JSON.stringify([s.partyNo, s.cmd, Math.floor(s.magic / 1), s.inv, s.grid, app.sel, app.selInv, s.log[0]?.no, routeType, s.party?.no]);
  if (!force && key === app.lastSide) return;
  app.lastSide = key;
  // 次の一団
  const next = nextLineup(s);
  $('next-list').innerHTML = next.map((m) => {
    const H = HEROES[m.type];
    const weak = H.weak.map((k) => pieceImg(k, 1, 'tiny')).join('');
    return `<button class="hero-row ${routeType === m.type ? 'on' : ''}" data-type="${m.type}" title="押すと、この勇者の通る道を格子に出す">
      ${heroImg(m.type, m.boss)}
      <span class="hero-name">${m.boss ? '<b class="boss-tag">大物</b>' : ''}${H.name}</span>
      <span class="hp"><i style="width:${Math.min(100, m.hp * 3)}%"></i><em>元気 ${m.hp}</em></span>
      <span class="weak" title="苦手（驚き2倍）">${weak}</span>
    </button>`;
  }).join('');
  for (const b of $('next-list').querySelectorAll('.hero-row')) {
    b.addEventListener('click', () => { routeType = routeType === b.dataset.type ? null : b.dataset.type; app.dirty = true; refreshSide(true); });
  }
  const tb = partiesToBoss(s.partyNo);
  $('next-boss').innerHTML = routeType ? `<p class="hint">${HEROES[routeType].name}：${ROUTES[HEROES[routeType].route]}</p>`
    : tb === 0 ? '<p class="boss-now">次は大物の一団！ 追い返すと大きな当たり</p>' : `<p class="hint">大物まで、あと ${tb} 組</p>`;
  $('cmd-list').innerHTML = COMMAND_IDS.map((id) => `<button class="cmd ${s.cmd === id ? 'on' : ''}" data-cmd="${id}">${CMD_ICON[id]}<span><b>${COMMANDS[id].name}</b><small>${COMMANDS[id].text}</small></span></button>`).join('');
  for (const b of $('cmd-list').querySelectorAll('button')) b.addEventListener('click', () => { play('click'); app.command(b.dataset.cmd); });

  // 部屋
  $('room-info').innerHTML = roomHtml(s, app.sel);
  $('room-info').querySelector('[data-act="dig"]')?.addEventListener('click', () => { app.act((st) => dig(st, app.sel)); play('click'); });
  $('room-info').querySelector('[data-act="unplace"]')?.addEventListener('click', () => { app.act((st) => unplace(st, app.sel)); play('click'); });

  // 手持ち
  $('hand-list').innerHTML = s.inv.length ? s.inv.map((it, i) => `<button class="chip ${app.selInv === i ? 'on' : ''}" data-i="${i}" title="${PIECES[it.k].name}">${pieceImg(it.k, it.r)}<span>${PIECES[it.k].name}<small>${stars(it.r)}</small></span></button>`).join('')
    : '<p class="hint">手持ちはありません。下の「呼ぶ」で魔物と罠を呼べます。</p>';
  for (const b of $('hand-list').querySelectorAll('.chip')) {
    b.addEventListener('click', () => {
      if (suppressClick) { suppressClick = false; return; }
      const i = Number(b.dataset.i);
      if (app.sel >= 0 && s.grid[app.sel]) { app.act((st) => place(st, i, app.sel)); app.selInv = -1; play('click'); return; }
      app.selInv = app.selInv === i ? -1 : i; app.dirty = true; refreshSide(true);
    });
  }
  const merges = [];
  for (const k of PIECE_IDS) for (let r = 1; r < MAX_RANK; r++) if (canMerge(s, k, r)) merges.push([k, r]);
  $('merge-list').innerHTML = merges.map(([k, r]) => `<button class="btn merge" data-k="${k}" data-r="${r}">${pieceImg(k, r, 'tiny')} ${PIECES[k].name}${stars(r)} を3つ重ねる → ${stars(r + 1)}</button>`).join('');
  for (const b of $('merge-list').querySelectorAll('button')) b.addEventListener('click', () => { app.act((st) => merge(st, b.dataset.k, Number(b.dataset.r))); play('click'); });

  // 呼ぶ
  const nextUnlock = UNLOCK_ORDER.find((k) => !s.unlocked.includes(k));
  $('shop-list').innerHTML = PIECE_IDS.map((k) => s.unlocked.includes(k)
    ? `<button class="chip shop" data-k="${k}" ${s.magic < PIECES[k].price ? 'disabled' : ''} title="${pieceText(k, 1)}">${pieceImg(k)}<span>${PIECES[k].name}<small><span class="ico-magic"></span>${PIECES[k].price}</small></span></button>`
    : `<div class="chip locked" title="大物を追い返すと仲間になる">${pieceImg(k, 1, 'shadow')}<span>？？？<small>${k === nextUnlock ? '次の大物で' : '大物で'}</small></span></div>`).join('');
  for (const b of $('shop-list').querySelectorAll('button.chip')) b.addEventListener('click', () => { app.act((st) => buy(st, b.dataset.k)); play('click'); });

  // 帰った一団
  $('log-list').innerHTML = s.log.slice(0, 6).map((l) => `<div class="log-row"><span>${l.boss ? '<b class="boss-tag">大物</b>' : ''}${l.heroes}人</span><span>目を回した ${l.dizzy}</span><span><span class="ico-magic"></span>+${app.fmt(l.magic)}</span>${l.maxChain ? `<span class="chain">連鎖${l.maxChain}</span>` : '<span></span>'}</div>`).join('') || '<p class="hint">まだ誰も来ていません。</p>';
}

function applyArt() {
  setArtStyle(app.settings.art || 'A');
  sprCache.clear();
  app.dirty = true; app.pipDirty = true;
  if (app.pip) app.pip.lastHud = '';
  refreshSide(true);
}

// 絵の見本を2つ並べる（② で人が選ぶ）
function showArtSheet() {
  const keep = artStyle();
  const rows = [
    ['魔物', (st) => ['slime', 'wisp', 'bat', 'ghost'].map((k) => pieceSprite(k, 1).toDataURL())],
    ['罠', (st) => ['pit', 'bucket', 'spin', 'box'].map((k) => pieceSprite(k, 1).toDataURL())],
    ['段が上がる', (st) => [pieceSprite('slime', 1), pieceSprite('slime', 2), pieceSprite('slime', 3)].map((c) => c.toDataURL())],
    ['勇者と魔王', (st) => [heroSprite('fighter'), heroSprite('thief'), heroSprite('mage'), heroSprite('priest'), heroSprite('fighter', true), lordSprite()].map((c) => c.toDataURL())],
  ];
  const cols = Object.keys(ART_STYLES).map((st) => { setArtStyle(st); return rows.map(([, fn]) => fn(st)); });
  setArtStyle(keep);
  const html = rows.map(([name], i) => `<div class="lbl">${name}</div>${cols.map((c) => `<div class="cell">${c[i].map((u) => `<img class="${i === 3 ? 'h' : ''}" src="${u}">`).join('')}</div>`).join('')}`).join('');
  showDialog(`<h2>絵の見本</h2><p class="hint">同じ形を、2つの描き方で並べました。設定の「絵の見本」で、ゲームの絵も切り替わります。</p>
    <div class="art-sheet"><div></div>${Object.entries(ART_STYLES).map(([k, v]) => `<div class="head">${k} ${v}</div>`).join('')}${html}</div>`);
  $('dialog').classList.add('wide');
}

function pieceText(k, r) {
  const P = PIECES[k];
  const parts = [`驚き ${P.base[r - 1]}`];
  if (P.applies) parts.push(`${STATUS[P.applies].name}にする`);
  if (P.likes.length) parts.push(`${P.likes.map((x) => STATUS[x].name).join('・')}の勇者なら連鎖`);
  if (P.drop) parts.push('下に部屋があれば落とす');
  return parts.join('／');
}

function roomHtml(s, c) {
  if (c < 0) return '<p class="hint">格子の部屋を押すと、ここに中身が出ます。部屋の物はドラッグで入れ替え、右クリックで手持ちへ戻せます。</p>';
  const cell = s.grid[c];
  const x = c % s.w, y = Math.floor(c / s.w);
  const where = c === entryCell(s.w, s.h) ? '（入口の部屋）' : c === throneCell(s.w) ? '（魔王の部屋の前）' : '';
  if (!cell) {
    if (canDig(s, c)) {
      const cost = nextDigCost(s);
      return `<p>岩 <small>(${x + 1}, ${y + 1})</small></p><button class="btn primary" data-act="dig" ${s.magic < cost ? 'disabled' : ''}>部屋を掘る（<span class="ico-magic"></span>${app.fmt(cost)}）</button>`;
    }
    return `<p>岩 <small>(${x + 1}, ${y + 1})</small></p><p class="hint">部屋のとなりだけ掘れます。</p>`;
  }
  if (!cell.p) return `<p>空の部屋${where}</p><p class="hint">手持ちを押すと、ここに置きます。</p>`;
  const P = PIECES[cell.p.k];
  const weakBy = Object.keys(HEROES).filter((t) => HEROES[t].weak.includes(cell.p.k)).map((t) => heroImg(t, false)).join('');
  return `<div class="room-piece">${pieceImg(cell.p.k, cell.p.r, 'big')}<div>
    <p><b>${P.name}</b> <small>${stars(cell.p.r)}</small> ${where}</p>
    <p>驚き <b>${P.base[cell.p.r - 1]}</b>${P.applies ? ` ／ ${statusTag(P.applies)}にする` : ''}</p>
    ${P.likes.length ? `<p>連鎖：${P.likes.map(statusTag).join('')}の勇者</p>` : ''}
    ${P.drop ? '<p class="hint">下に部屋があれば、勇者を落とす</p>' : ''}
    ${weakBy ? `<p class="weak-by">苦手な勇者 ${weakBy}</p>` : ''}
  </div></div>
  <button class="btn" data-act="unplace">手持ちへ戻す</button>`;
}

// ---- お知らせ ----

function showDialog(html, buttons = [{ label: '閉じる', primary: true }], { closable = true } = {}) {
  const ov = $('overlay');
  $('dialog').classList.remove('wide');
  $('dialog').innerHTML = html + `<div class="dlg-btns">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${b.label}</button>`).join('')}</div>`;
  ov.hidden = false;
  ov.dataset.closable = closable ? '1' : '';
  for (const btn of $('dialog').querySelectorAll('.dlg-btns button')) {
    btn.addEventListener('click', () => { const b = buttons[Number(btn.dataset.i)]; if (b.fn) b.fn(); else closeDialog(); });
  }
}
function closeDialog() { $('overlay').hidden = true; $('dialog').classList.remove('wide'); }

let toastTimer = 0;
function toast(html, piece = null) {
  const el = $('toast');
  el.innerHTML = (piece ? pieceImg(piece, 1, 'big') : '') + `<span>${html}</span>`;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 6000);
}
$('overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && $('overlay').dataset.closable) closeDialog(); });

function dur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}分`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}時間${m % 60}分` : `${h}時間`;
}

function showAway(sum) {
  if (!sum || sum.parties <= 0) return;
  const capped = sum.awayMs > sum.countedMs;
  showDialog(`<h2>おかえりなさい</h2>
    <p>${sum.open ? '止まっていた' : '留守の'}間（${dur(sum.awayMs)}）に、勇者の一団が <b>${sum.parties}</b> 組来ました。</p>
    <ul class="away">
      <li>目を回して帰った勇者 <b>${app.fmt(sum.dizzy)}</b> 人</li>
      <li>たまった魔力 <span class="ico-magic"></span><b>+${app.fmt(sum.magic)}</b></li>
      ${sum.bosses ? `<li>追い返した大物 <b>${sum.bosses}</b></li>` : ''}
    </ul>
    ${capped ? '<p class="hint">12時間を超えた分は、勇者が来ません。</p>' : ''}`);
}

function showWelcome() {
  showDialog(`<h2>新米魔王さま、ようこそ</h2>
    <p>勇者を驚かせて、目を回して帰ってもらうダンジョンです。驚きが魔力になります。</p>
    <ol class="howto">
      <li>このタブで、部屋に魔物と罠を置きます。</li>
      <li>「宣伝する」で、勇者がたくさん来る区切りを始めます。</li>
      <li>「小窓で見る」で右下に小窓を出し、このタブは裏に置いたまま仕事へ。</li>
      <li>区切りが終わると、小さな音と輪の光でお知らせします。</li>
    </ol>
    <p class="hint">${pipSupported ? 'このタブを閉じると小窓も閉じます。' : 'このブラウザでは小窓が使えません。Chrome か Edge なら右下の小窓で眺められます。'}</p>`, [{ label: 'はじめる', primary: true }]);
}

function showSettings() {
  const st = app.settings;
  showDialog(`<h2>設定</h2>
    <label class="row">音の大きさ <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${st.volume}"></label>
    <label class="row"><input type="checkbox" id="set-mute" ${st.mute ? 'checked' : ''}> 音を切る</label>
    <h3>絵の見本 <small>試作の間だけ。② で決めたら消す</small></h3>
    <div class="row-btns"><div class="seg" id="set-art">${Object.entries(ART_STYLES).map(([k, v]) => `<button data-art="${k}" class="${artStyle() === k ? 'on' : ''}">${k} ${v}</button>`).join('')}</div><button class="btn" id="set-sheet">並べて見る</button></div>
    <h3>記録</h3>
    <div class="row-btns"><button class="btn" id="set-export">書き出す</button><button class="btn" id="set-import">読み込む</button><button class="btn danger" id="set-reset">はじめから</button></div>
    <p class="hint">記録はこのブラウザに自動で保存しています。</p>`);
  $('set-vol').addEventListener('input', (e) => { st.volume = Number(e.target.value); setAudio(st); saveSettings(st); play('click'); });
  $('set-art').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    st.art = b.dataset.art; saveSettings(st); applyArt();
    for (const x of $('set-art').querySelectorAll('button')) x.classList.toggle('on', x.dataset.art === st.art);
  });
  $('set-sheet').addEventListener('click', showArtSheet);
  $('set-mute').addEventListener('change', (e) => { st.mute = e.target.checked; setAudio(st); saveSettings(st); });
  $('set-export').addEventListener('click', () => {
    const blob = new Blob([exportText(app.s)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `meikyu-kaien-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  });
  $('set-import').addEventListener('click', () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const o = importText(await inp.files[0].text());
        app.s = o; app.fx = []; app.fxSeen = 0;
        catchUpClosed(app.s, now());
        app.store(); app.dirty = true; refreshSide(true); refreshHud(true); closeDialog();
      } catch (err) { alert(err.message); }
    };
    inp.click();
  });
  $('set-reset').addEventListener('click', () => {
    showDialog('<h2>はじめから</h2><p>いまのダンジョンを消して、はじめからにします。元には戻せません（先に「書き出す」で残せます）。</p>', [
      { label: 'やめる', primary: true },
      { label: '消してはじめから', fn: () => { app.s = newGame(now()); app.fx = []; app.fxSeen = 0; app.sel = -1; app.selInv = -1; app.store(); app.dirty = true; refreshSide(true); refreshHud(true); closeDialog(); } },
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
    <button data-magic="1000">魔力+1000</button><button data-reset>試しを消す</button><span id="test-speed"></span>`;
  p.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.skip) { skip(Number(b.dataset.skip)); app.update(); }
    if (b.dataset.away) {
      app.store(); app.active = false;
      skip(Number(b.dataset.away));
      app.s = load(); app.fx = []; app.fxSeen = 0;
      const sum = catchUpClosed(app.s, now());
      if (sum && app.s.ad.done && app.s.ad.end && app.s.ad.end > now() - sum.awayMs) app.adEndGlow = true;
      app.active = true; app.store();
      showAway(sum);
    }
    if (b.dataset.speed) setSpeed(Number(b.dataset.speed));
    if (b.dataset.magic) app.act((s) => { s.magic += Number(b.dataset.magic); return true; });
    if (b.dataset.reset !== undefined) { app.active = false; wipe(); resetTestClock(); location.reload(); return; }
    $('test-speed').textContent = `いま ×${getSpeed()}`;
    app.dirty = true; refreshHud(true); refreshSide(true);
  });
  $('test-speed').textContent = `いま ×${getSpeed()}`;
}

window.__mk = app; // 確かめ用
boot();
