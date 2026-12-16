// ダンジョンの絵。タブの格子と小窓の縮図が同じ関数で描く。
// 1ドット = 画面の点の整数倍（決めたこと 12/16：点に合わせる）。横と縦のドット数は窓に合わせて変える。
import { heroPos, ENTRANCE } from '../core/sim.js';
import { PIECES, STATUS } from '../core/data.js';
import { pieceSprite, heroSprite, lordSprite, starSprite } from './sprites.js';

export const ROOM = 32;
export const MARGIN = 12;
export const mapDots = (w, h) => ({ w: w * ROOM + 2 * MARGIN, h: h * ROOM + 2 * MARGIN });

const C = {
  rock: '#2a2238', rockDot: '#3a3050', rockDark: '#1e182a',
  floor: '#6a5f80', floorLine: '#5a5070', floorHi: '#7c7194',
  wall: '#14101e', torch: '#ffb347', door: '#c84a4a', carpet: '#a83a5a',
};

function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return (n ^ (n >>> 15)) >>> 0; }

// 岩の地（窓いっぱい。ドット座標で決まった模様）
function drawRock(g, x0, y0, w, h) {
  g.fillStyle = C.rock; g.fillRect(x0, y0, w, h);
  const step = 6;
  const sx = Math.floor(x0 / step) * step, sy = Math.floor(y0 / step) * step;
  for (let y = sy; y < y0 + h; y += step) {
    for (let x = sx; x < x0 + w; x += step) {
      const v = hash((x * 7349) ^ (y * 2971));
      if (v % 5 === 0) { g.fillStyle = C.rockDot; g.fillRect(x + (v >> 3) % 4, y + (v >> 5) % 4, 2, 1); }
      else if (v % 7 === 0) { g.fillStyle = C.rockDark; g.fillRect(x + (v >> 4) % 4, y + (v >> 6) % 4, 1, 2); }
    }
  }
}

function roomXY(c, w) { return [MARGIN + (c % w) * ROOM, MARGIN + Math.floor(c / w) * ROOM]; }

function drawRooms(g, grid, w, h) {
  for (let c = 0; c < grid.length; c++) {
    if (!grid[c]) continue;
    const [x, y] = roomXY(c, w);
    g.fillStyle = C.floor; g.fillRect(x, y, ROOM, ROOM);
    // 床の石
    g.fillStyle = C.floorLine;
    for (let k = 0; k < ROOM; k += 8) { g.fillRect(x, y + k, ROOM, 1); }
    for (let k = 0; k < 4; k++) g.fillRect(x + ((k % 2) ? 12 : 4) + (c % 3) * 4, y + k * 8, 1, 8);
    g.fillStyle = C.floorHi; g.fillRect(x + 1, y + 1, ROOM - 2, 1);
  }
  // 壁：となりが岩なら壁を描く
  g.fillStyle = C.wall;
  for (let c = 0; c < grid.length; c++) {
    if (!grid[c]) continue;
    const [x, y] = roomXY(c, w);
    const cx = c % w, cy = Math.floor(c / w);
    if (cy === 0 || !grid[c - w]) g.fillRect(x, y, ROOM, 2);
    if (cy === h - 1 || !grid[c + w]) g.fillRect(x, y + ROOM - 2, ROOM, 2);
    if (cx === 0 || !grid[c - 1]) g.fillRect(x, y, 2, ROOM);
    if (cx === w - 1 || !grid[c + 1]) g.fillRect(x + ROOM - 2, y, 2, ROOM);
  }
}

function drawGates(g, w, h, tick) {
  // 入口（左下の部屋の下）
  const ex = MARGIN + 8, ey = MARGIN + h * ROOM - 2;
  g.fillStyle = '#4a3a2a'; g.fillRect(ex - 2, ey, 20, MARGIN + 2);
  g.fillStyle = '#d8c0a0'; g.fillRect(ex, ey, 16, MARGIN);
  g.fillStyle = C.floor; g.fillRect(ex + 2, ey, 12, MARGIN);
  // 魔王の部屋（右上の部屋の上）
  const tx = MARGIN + (w - 1) * ROOM + 6;
  g.fillStyle = C.carpet; g.fillRect(tx, 0, 20, MARGIN + 2);
  g.fillStyle = '#ffd23a'; g.fillRect(tx, 0, 1, MARGIN + 2); g.fillRect(tx + 19, 0, 1, MARGIN + 2);
  // たいまつ
  const f = (tick >> 2) & 1;
  for (const [x, y] of [[MARGIN - 6, MARGIN + h * ROOM - 10], [MARGIN + w * ROOM + 2, MARGIN + 4]]) {
    g.fillStyle = '#6a4a2a'; g.fillRect(x + 1, y + 3, 2, 5);
    g.fillStyle = C.torch; g.fillRect(x, y + f, 4, 3 - f);
    g.fillStyle = '#fff2a0'; g.fillRect(x + 1, y + 1, 2, 1);
  }
}

function drawPieces(g, grid, w) {
  for (let c = 0; c < grid.length; c++) {
    const cell = grid[c];
    if (!cell || !cell.p) continue;
    const [x, y] = roomXY(c, w);
    g.drawImage(pieceSprite(cell.p.k, cell.p.r), x - 1, y - 1);
  }
}

function drawHeroes(g, s, frac) {
  const p = s.party;
  if (!p) return;
  const star = starSprite();
  for (const h of p.heroes) {
    if (h.mode === 'out') continue;
    const [rx, ry] = heroPos(s, h, frac);
    const size = h.boss ? 24 : 16;
    let x = Math.round(MARGIN + rx * ROOM - size / 2);
    let y = Math.round(MARGIN + ry * ROOM - size + 4);
    const walking = h.mode === 'walk' || h.mode === 'leave' || h.mode === 'throne';
    const frame = walking ? ((s.tick + h.id) >> 2) & 1 : 0;
    if (h.mode === 'dizzy' || h.mode === 'leave') x += ((s.tick >> 1) & 1) ? 1 : -1;
    if (h.mode === 'fall') y += 2;
    if (h.to === ENTRANCE && h.mode === 'walk') continue;
    g.drawImage(heroSprite(h.type, h.boss, frame), x - 1, y - 1);
    if (h.mode === 'dizzy' || h.mode === 'leave') {
      for (let k = 0; k < 3; k++) {
        const a = (s.tick + frac) * 0.35 + (k * Math.PI * 2) / 3;
        g.drawImage(star, Math.round(x + size / 2 - 2 + Math.cos(a) * 6), Math.round(y - 3 + Math.sin(a) * 2));
      }
    } else if (h.st) {
      g.fillStyle = STATUS[h.st].color;
      g.fillRect(x + size / 2 - 2, y - 4, 4, 3);
    }
  }
}

function drawLord(g, w, tick, surprised) {
  const tx = MARGIN + (w - 1) * ROOM + 4;
  const bob = surprised ? -3 : ((tick >> 3) & 1);
  g.save();
  g.beginPath(); g.rect(tx - 4, 0, 32, MARGIN); g.clip();
  g.drawImage(lordSprite(), tx - 1, -13 + bob);
  g.restore();
}

// 描く：canvas の実寸に合わせて整数倍で描く。o = { frac, live, sel, fx, tick, view }
export function render(cv, s, o = {}) {
  const dpr = cv.ownerDocument.defaultView.devicePixelRatio || 1;
  const cw = Math.max(1, Math.round(cv.clientWidth * dpr));
  const ch = Math.max(1, Math.round(cv.clientHeight * dpr));
  if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
  const g = cv.getContext('2d');
  const grid = o.live && s.party ? s.party.live : s.grid;
  const w = o.live && s.party ? s.party.w : s.w;
  const h = o.live && s.party ? s.party.h : s.h;
  const md = mapDots(w, h);
  const scale = Math.max(1, Math.floor(Math.min(cw / md.w, ch / md.h)));
  const lw = Math.ceil(cw / scale), lh = Math.ceil(ch / scale);
  const ox = Math.floor((lw - md.w) / 2), oy = Math.floor((lh - md.h) / 2);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  drawRock(g, 0, 0, lw, lh);
  g.translate(ox, oy);
  const tick = s.tick;
  drawRooms(g, grid, w, h);
  drawGates(g, w, h, tick);
  if (o.changed) drawChanged(g, s, w);
  drawPieces(g, grid, w);
  if (o.sel != null && o.sel >= 0) drawSel(g, o.sel, w, tick, grid[o.sel]);
  if (o.route) drawRoute(g, o.route, w, h);
  const surprised = s.party?.heroes.some((x) => x.mode === 'lord');
  drawLord(g, w, tick, surprised);
  drawHeroes(g, s, o.frac || 0);
  // 文字は画面の点で描く（くっきり）
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (o.fx) drawFx(g, o.fx, s, (ox) * scale, (oy) * scale, scale, w, o.frac || 0, o.small);
  return { scale, ox: ox * scale, oy: oy * scale, md };
}

function drawSel(g, c, w, tick, cell) {
  const [x, y] = roomXY(c, w);
  g.fillStyle = (tick >> 2) & 1 ? '#ffe36a' : '#ffb347';
  const L = 6;
  for (const [ax, ay, dx, dy] of [[x, y, 1, 1], [x + ROOM - 1, y, -1, 1], [x, y + ROOM - 1, 1, -1], [x + ROOM - 1, y + ROOM - 1, -1, -1]]) {
    g.fillRect(Math.min(ax, ax + dx * (L - 1)), ay, L, 1);
    g.fillRect(ax, Math.min(ay, ay + dy * (L - 1)), 1, L);
  }
  if (!cell) { g.fillStyle = 'rgba(255,227,106,0.18)'; g.fillRect(x, y, ROOM, ROOM); }
}

function drawChanged(g, s, w) {
  if (!s.party) return;
  const live = s.party.live;
  for (let c = 0; c < s.grid.length; c++) {
    const a = s.grid[c], b = live[c];
    const same = (!a && !b) || (a && b && JSON.stringify(a.p) === JSON.stringify(b.p));
    if (same) continue;
    const [x, y] = roomXY(c, w);
    g.fillStyle = 'rgba(122,208,255,0.25)'; g.fillRect(x, y, ROOM, ROOM);
  }
}

function drawRoute(g, cells, w) {
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = 1; i < cells.length; i++) {
    const [ax, ay] = roomXY(cells[i - 1], w), [bx, by] = roomXY(cells[i], w);
    const n = 8;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      g.fillRect(Math.round(ax + 15 + (bx - ax) * t), Math.round(ay + 15 + (by - ay) * t), 2, 2);
    }
  }
}

const FX_LIFE = 14;
function drawFx(g, fx, s, ox, oy, scale, w, frac, small) {
  const now = s.tick + frac;
  const font = small ? 11 : Math.max(12, Math.round(scale * 4.2));
  g.font = `${font}px "DotGothic16", monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const e of fx) {
    if (e.kind !== 'hit' && e.kind !== 'dizzy' && e.kind !== 'throne') continue;
    const age = now - e.t;
    if (age < 0 || age > FX_LIFE) continue;
    let cx, cy;
    if (e.kind === 'throne') { cx = ox + (MARGIN + (w - 0.5) * ROOM) * scale; cy = oy + MARGIN * scale; }
    else { const [x, y] = roomXY(e.cell, w); cx = ox + (x + ROOM / 2) * scale; cy = oy + (y + 8) * scale; }
    const rise = (age / FX_LIFE) * 10 * scale;
    g.globalAlpha = Math.min(1, (FX_LIFE - age) / 5);
    let text, color;
    if (e.kind === 'hit') {
      text = `+${e.amount}`;
      color = e.chain > 0 ? '#ffe36a' : e.weak > 100 ? '#ffb347' : '#ffffff';
    } else if (e.kind === 'dizzy') { text = `+${e.bonus}`; color = '#ff8fd0'; cy -= 6 * scale; }
    else { text = `+${e.amount}`; color = '#d8b8ff'; }
    g.lineWidth = Math.max(2, scale * 0.9);
    g.strokeStyle = '#1c1430';
    g.strokeText(text, cx, cy - rise);
    g.fillStyle = color;
    g.fillText(text, cx, cy - rise);
    if (e.kind === 'hit' && e.chain > 0) {
      const t2 = `連鎖${e.chain}`;
      g.strokeText(t2, cx, cy - rise - font);
      g.fillStyle = '#ff8fd0';
      g.fillText(t2, cx, cy - rise - font);
    }
  }
  g.globalAlpha = 1;
  // 大物が来た・当たり：真ん中に大きく
  for (const e of fx) {
    const age = now - e.t;
    const boss = e.kind === 'party' && e.boss;
    if (!(e.kind === 'reward' || boss) || age < 0 || age > 50) continue;
    const big = Math.round(font * 1.6);
    g.font = `${big}px "DotGothic16", monospace`;
    g.globalAlpha = Math.min(1, (50 - age) / 10, age / 3 + 0.2);
    const cx = g.canvas.width / 2, cy = g.canvas.height * 0.42 - Math.min(age, 10);
    const text = e.kind === 'reward' ? '当たり！' : '大物が来た！';
    g.lineWidth = Math.max(3, big / 6);
    g.strokeStyle = '#1c1430';
    g.strokeText(text, cx, cy);
    g.fillStyle = e.kind === 'reward' ? '#ffd23a' : '#ff6a6a';
    g.fillText(text, cx, cy);
    if (e.kind === 'reward' && e.piece) {
      const sp = pieceSprite(e.piece, 1);
      const k = Math.max(2, Math.round(scale * 1.5));
      g.imageSmoothingEnabled = false;
      g.drawImage(sp, Math.round(cx - 17 * k), Math.round(cy + big * 0.7), 34 * k, 34 * k);
    }
  }
  g.globalAlpha = 1;
}

// 動く物があるか（なければ描き直さない）
export function moving(s, fx) {
  if (s.party) return true;
  return fx.some((e) => s.tick - e.t <= (e.kind === 'reward' ? 50 : FX_LIFE));
}

// 画面の点 → 部屋の番号（タブのクリック）
export function cellFromPoint(info, s, px, py) {
  const x = (px - info.ox) / info.scale - MARGIN, y = (py - info.oy) / info.scale - MARGIN;
  const cx = Math.floor(x / ROOM), cy = Math.floor(y / ROOM);
  if (cx < 0 || cy < 0 || cx >= s.w || cy >= s.h) return -1;
  return cy * s.w + cx;
}

export { PIECES };
