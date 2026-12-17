// 迷宮の絵。タブと小窓が同じ関数で描く。1マス16ドット。
// 1ドット = 画面の点の整数倍（12/16：点に合わせる）。小窓は1倍、タブは窓に合う整数倍。
import { heroPos, heroCell, entryCell, throneCell, boostOf, ENTRANCE, THRONE } from '../core/sim.js';
import { MONSTERS, STATUS, STATUS_IDS, REACH } from '../core/data.js';
import { monSprite, heroSprite, lordSprite, starSprite, dropSprite } from './sprites.js';

export const T = 16;
export const SIDE = 6;
export const TOP = 34;    // 上の帯：魔王の部屋（顔まで全部見せる）
export const BOTTOM = 14; // 下の帯：入口の門
export const mapDots = (w, h) => ({ w: w * T + 2 * SIDE, h: TOP + h * T + BOTTOM });

const C = {
  rock: '#241d32', rockDot: '#332a46', rockDark: '#1a1424',
  wall: '#3a2f50', wallTop: '#4a3c64', wallDark: '#2a2140',
  floorA: '#6a5f82', floorB: '#655a7c', floorHi: '#7c7196', floorLo: '#564c6c', shadow: '#4e4464',
  carpet: '#a83a5a', carpetHi: '#c84a6a', gold: '#ffd23a',
};

function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return n >>> 0; }

// ---- 動かない物（床・壁・門・魔王の部屋）は組み直すまで使い回す ----

// マップの外：大きな石組みと、マップを囲む石の枠（大きさが変わるまで使い回す）
function drawOuter(lw, lh, ox, oy, md) {
  const cv = document.createElement('canvas');
  cv.width = lw; cv.height = lh;
  const g = cv.getContext('2d');
  g.fillStyle = C.rockDark; g.fillRect(0, 0, lw, lh);
  for (let y = 0, row = 0; y < lh; y += 10, row++) {
    for (let x = -((row % 2) * 12); x < lw; x += 24) {
      const v = hash(x * 31 + y * 17 + 5);
      g.fillStyle = v % 5 ? '#1e1729' : '#221a2e';
      g.fillRect(x + 1, y + 1, 22, 8);
      g.fillStyle = '#251d33'; g.fillRect(x + 1, y + 1, 22, 1);
    }
  }
  // 端は暗く
  const grd = g.createRadialGradient(lw / 2, lh / 2, Math.min(lw, lh) * 0.3, lw / 2, lh / 2, Math.max(lw, lh) * 0.75);
  grd.addColorStop(0, 'rgba(10,7,16,0)'); grd.addColorStop(1, 'rgba(10,7,16,0.7)');
  g.fillStyle = grd; g.fillRect(0, 0, lw, lh);
  // 石の枠
  const x0 = ox - 4, y0 = oy - 4, w = md.w + 8, h = md.h + 8;
  g.fillStyle = '#0e0a14'; g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
  g.fillStyle = '#4a3c66'; g.fillRect(x0, y0, w, h);
  g.fillStyle = '#6a5a8a'; g.fillRect(x0, y0, w, 1); g.fillRect(x0, y0, 1, h);
  g.fillStyle = '#2e2442'; g.fillRect(x0, y0 + h - 1, w, 1); g.fillRect(x0 + w - 1, y0, 1, h);
  for (let x = x0 + 8; x < x0 + w - 4; x += 12) { g.fillStyle = '#3a2e52'; g.fillRect(x, y0 + 1, 1, 3); g.fillRect(x + 6, y0 + h - 4, 1, 3); }
  for (let y = y0 + 8; y < y0 + h - 4; y += 12) { g.fillStyle = '#3a2e52'; g.fillRect(x0 + 1, y, 3, 1); g.fillRect(x0 + w - 4, y + 6, 3, 1); }
  g.fillStyle = '#0e0a14'; g.fillRect(ox - 1, oy - 1, md.w + 2, md.h + 2);
  // 角の金のびょう
  for (const [cx, cy] of [[x0 + 1, y0 + 1], [x0 + w - 4, y0 + 1], [x0 + 1, y0 + h - 4], [x0 + w - 4, y0 + h - 4]]) {
    g.fillStyle = '#8a6a20'; g.fillRect(cx, cy, 3, 3);
    g.fillStyle = C.gold; g.fillRect(cx, cy, 2, 2);
    g.fillStyle = '#fff2b0'; g.fillRect(cx, cy, 1, 1);
  }
  return cv;
}

function drawBg(s) {
  const md = mapDots(s.w, s.h);
  const cv = document.createElement('canvas');
  cv.width = md.w; cv.height = md.h;
  const g = cv.getContext('2d');
  g.fillStyle = C.rock; g.fillRect(0, 0, md.w, md.h);
  for (let y = 0; y < md.h; y += 4) {
    for (let x = 0; x < md.w; x += 4) {
      const v = hash(x * 7349 + y * 2971);
      if (v % 9 === 0) { g.fillStyle = C.rockDot; g.fillRect(x + (v >> 4) % 3, y + (v >> 6) % 3, 2, 1); }
      else if (v % 13 === 0) { g.fillStyle = C.rockDark; g.fillRect(x + (v >> 4) % 3, y, 1, 2); }
    }
  }
  const fl = (x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h && s.floor[y * s.w + x];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const px = SIDE + x * T, py = TOP + y * T;
      if (fl(x, y)) {
        g.fillStyle = (x + y) % 2 ? C.floorA : C.floorB; g.fillRect(px, py, T, T);
        const v = hash(x * 131 + y * 977);
        g.fillStyle = C.floorLo; g.fillRect(px + (v % 9) + 2, py + ((v >> 5) % 9) + 3, 3, 1);
        g.fillStyle = C.floorHi; g.fillRect(px + 1, py + 1, 1, 1);
        // 上が岩なら、壁の影
        if (!fl(x, y - 1)) { g.fillStyle = C.shadow; g.fillRect(px, py, T, 3); }
        if (!fl(x - 1, y)) { g.fillStyle = C.shadow; g.fillRect(px, py, 1, T); }
      } else if (fl(x - 1, y) || fl(x + 1, y) || fl(x, y - 1) || fl(x, y + 1)) {
        // 床のとなりの岩は壁（魔物が住めるくぼみ）
        g.fillStyle = C.wall; g.fillRect(px, py, T, T);
        g.fillStyle = C.wallTop; g.fillRect(px, py, T, 2);
        g.fillStyle = C.wallDark; g.fillRect(px, py + T - 1, T, 1);
        if (fl(x, y + 1)) { g.fillStyle = '#5a4c78'; g.fillRect(px, py + T - 3, T, 2); }
      }
    }
  }
  // 床から離れた岩の飾り（マスの番号で決まる。組み直しても同じ所に出る）
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (fl(x, y) || fl(x - 1, y) || fl(x + 1, y) || fl(x, y - 1) || fl(x, y + 1)) continue;
      const v = hash(x * 92821 + y * 68917 + 7);
      const px = SIDE + x * T + 3 + (v >> 8) % 6, py = TOP + y * T + 3 + (v >> 12) % 6;
      const kind = v % 23;
      if (kind === 0) rockDeco(g, 'crystal', px, py, v);
      else if (kind === 1) rockDeco(g, 'bones', px, py, v);
      else if (kind === 2) rockDeco(g, 'shroom', px, py, v);
      else if (kind === 3 || kind === 4) rockDeco(g, 'crack', px, py, v);
      else if (kind === 5) rockDeco(g, 'gem', px, py, v);
    }
  }
  // 床のひび・小石（ときどき）
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (!fl(x, y)) continue;
      const v = hash(x * 4001 + y * 7919 + 3);
      const px = SIDE + x * T, py = TOP + y * T;
      if (v % 11 === 0) { g.fillStyle = C.floorLo; g.fillRect(px + 4 + (v >> 6) % 6, py + 6, 1, 3); g.fillRect(px + 5 + (v >> 6) % 6, py + 9, 2, 1); }
      else if (v % 11 === 1) { g.fillStyle = '#8a7fa6'; g.fillRect(px + 3 + (v >> 6) % 9, py + 10 + (v >> 9) % 3, 2, 1); g.fillStyle = C.floorLo; g.fillRect(px + 3 + (v >> 6) % 9, py + 11 + (v >> 9) % 3, 2, 1); }
    }
  }
  // 上の帯：遊園地の三角旗（魔王の部屋の外）
  const tx0 = s.w - 2;
  const roomL = SIDE + (tx0 - 2) * T, roomR = roomL + 5 * T;
  bunting(g, 2, roomL - 2, 4);
  bunting(g, roomR + 2, md.w - 2, 4);
  // 上の帯の岩の上にのれん看板「迷宮開園」の代わりに小さな星
  for (let x = 10; x < roomL - 8; x += 37) { const v = hash(x); g.fillStyle = '#ffe36a'; g.fillRect(x + (v % 7), 16 + (v >> 4) % 10, 1, 1); }
  // 入口の門（下）
  const [ex] = [1];
  const gx = SIDE + ex * T, gy = TOP + s.h * T;
  g.fillStyle = C.floorB; g.fillRect(gx, gy, T, BOTTOM);
  g.fillStyle = '#8a6a4a'; g.fillRect(gx - 3, gy, 3, BOTTOM); g.fillRect(gx + T, gy, 3, BOTTOM);
  g.fillStyle = '#b08a5a'; g.fillRect(gx - 3, gy, 3, 1); g.fillRect(gx + T, gy, 3, 1);
  g.fillStyle = '#ffd23a'; g.fillRect(gx + 2, gy + BOTTOM - 3, T - 4, 1);
  // 入口のアーチ：柱の上に小旗、門の両側にちょうちん
  g.fillStyle = '#c8467a'; g.fillRect(gx - 4, gy + 1, 5, 2); g.fillRect(gx + T - 1, gy + 1, 5, 2);
  for (const lx of [gx - 9, gx + T + 5]) {
    g.fillStyle = '#5a3a2a'; g.fillRect(lx + 1, gy + 1, 1, 2);
    g.fillStyle = '#f08a3c'; g.fillRect(lx, gy + 3, 3, 5);
    g.fillStyle = '#ffe36a'; g.fillRect(lx + 1, gy + 4, 1, 3);
  }
  // 入口の看板「ようこそ」：木の板に点で模様
  const sx = gx + T + 12;
  if (sx + 22 < md.w) {
    g.fillStyle = '#5a3a2a'; g.fillRect(sx + 9, gy + 6, 2, BOTTOM - 6);
    g.fillStyle = '#a0703a'; g.fillRect(sx, gy + 1, 20, 7);
    g.fillStyle = '#c8945a'; g.fillRect(sx, gy + 1, 20, 1);
    g.fillStyle = '#ffe36a'; for (let k = 0; k < 4; k++) g.fillRect(sx + 3 + k * 4, gy + 3 + (k % 2), 2, 2);
  }
  // 魔王の部屋（上の帯、魔王の部屋の前のマスの上）
  const tx = s.w - 2;
  const rx = SIDE + (tx - 2) * T, rw = 5 * T, rpx = SIDE + tx * T;
  g.fillStyle = '#3a1e3e'; g.fillRect(rx, 0, rw, TOP);
  g.fillStyle = '#5a2a4a'; g.fillRect(rx, 0, rw, 3);
  for (let k = 0; k < rw; k += 8) { g.fillStyle = '#4a2448'; g.fillRect(rx + k, 5 + ((k / 8) % 2) * 3, 6, 1); }
  g.fillStyle = C.carpet; g.fillRect(rpx + 2, 6, T - 4, TOP - 6);
  g.fillStyle = C.carpetHi; g.fillRect(rpx + 2, 6, 1, TOP - 6); g.fillRect(rpx + T - 3, 6, 1, TOP - 6);
  g.fillStyle = '#2a1430'; g.fillRect(rx - 1, 0, 1, TOP); g.fillRect(rx + rw, 0, 1, TOP);
  // 垂れ幕（左右）
  for (const bx of [rx + 6, rx + rw - 13]) {
    g.fillStyle = '#5a2a7a'; g.fillRect(bx, 2, 7, 18); g.fillRect(bx + 1, 20, 2, 2); g.fillRect(bx + 4, 20, 2, 2);
    g.fillStyle = C.gold; g.fillRect(bx, 2, 7, 1); g.fillRect(bx + 3, 7, 1, 5); g.fillRect(bx + 2, 8, 3, 1);
    g.fillStyle = '#7a4a9a'; g.fillRect(bx, 3, 1, 17);
  }
  // 玉座
  g.fillStyle = '#7a3a8a'; g.fillRect(rpx - 2, 2, T + 4, 16);
  g.fillStyle = C.gold; g.fillRect(rpx - 2, 2, T + 4, 2); g.fillRect(rpx - 2, 2, 2, 16); g.fillRect(rpx + T, 2, 2, 16);
  return cv;
}

// 岩の飾り
function rockDeco(g, kind, x, y, v) {
  if (kind === 'crystal') {
    const c = (v >> 3) & 1 ? ['#5a4a9a', '#8a7ae0', '#c8b8ff'] : ['#2a6a7a', '#4ab0c0', '#a8f0ff'];
    g.fillStyle = c[0]; g.fillRect(x, y + 3, 2, 4); g.fillRect(x + 5, y + 4, 2, 3);
    g.fillStyle = c[1]; g.fillRect(x + 2, y, 3, 7);
    g.fillStyle = c[2]; g.fillRect(x + 3, y + 1, 1, 3);
  } else if (kind === 'bones') {
    g.fillStyle = '#8a8090'; g.fillRect(x, y + 4, 7, 1); g.fillRect(x, y + 3, 1, 3); g.fillRect(x + 6, y + 3, 1, 3);
    g.fillStyle = '#a8a0b0'; g.fillRect(x + 2, y, 3, 3); g.fillStyle = '#2a2140'; g.fillRect(x + 3, y + 1, 1, 1);
  } else if (kind === 'shroom') {
    g.fillStyle = '#4a3a5a'; g.fillRect(x + 2, y + 3, 1, 3); g.fillRect(x + 6, y + 4, 1, 2);
    g.fillStyle = '#5ad0a0'; g.fillRect(x, y + 1, 5, 2); g.fillRect(x + 5, y + 3, 3, 1);
    g.fillStyle = '#a8ffe0'; g.fillRect(x + 1, y + 1, 1, 1);
  } else if (kind === 'crack') {
    g.fillStyle = '#16101e'; g.fillRect(x, y, 1, 3); g.fillRect(x + 1, y + 3, 1, 2); g.fillRect(x + 2, y + 5, 2, 1);
  } else if (kind === 'gem') {
    g.fillStyle = '#c8467a'; g.fillRect(x + 1, y, 2, 1); g.fillRect(x, y + 1, 4, 2); g.fillRect(x + 1, y + 3, 2, 1);
    g.fillStyle = '#ffb0d0'; g.fillRect(x + 1, y + 1, 1, 1);
  }
}

// 三角旗の糸（遊園地らしく）
function bunting(g, x0, x1, y) {
  if (x1 - x0 < 8) return;
  const cols = ['#ff6a8a', '#ffd23a', '#5ad0c0', '#b98aff'];
  for (let x = x0; x < x1; x++) { const sag = Math.round(Math.sin(((x - x0) / Math.max(1, x1 - x0)) * Math.PI) * 3); g.fillStyle = '#8a7a9a'; g.fillRect(x, y + sag, 1, 1); }
  let i = 0;
  for (let x = x0 + 3; x + 4 < x1; x += 7, i++) {
    const sag = Math.round(Math.sin(((x + 2 - x0) / Math.max(1, x1 - x0)) * Math.PI) * 3);
    g.fillStyle = cols[i % 4];
    g.fillRect(x, y + sag + 1, 5, 1); g.fillRect(x + 1, y + sag + 2, 3, 1); g.fillRect(x + 2, y + sag + 3, 1, 1);
  }
}

function torch(g, x, y, tick) {
  const f = (tick >> 2) & 1;
  g.fillStyle = '#6a4a2a'; g.fillRect(x + 1, y + 3, 2, 5);
  g.fillStyle = '#ff9a3a'; g.fillRect(x, y + f, 4, 3 - f);
  g.fillStyle = '#fff2a0'; g.fillRect(x + 1, y + 1, 2, 1);
}

const tileXY = (s, c) => [SIDE + (c % s.w) * T, TOP + Math.floor(c / s.w) * T];
const FX_LIFE = 12;

// 描く：canvas の実寸に合わせて整数倍で描く。
// o = { frac, fx, sel, reach: [マス], ghost: {k, c, ok}, route: [マス], small, hoverDrop }
export function render(cv, s, o = {}) {
  const dpr = cv.ownerDocument.defaultView.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(cv.clientWidth * dpr));
  const ch = Math.max(1, Math.round(cv.clientHeight * dpr));
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const g = cv.getContext('2d');
  const md = mapDots(s.w, s.h);
  const scale = Math.max(1, Math.floor(Math.min(cw / md.w, ch / md.h)));
  const lw = Math.ceil(cw / scale), lh = Math.ceil(ch / scale);
  const ox = Math.floor((lw - md.w) / 2), oy = Math.floor((lh - md.h) / 2);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  const memo = cv.__memo || (cv.__memo = {});
  const okey = `${lw}x${lh}:${ox},${oy}:${md.w}x${md.h}`;
  if (okey !== memo.outerKey) { memo.outer = drawOuter(lw, lh, ox, oy, md); memo.outerKey = okey; }
  g.drawImage(memo.outer, 0, 0);
  const key = `${s.ver}:${s.w}:${s.h}`;
  if (key !== memo.bgKey || memo.floor !== s.floor) { memo.bg = drawBg(s); memo.bgKey = key; memo.floor = s.floor; }
  g.translate(ox, oy);
  g.drawImage(memo.bg, 0, 0);
  const tick = s.tick, frac = o.frac || 0, fx = o.fx || [];
  const now = tick + frac;

  // たいまつ
  const tx = s.w - 2;
  torch(g, SIDE + (tx - 2) * T + 4, 12, tick);
  torch(g, SIDE + (tx + 3) * T - 8, 12, tick + 2);
  torch(g, SIDE + T - 8, TOP + s.h * T + 2, tick + 1);

  if (o.reach?.length) drawReach(g, s, o.reach, tick);
  if (o.route?.length) drawRoute(g, s, o.route, tick);

  // 驚かせた魔物はぴょんと跳ねる
  const bump = new Map();
  for (const e of fx) if (e.kind === 'hit' && e.c >= 0 && now - e.t < 4) bump.set(e.c, 1);
  const awake = s.heroes.length > 0;
  for (let c = 0; c < s.mons.length; c++) {
    const it = s.mons[c];
    if (!it) continue;
    const [x, y] = tileXY(s, c);
    const step = MONSTERS[it.k].reach === 'step';
    let dy = 0;
    if (bump.has(c)) dy = -2;
    else if (awake && !step) dy = -(((tick >> 3) + c) & 1);
    if (o.ghost && o.ghost.c === c) g.globalAlpha = 0.35;
    g.drawImage(monSprite(it.k), x - 1, y - 1 + dy);
    g.globalAlpha = 1;
    if (it.r > 1) drawStars(g, x, y, it.r);
    if (boostOf(s, c)) drawNote(g, x, y + dy, tick + c * 3);
  }
  if (o.ghost && o.ghost.c >= 0) {
    const [x, y] = tileXY(s, o.ghost.c);
    g.globalAlpha = o.ghost.ok ? 0.8 : 0.35;
    g.drawImage(monSprite(o.ghost.k), x - 1, y - 2);
    g.globalAlpha = 1;
    if (!o.ghost.ok) { g.fillStyle = '#ff6a6a'; g.fillRect(x + 2, y + 7, 12, 2); }
  }

  // 落とし物
  for (const d of s.drops) {
    const [x, y] = tileXY(s, d.c);
    const sp = dropSprite(d.kind);
    const b = ((tick + d.id * 3) >> 2) & 1;
    g.drawImage(sp, x + 8 - sp.width / 2, y + 6 - sp.height / 2 - b);
    if (((tick + d.id) >> 1) % 6 === 0) { g.fillStyle = '#ffffff'; g.fillRect(x + 12, y + 2, 1, 1); }
    if (o.hoverDrop === d.id) { g.strokeStyle = '#ffe36a'; g.lineWidth = 1; g.strokeRect(x + 1.5, y + 0.5, T - 3, T - 3); }
  }

  drawLord(g, s, fx, now);
  drawHeroes(g, s, frac);
  drawParticles(g, s, fx, now, md);
  if (o.sel != null && o.sel >= 0) drawSel(g, s, o.sel, tick);

  // 文字は画面の点で描く（くっきり）
  g.setTransform(1, 0, 0, 1, 0, 0);
  drawFx(g, s, fx, now, ox * scale, oy * scale, scale, o.small);
  return { scale, ox: ox * scale, oy: oy * scale, md };
}

// おうえんされている魔物の音符
function drawNote(g, x, y, tick) {
  const b = (tick >> 3) & 1;
  const nx = x, ny = y - 1 - b;
  g.fillStyle = '#1c1430'; g.fillRect(nx - 1, ny - 1, 6, 7);
  g.fillStyle = '#ff8fd0'; g.fillRect(nx + 2, ny, 1, 4); g.fillRect(nx + 3, ny, 1, 1); g.fillRect(nx, ny + 3, 3, 2);
}

function drawStars(g, x, y, r) {
  g.fillStyle = r === 3 ? '#ffd23a' : '#ffe36a';
  for (let k = 0; k < r - 1; k++) {
    const sx = x + 11 - k * 4, sy = y + 1;
    g.fillStyle = '#1c1430'; g.fillRect(sx - 1, sy - 1, 5, 5);
    g.fillStyle = r === 3 ? '#ffd23a' : '#fff2a0'; g.fillRect(sx + 1, sy, 1, 3); g.fillRect(sx, sy + 1, 3, 1);
  }
}

function drawReach(g, s, cells, tick) {
  const a = 0.18 + 0.06 * ((tick >> 3) & 1);
  for (const c of cells) {
    const [x, y] = tileXY(s, c);
    g.fillStyle = s.floor[c] ? `rgba(255,227,106,${a + 0.12})` : `rgba(255,227,106,${a * 0.5})`;
    g.fillRect(x, y, T, T);
  }
}

function drawRoute(g, s, cells, tick) {
  const n = cells.length;
  for (let i = 0; i < n; i++) {
    const [x, y] = tileXY(s, cells[i]);
    const on = ((i - (tick >> 1)) % 6 + 6) % 6 === 0;
    g.fillStyle = on ? '#ffffff' : 'rgba(255,255,255,0.55)';
    g.fillRect(x + 7, y + 7, 2, 2);
  }
}

function drawLord(g, s, fx, now) {
  const tx = s.w - 2;
  let shout = false, jump = 0;
  for (const e of fx) {
    const age = now - e.t;
    if (e.kind === 'shout' && age >= 0 && age < 18) shout = true;
    if (e.kind === 'throne' && age >= 0 && age < 6) jump = -2;
  }
  const bob = shout ? -2 : jump || -(((Math.floor(now) >> 3) & 1));
  g.drawImage(lordSprite(shout), SIDE + tx * T + T / 2 - 13, 6 + bob);
}

function drawHeroes(g, s, frac) {
  const star = starSprite();
  const list = s.heroes.filter((h) => h.mode !== 'out' && !(h.mode === 'walk' && h.from === ENTRANCE && h.t * 2 < h.dur && h.t < 1));
  list.sort((a, b) => heroPos(s, a, frac)[1] - heroPos(s, b, frac)[1]);
  for (const h of list) {
    const [hx, hy] = heroPos(s, h, frac);
    const size = h.boss ? 18 : 12;
    let x = Math.round(SIDE + hx * T - size / 2 + ((h.id * 7) % 5) - 2);
    let y = Math.round(TOP + hy * T - size + 4);
    const walking = h.mode === 'walk' || h.mode === 'leave' || h.mode === 'throne';
    const stuck = h.mode === 'walk' && s.tick < h.stopUntil;
    const frame = walking && !stuck ? ((s.tick + h.id) >> 1) & 1 : 0;
    const out = h.mode === 'dizzy' || h.mode === 'leave';
    if (out) x += ((s.tick >> 1) & 1) ? 1 : -1;
    if (stuck) y += 3;
    if (h.mode === 'scared') { g.globalAlpha = Math.max(0, 1 - h.t / 10); y -= h.t; }
    if (h.mode === 'leave') g.globalAlpha = 0.8;
    // 入口の門をくぐる間は下を切る
    if (h.to === ENTRANCE || h.from === ENTRANCE) {
      g.save(); g.beginPath(); g.rect(x - 4, y - 8, size + 8, TOP + s.h * T + 6 - (y - 8)); g.clip();
      g.drawImage(heroSprite(h.type, h.boss, frame), x - 1, y - 1);
      g.restore();
    } else if (h.mode === 'dizzy' && ((s.tick >> 1) & 1)) {
      // 目を回した：左右に向きを変えてくるくる回る
      g.save(); g.translate(x - 1 + size + 2, y - 1); g.scale(-1, 1);
      g.drawImage(heroSprite(h.type, h.boss, 0), 0, 0);
      g.restore();
    } else g.drawImage(heroSprite(h.type, h.boss, frame), x - 1, y - 1);
    g.globalAlpha = 1;
    if (out) {
      for (let k = 0; k < 3; k++) {
        const a = (s.tick + frac) * 0.45 + (k * Math.PI * 2) / 3;
        g.drawImage(star, Math.round(x + size / 2 - 3 + Math.cos(a) * 5), Math.round(y - 4 + Math.sin(a) * 1.5));
      }
      continue;
    }
    if (h.mode !== 'walk') continue;
    // 元気（減ったら出す）と状態の印
    const bw = h.boss ? 14 : 9;
    const bx = x + Math.round((size - bw) / 2), by = y - 3;
    if (h.hp < h.hpMax) {
      g.fillStyle = '#1c1430'; g.fillRect(bx - 1, by - 1, bw + 2, 3);
      g.fillStyle = '#ff8fb0'; g.fillRect(bx, by, Math.max(1, Math.round((bw * h.hp) / h.hpMax)), 1);
    }
    let k = 0;
    for (const st of STATUS_IDS) {
      if ((h.st[st] || 0) <= s.tick) continue;
      g.fillStyle = '#1c1430'; g.fillRect(bx + k * 3 - 1, by - 5, 4, 4);
      g.fillStyle = STATUS[st].color; g.fillRect(bx + k * 3, by - 4, 2, 2);
      k++;
    }
  }
}

// 粒：目を回すと星が飛び散る・評判で紙吹雪・一声の輪・驚いた所の火花
const CONFETTI = ['#ff6a8a', '#ffd23a', '#5ad0c0', '#b98aff', '#7af0ff', '#ffffff'];
function drawParticles(g, s, fx, now, md) {
  const tx = s.w - 2;
  let sparks = 0;
  for (let i = 0; i < 9; i++) {
    const v = hash(i * 977 + 13);
    const t = now * (0.08 + (v % 7) / 100) + i * 40;
    const px = Math.round(((v % md.w) + Math.sin(t * 0.07) * 18 + md.w) % md.w);
    const py = Math.round(TOP + ((((v >> 8) % (md.h - TOP - BOTTOM)) + Math.cos(t * 0.05) * 12) + md.h) % (md.h - TOP - BOTTOM));
    g.globalAlpha = 0.35 + 0.35 * Math.sin(t * 0.3);
    g.fillStyle = i % 3 ? '#c8ffa0' : '#ffe36a';
    g.fillRect(px, py, 1, 1);
  }
  g.globalAlpha = 1;
  for (const e of fx) {
    const age = now - e.t;
    if (age < 0) continue;
    if (e.kind === 'dizzy' && age < 14 && e.at >= 0) {
      const [cx, cy] = tileXY(s, e.at);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + (e.id || 0);
        const sp = 1.1 + (i % 3) * 0.35;
        const px = cx + 8 + Math.cos(a) * sp * age, py = cy + 4 + Math.sin(a) * sp * age - 4 + age * age * 0.06;
        g.globalAlpha = Math.max(0, 1 - age / 14);
        g.fillStyle = i % 2 ? '#ffe36a' : '#ff8fd0';
        g.fillRect(Math.round(px), Math.round(py), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
      }
      g.globalAlpha = 1;
    } else if (e.kind === 'hit' && age < 3 && e.at >= 0 && sparks < 30) {
      sparks++;
      const [cx, cy] = tileXY(s, e.at);
      const r = 2 + Math.round(age * 1.5);
      g.fillStyle = e.liked ? '#7af0ff' : e.weak > 100 ? '#ffb347' : '#ffffff';
      g.fillRect(cx + 8 - r, cy + 2, 1, 1); g.fillRect(cx + 8 + r, cy + 2, 1, 1); g.fillRect(cx + 8, cy + 2 - r, 1, 1);
    } else if (e.kind === 'rank' && age < 60) {
      for (let i = 0; i < 48; i++) {
        const v = hash(i * 7919 + e.rank * 31);
        const x0 = v % md.w, fall = 0.9 + ((v >> 8) % 10) / 10;
        const py = -6 + (age - ((v >> 12) % 12)) * fall * 2.2;
        if (py < -4 || py > md.h) continue;
        const px = x0 + Math.round(Math.sin((age + i) * 0.3) * 3);
        g.globalAlpha = Math.min(1, (60 - age) / 12);
        g.fillStyle = CONFETTI[i % CONFETTI.length];
        g.fillRect(px, Math.round(py), (i % 3) + 1, i % 2 ? 2 : 1);
      }
      g.globalAlpha = 1;
    } else if (e.kind === 'shout' && age < 16) {
      const cx = SIDE + tx * T + T / 2, cy = 18;
      const r = age * 9;
      g.globalAlpha = Math.max(0, 1 - age / 16);
      g.fillStyle = age < 8 ? '#ff8fd0' : '#b98aff';
      const n = Math.max(24, Math.round(r * 1.2));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 2, 2);
      }
      g.globalAlpha = 1;
    }
  }
}

function drawSel(g, s, c, tick) {
  const [x, y] = tileXY(s, c);
  g.fillStyle = (tick >> 2) & 1 ? '#ffe36a' : '#ffb347';
  const L = 4;
  for (const [ax, ay, dx, dy] of [[x, y, 1, 1], [x + T - 1, y, -1, 1], [x, y + T - 1, 1, -1], [x + T - 1, y + T - 1, -1, -1]]) {
    g.fillRect(Math.min(ax, ax + dx * (L - 1)), ay, L, 1);
    g.fillRect(ax, Math.min(ay, ay + dy * (L - 1)), 1, L);
  }
}

function drawFx(g, s, fx, now, ox, oy, scale, small) {
  const font = small ? 10 : Math.max(11, Math.round(scale * 5));
  g.font = `${font}px "DotGothic16", monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  let shown = 0;
  for (let i = fx.length - 1; i >= 0 && shown < 48; i--) {
    const e = fx[i];
    if (e.kind !== 'hit' && e.kind !== 'dizzy' && e.kind !== 'throne' && e.kind !== 'pick') continue;
    const age = now - e.t;
    if (age < 0 || age > FX_LIFE) continue;
    shown++;
    let cx, cy, text, color;
    if (e.kind === 'throne') {
      cx = ox + (SIDE + (s.w - 2) * T + T / 2) * scale; cy = oy + 30 * scale;
      text = `+${e.amount}`; color = '#d8b8ff';
    } else {
      const c = e.kind === 'pick' ? e.c : e.at;
      if (c < 0 || c >= s.w * s.h) continue;
      cx = ox + (SIDE + (c % s.w) * T + T / 2) * scale;
      cy = oy + (TOP + Math.floor(c / s.w) * T - 2) * scale;
      if (e.kind === 'hit') { text = `${e.amount}`; color = e.liked ? '#7af0ff' : e.weak > 100 ? '#ffb347' : e.combo >= 10 ? '#ffe36a' : '#ffffff'; }
      else if (e.kind === 'dizzy') { text = `+${e.bonus}`; color = '#ff8fd0'; cy -= 8 * scale; }
      else { text = e.what === 'ticket' ? '札！' : `+${e.amount}`; color = '#ffd23a'; cy -= 6 * scale; }
    }
    const rise = (age / FX_LIFE) * 8 * scale;
    g.globalAlpha = Math.min(1, (FX_LIFE - age) / 4);
    g.lineWidth = Math.max(2, Math.round(font / 4));
    g.strokeStyle = '#1c1430';
    g.strokeText(text, cx, cy - rise);
    g.fillStyle = color;
    g.fillText(text, cx, cy - rise);
    if (e.kind === 'hit' && e.combo >= 5 && age < 8 && e.combo % 5 === 0) {
      const t2 = `${e.combo}連鎖`;
      g.strokeText(t2, cx, cy - rise - font);
      g.fillStyle = '#ff8fd0';
      g.fillText(t2, cx, cy - rise - font);
    }
  }
  g.globalAlpha = 1;
  // 真ん中に大きく：一声・大物・評判・当たり
  for (const e of fx) {
    const age = now - e.t;
    let text = null, color = '#ffd23a', life = 30;
    if (e.kind === 'shout') { text = 'わっ！！'; color = '#ff8fd0'; life = 18; }
    if (e.kind === 'party' && e.boss) { text = '大物が来た！'; color = '#ff6a6a'; }
    if (e.kind === 'rank') { text = `評判 ${e.rank}！`; color = '#7af0ff'; }
    if (e.kind === 'reward') { text = '当たり！'; life = 45; }
    if (!text || age < 0 || age > life) continue;
    if (e.kind === 'shout') {
      g.globalAlpha = Math.max(0, 0.35 - age / 40);
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    }
    if (e.kind === 'party' && e.boss) {
      const W = g.canvas.width, H = g.canvas.height;
      const grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7);
      grd.addColorStop(0, 'rgba(255,60,80,0)'); grd.addColorStop(1, 'rgba(255,60,80,0.55)');
      g.globalAlpha = Math.max(0, 0.5 + 0.5 * Math.sin(age * 0.6)) * Math.max(0, 1 - age / life);
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
    }
    if (e.kind === 'reward' && e.k) {
      const cx = g.canvas.width / 2, cy = g.canvas.height * 0.45 + font * 4;
      g.save(); g.translate(cx, cy); g.rotate(age * 0.05);
      g.globalAlpha = Math.max(0, Math.min(1, age / 4, (life - age) / 8)) * 0.55;
      g.fillStyle = '#ffd23a';
      const R = Math.min(g.canvas.width, g.canvas.height) * 0.35;
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, (i / 12) * Math.PI * 2, (i / 12) * Math.PI * 2 + 0.18); g.closePath(); g.fill(); }
      g.restore();
    }
    const big = Math.round(font * (small ? 1.8 : 2));
    g.font = `${big}px "DotGothic16", monospace`;
    g.globalAlpha = Math.min(1, (life - age) / 6, age / 2 + 0.3);
    const cx = g.canvas.width / 2, cy = g.canvas.height * 0.45 - Math.min(age, 8) * (small ? 1 : 2);
    g.lineWidth = Math.max(3, big / 5);
    g.strokeStyle = '#1c1430';
    g.strokeText(text, cx, cy);
    g.fillStyle = color;
    g.fillText(text, cx, cy);
    if (e.kind === 'reward' && e.k) {
      const k = Math.max(2, scale * 2);
      g.imageSmoothingEnabled = false;
      g.drawImage(monSprite(e.k), Math.round(cx - 9 * k), Math.round(cy + big * 0.6), 18 * k, 18 * k);
    }
    g.font = `${font}px "DotGothic16", monospace`;
  }
  g.globalAlpha = 1;
}

// 動く物があるか（なければ描き直さない）
export function moving(s, fx) {
  if (s.heroes.length || s.drops.length) return true;
  return fx.some((e) => s.tick - e.t <= 60);
}

// 画面の点 → マスの番号
export function cellFromPoint(info, s, px, py) {
  const x = (px - info.ox) / info.scale - SIDE, y = (py - info.oy) / info.scale - TOP;
  const cx = Math.floor(x / T), cy = Math.floor(y / T);
  if (cx < 0 || cy < 0 || cx >= s.w || cy >= s.h) return -1;
  return cy * s.w + cx;
}

// 画面の点に近い落とし物（小窓とタブで拾う）
export function dropAt(info, s, px, py) {
  const x = (px - info.ox) / info.scale, y = (py - info.oy) / info.scale;
  let best = null, bd = 13 * 13;
  for (const d of s.drops) {
    const dx = SIDE + (d.c % s.w) * T + 8 - x, dy = TOP + Math.floor(d.c / s.w) * T + 6 - y;
    const dd = dx * dx + dy * dy;
    if (dd < bd) { bd = dd; best = d; }
  }
  return best;
}

// 魔物の届く所（マスの番号）
export function reachCells(s, k, c) {
  const out = [];
  const mx = c % s.w, my = Math.floor(c / s.w);
  for (const [dx, dy] of REACH[MONSTERS[k].reach].cells) {
    const x = mx + dx, y = my + dy;
    if (x >= 0 && y >= 0 && x < s.w && y < s.h) out.push(y * s.w + x);
  }
  return out;
}

export { entryCell, throneCell, heroCell, THRONE };
