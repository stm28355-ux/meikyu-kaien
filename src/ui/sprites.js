// 絵（全部コード）。形を小さな画面に描き、ふちの半透明を切ってドット絵にする。
// 絵は A ふち取り（② で決定）：濃いふち・左上が明るく下が暗い。
// どの絵も、まわりに1ドットのすき間をつけた (w+2)×(h+2) で作る（ふちのため）。描く側は 1 ドット左上へずらす。

const cache = new Map();
const OUTLINE = [42, 26, 58];

function post(img, w, h) {
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  const src = new Uint8ClampedArray(d);
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3]) {
        const k = (!A(x, y - 1) || !A(x - 1, y)) ? 1.18 : !A(x, y + 1) ? 0.72 : 1;
        for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * k);
      } else if (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1)) {
        d[i] = OUTLINE[0]; d[i + 1] = OUTLINE[1]; d[i + 2] = OUTLINE[2]; d[i + 3] = 255;
      }
    }
  }
}

// 顔などの細かい点は、ふち取りの後で描く（ふちで潰れないように）
function make(key, w, h, draw, detail = null) {
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas');
  cv.width = w + 2; cv.height = h + 2;
  const g = cv.getContext('2d');
  g.translate(1, 1);
  draw(g);
  const img = g.getImageData(0, 0, w + 2, h + 2);
  post(img, w + 2, h + 2);
  g.putImageData(img, 0, 0);
  if (detail) { g.save(); g.translate(1, 1); detail(g); g.restore(); }
  cache.set(key, cv);
  return cv;
}

const ell = (g, x, y, rx, ry, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const P = (g, pts, c) => {
  g.fillStyle = c; g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath(); g.fill();
};
const INK = '#1c1430';
// 目（1×2 の点、上に光）・口・ほっぺ
function eyes(g, x1, x2, y, c = INK, tall = 2) { R(g, x1, y, 1, tall, c); R(g, x2, y, 1, tall, c); }
function mouth(g, x, y, w = 2, c = INK) { R(g, x, y, w, 1, c); }
function cheeks(g, x1, x2, y) { R(g, x1, y, 1, 1, '#ff8fb0'); R(g, x2, y, 1, 1, '#ff8fb0'); }

// ---- 魔物（16×16） ----

const MON = {
  slime: [(g) => {
    ell(g, 8, 10.5, 7.2, 5.2, '#5fc26b'); R(g, 1, 10, 14, 5, '#5fc26b'); P(g, [5, 7, 8, 2.5, 11, 7], '#5fc26b');
    R(g, 2, 14, 12, 1, '#3e9a4c');
  }, (g) => { R(g, 5, 6, 2, 1, '#d8ffd0'); R(g, 4, 7, 1, 1, '#d8ffd0'); eyes(g, 6, 10, 9); mouth(g, 7, 12); cheeks(g, 4, 12, 11); }],
  bat: [(g) => {
    P(g, [8, 7, 1, 3, 0, 10, 2.5, 9, 4, 12, 6, 10, 8, 11], '#6a4ab0');
    P(g, [8, 7, 15, 3, 16, 10, 13.5, 9, 12, 12, 10, 10, 8, 11], '#6a4ab0');
    ell(g, 8, 8.5, 3.6, 3.6, '#7a5ac0'); P(g, [5, 6, 5.5, 2.5, 7.5, 5.5], '#7a5ac0'); P(g, [11, 6, 10.5, 2.5, 8.5, 5.5], '#7a5ac0');
  }, (g) => { R(g, 6, 7, 1, 1, '#ffe36a'); R(g, 9, 7, 1, 1, '#ffe36a'); R(g, 7, 10, 1, 1, '#ffffff'); R(g, 9, 10, 1, 1, '#ffffff'); }],
  pit: [(g) => {
    ell(g, 8, 9, 7.6, 5.8, '#7a5a42'); ell(g, 8, 9.4, 5.6, 4, '#1a1020');
    R(g, 1, 6, 2, 1, '#9a7a5a'); R(g, 13, 12, 2, 1, '#9a7a5a');
  }, (g) => { R(g, 6, 9, 1, 2, '#ffd23a'); R(g, 9, 9, 1, 2, '#ffd23a'); R(g, 3, 7, 10, 1, '#3a2a30'); }],
  bucket: [(g) => {
    P(g, [3.5, 5, 12.5, 5, 13.5, 15, 2.5, 15], '#8a6440'); R(g, 3, 7, 10, 1, '#5a3c22'); R(g, 2.5, 13, 11, 1, '#5a3c22');
    ell(g, 8, 5, 4.8, 1.6, '#4aa3e0'); P(g, [12, 3, 14, 0.5, 15, 3, 13.5, 4.5], '#4aa3e0');
  }, (g) => { R(g, 6, 4, 2, 1, '#cfeeff'); eyes(g, 6, 9, 9); mouth(g, 7, 11); cheeks(g, 5, 10, 10); }],
  shroom: [(g) => {
    R(g, 5, 8, 6, 7, '#f0e0c0'); ell(g, 8, 6.5, 7.2, 4.6, '#c0407a'); R(g, 1, 7, 14, 2, '#c0407a');
  }, (g) => { R(g, 4, 4, 2, 2, '#ffe8f0'); R(g, 10, 3, 2, 1, '#ffe8f0'); R(g, 7, 6, 1, 1, '#ffe8f0'); R(g, 12, 6, 1, 1, '#ffe8f0'); eyes(g, 6, 9, 10); mouth(g, 7, 13); }],
  rat: [(g) => {
    ell(g, 9, 11, 5.6, 3.6, '#9a8aa8'); ell(g, 4.5, 9.5, 3.4, 2.8, '#9a8aa8'); P(g, [1, 10, 2.5, 8.5, 3, 10.5], '#9a8aa8');
    ell(g, 5.5, 6.5, 1.8, 1.8, '#9a8aa8'); P(g, [14, 11, 16, 7, 15.5, 11.5], '#b89ab0'); R(g, 6, 14, 2, 1, '#7a6a88'); R(g, 11, 14, 2, 1, '#7a6a88');
  }, (g) => { R(g, 5, 6, 1, 1, '#ff8fb0'); R(g, 4, 9, 1, 1, INK); R(g, 1, 10, 1, 1, '#ff6a8a'); R(g, 7, 10, 1, 1, '#ff8fb0'); }],
  spin: [(g) => {
    R(g, 0.5, 0.5, 15, 15, '#c89a3a'); R(g, 1.5, 1.5, 13, 13, '#e8c050');
    g.strokeStyle = '#8a5a1a'; g.lineWidth = 1.3; g.beginPath();
    for (let a = 0.6; a < 14.5; a += 0.25) { const r = 0.6 + a * 0.43; g.lineTo(8 + Math.cos(a) * r, 8 + Math.sin(a) * r); }
    g.stroke();
  }, (g) => { R(g, 6, 7, 1, 2, INK); R(g, 9, 7, 1, 2, INK); R(g, 7, 10, 2, 1, INK); }],
  candle: [(g) => {
    R(g, 4.5, 7, 7, 8, '#f4ead8'); R(g, 4.5, 7, 2, 3, '#fff8ee'); R(g, 3.5, 14, 9, 2, '#c8b8a0');
    P(g, [8, 0, 10.5, 4, 9.5, 6.5, 6.5, 6.5, 5.5, 4], '#f08a3c');
  }, (g) => { R(g, 7, 3, 2, 3, '#ffe36a'); R(g, 8, 6, 1, 1, '#5a4030'); eyes(g, 6, 9, 9); mouth(g, 7, 12); cheeks(g, 5, 10, 11); }],
  ghost: [(g) => {
    P(g, [2.5, 15, 2.5, 7, 4.5, 3, 8, 1.5, 11.5, 3, 13.5, 7, 13.5, 15, 11, 13, 9.5, 15, 8, 13, 6.5, 15, 5, 13], '#e8ecff');
  }, (g) => { eyes(g, 6, 9, 6); R(g, 7, 9, 2, 2, INK); cheeks(g, 4, 11, 8); }],
  wisp: [(g) => {
    P(g, [8, 0, 12.5, 5, 13.5, 10, 11.5, 14.5, 4.5, 14.5, 2.5, 10, 3.5, 5, 6, 6], '#f08a3c');
    P(g, [8, 5, 10.5, 9, 9.5, 13, 6.5, 13, 5.5, 9], '#ffcf5a');
  }, (g) => { eyes(g, 6, 9, 9, '#5a1c10'); mouth(g, 7, 12, 2, '#5a1c10'); }],
  jackbox: [(g) => {
    R(g, 2, 9, 12, 7, '#e05a8a'); R(g, 2, 9, 12, 2, '#ff8fb0'); R(g, 7, 9, 2, 7, '#ffd23a');
    P(g, [1, 9, 0, 4, 6, 8], '#c0406a'); R(g, 7.5, 6, 1, 3, '#a0a0b0');
    ell(g, 8, 4.5, 3.8, 3.6, '#ffe36a'); P(g, [4.5, 3, 8, -0.5, 11.5, 3], '#5ac0e0');
  }, (g) => { R(g, 6, 4, 1, 1, INK); R(g, 9, 4, 1, 1, INK); R(g, 7, 5, 2, 1, '#ff3a5a'); R(g, 7, 7, 2, 1, INK); }],
  drake: [(g) => {
    P(g, [3, 9, 0, 5, 2, 11], '#c04a2a'); P(g, [13, 9, 16, 5, 14, 11], '#c04a2a');
    ell(g, 8, 11, 5.2, 4.4, '#e05a3a'); ell(g, 8, 6, 4.4, 3.8, '#e05a3a');
    P(g, [4.5, 4, 4, 0.5, 6.5, 3], '#ffe8c0'); P(g, [11.5, 4, 12, 0.5, 9.5, 3], '#ffe8c0');
    ell(g, 8, 12, 2.8, 2.6, '#ffd8a0'); R(g, 4, 14, 2, 2, '#c04a2a'); R(g, 10, 14, 2, 2, '#c04a2a');
  }, (g) => { R(g, 6, 5, 1, 2, INK); R(g, 9, 5, 1, 2, INK); R(g, 6, 5, 1, 1, '#ffffff'); R(g, 9, 5, 1, 1, '#ffffff'); R(g, 7, 8, 2, 1, '#8a2a1a'); cheeks(g, 5, 10, 7); }],
  goo: [(g) => {
    ell(g, 8, 11.5, 7.4, 3.6, '#7ad07a'); ell(g, 3, 9, 1.6, 1.6, '#7ad07a'); ell(g, 13, 8.5, 1.3, 1.3, '#7ad07a');
  }, (g) => { R(g, 4, 10, 2, 1, '#d8ffd0'); eyes(g, 6, 9, 10); mouth(g, 7, 13); }],
  crow: [(g) => {
    ell(g, 7.5, 10, 5, 4.2, '#3a3a5a'); ell(g, 10, 6, 3.4, 3.2, '#3a3a5a'); P(g, [12.5, 5, 16, 6.5, 12.5, 8], '#f0a030');
    P(g, [3, 9, 0, 12, 5, 13], '#2a2a48'); R(g, 6, 14, 1, 2, '#f0a030'); R(g, 9, 14, 1, 2, '#f0a030');
  }, (g) => { R(g, 10, 5, 1, 2, '#ffffff'); R(g, 11, 5, 1, 1, INK); R(g, 7, 9, 4, 1, '#4a4a70'); }],
  bones: [(g) => {
    ell(g, 8, 6, 5, 4.6, '#ece4d4'); R(g, 5.5, 9, 5, 3, '#ece4d4');
    R(g, 7, 12, 2, 3, '#d8d0c0'); R(g, 4, 12, 8, 1, '#d8d0c0'); R(g, 5, 14, 6, 1, '#d8d0c0');
  }, (g) => { R(g, 5, 5, 2, 2, INK); R(g, 9, 5, 2, 2, INK); R(g, 7, 8, 1, 1, INK); R(g, 6, 10, 1, 1, '#a09890'); R(g, 8, 10, 1, 1, '#a09890'); cheeks(g, 4, 11, 8); }],
  frog: [(g) => {
    ell(g, 8, 11, 6.6, 4.4, '#4ab05a'); ell(g, 4.5, 6, 2.4, 2.4, '#4ab05a'); ell(g, 11.5, 6, 2.4, 2.4, '#4ab05a');
    ell(g, 8, 12.5, 3.6, 2.4, '#a8e0a0');
  }, (g) => { R(g, 4, 5, 2, 2, '#ffffff'); R(g, 11, 5, 2, 2, '#ffffff'); R(g, 5, 6, 1, 1, INK); R(g, 11, 6, 1, 1, INK); R(g, 5, 10, 6, 1, '#2a6a30'); cheeks(g, 3, 12, 9); }],
  icicle: [(g) => {
    P(g, [2, 15, 4, 6, 6, 15], '#9ad8f8'); P(g, [10, 15, 12.5, 7, 14.5, 15], '#9ad8f8');
    P(g, [4.5, 15, 8, 1, 11.5, 15], '#c8ecff'); R(g, 1, 15, 14, 1, '#7ab8e0');
  }, (g) => { R(g, 7, 6, 1, 3, '#ffffff'); eyes(g, 7, 9, 10); mouth(g, 7, 13); cheeks(g, 6, 10, 12); }],
  lamp: [(g) => {
    ell(g, 8, 12.5, 5.2, 2.6, '#e0b84a'); P(g, [12, 12, 16, 9.5, 13.5, 13.5], '#e0b84a'); R(g, 6, 14, 4, 2, '#c89a3a');
    ell(g, 2.5, 12, 1.8, 1.8, '#c89a3a'); ell(g, 8, 5.5, 4.6, 3.8, '#b88ae8'); P(g, [6, 8, 10, 8, 9, 11, 7, 11], '#b88ae8');
  }, (g) => { eyes(g, 6, 9, 5); mouth(g, 7, 7); R(g, 9, 3, 2, 1, '#e8d8ff'); R(g, 8, 11, 1, 1, '#fff2b0'); }],
  golem: [(g) => {
    R(g, 3, 4, 10, 9, '#8a8aa2'); R(g, 0.5, 6, 3, 6, '#7a7a92'); R(g, 12.5, 6, 3, 6, '#7a7a92');
    R(g, 4, 13, 3, 3, '#6a6a82'); R(g, 9, 13, 3, 3, '#6a6a82'); R(g, 4, 3, 8, 2, '#5fc26b'); R(g, 3, 4, 2, 1, '#5fc26b');
  }, (g) => { R(g, 5, 7, 2, 1, '#5afff0'); R(g, 9, 7, 2, 1, '#5afff0'); R(g, 7, 10, 2, 1, INK); R(g, 4, 11, 1, 1, '#6a6a82'); R(g, 11, 5, 1, 1, '#6a6a82'); }],
  vampire: [(g) => {
    P(g, [1, 15, 3, 7, 8, 9, 13, 7, 15, 15, 8, 13], '#a8203a'); P(g, [3, 7, 8, 9, 13, 7, 8, 16], '#2a1a3a');
    ell(g, 8, 5.5, 3.8, 3.8, '#f0e0f0'); P(g, [4, 4, 8, 0.5, 12, 4, 8, 3.5], '#2a1a3a');
  }, (g) => { R(g, 6, 5, 1, 1, '#ff3a5a'); R(g, 9, 5, 1, 1, '#ff3a5a'); R(g, 7, 8, 1, 1, '#ffffff'); R(g, 9, 8, 1, 1, '#ffffff'); R(g, 7, 7, 3, 1, '#8a2a4a'); }],
};

export const hasSprite = (k) => !!MON[k];

export function monSprite(k) {
  const d = MON[k];
  if (!d) return make('mon:?', 16, 16, (g) => { ell(g, 8, 9, 6, 6, '#4a3c66'); }, (g) => { R(g, 7, 5, 2, 1, '#c3b6dd'); R(g, 9, 6, 1, 2, '#c3b6dd'); R(g, 8, 8, 1, 2, '#c3b6dd'); R(g, 8, 11, 1, 1, '#c3b6dd'); });
  return make(`mon:${k}`, 16, 16, d[0], d[1]);
}

// 影（まだ会っていない魔物）
export function monShadow(k) {
  const key = `shadow:${k}`;
  if (cache.has(key)) return cache.get(key);
  const src = monSprite(k);
  const cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  const g = cv.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#2a2140';
  g.fillRect(0, 0, cv.width, cv.height);
  cache.set(key, cv);
  return cv;
}

// ---- 勇者（12×12、大物は 18×18） ----

const HERO_LOOK = {
  fighter: { body: '#d84848', hair: '#8a5a2a', item: 'sword' },
  thief:   { body: '#4a9a5a', hair: '#3a2a3a', item: 'hood' },
  mage:    { body: '#4a6ae0', hair: '#f0d060', item: 'hat' },
  priest:  { body: '#f0ead8', hair: '#c07a3a', item: 'cap' },
};

export function heroSprite(type, boss = false, frame = 0) {
  const L = HERO_LOOK[type] || HERO_LOOK.fighter;
  const S = boss ? 18 : 12;
  const k = boss ? 1.5 : 1;
  return make(`h:${type}:${boss}:${frame}`, S, S, (g) => {
    g.scale(k, k);
    const f = frame ? 1 : 0;
    R(g, 3, 9, 2, 3 - f, '#3a3040'); R(g, 7, 9, 2, 2 + f, '#3a3040');
    R(g, 2, 5, 8, 5, L.body);
    ell(g, 6, 4, 3.2, 3, '#ffd9b0');
    if (L.item === 'hood') { P(g, [2, 5, 3, 0.5, 9, 0.5, 10, 5, 8, 2.5, 4, 2.5], L.body); }
    else R(g, 3, 0.5, 6, 2, L.hair);
    if (L.item === 'hat') P(g, [1, 2, 6, -2.5, 11, 2], '#3a4ab0');
    if (L.item === 'cap') R(g, 3, 0, 6, 2, '#f0ead8');
    if (L.item === 'sword') { R(g, 10.5, 2, 1, 7, '#d0d8e8'); R(g, 9.5, 7, 3, 1, '#8a5a2a'); }
    if (type === 'priest') { R(g, 10.5, 3, 1, 7, '#ffd23a'); R(g, 9.5, 5, 3, 1, '#ffd23a'); }
    if (type === 'mage') { R(g, 10.5, 3, 1, 8, '#8a5a2a'); R(g, 10, 2, 2, 2, '#7ad0ff'); }
    if (boss) P(g, [2.5, 0.5, 3.5, -2.5, 5, -0.5, 6, -3, 7, -0.5, 8.5, -2.5, 9.5, 0.5], '#ffd23a');
  }, (g) => {
    g.scale(k, k);
    R(g, 4, 4, 1, 1, INK); R(g, 7, 4, 1, 1, INK);
  });
}

// ---- 魔王（24×24）。shout は口を開けた絵 ----

export function lordSprite(shout = false) {
  return make(`lord:${shout}`, 24, 24, (g) => {
    P(g, [2, 23, 4, 12, 12, 9, 20, 12, 22, 23], '#5a2a7a');
    P(g, [7, 23, 9, 13, 15, 13, 17, 23], '#3a1a52');
    ell(g, 12, 9, 7, 6.4, '#c0a8f0');
    P(g, [5, 6, 2, -0.5, 8.5, 3.5], '#fff0d0'); P(g, [19, 6, 22, -0.5, 15.5, 3.5], '#fff0d0');
    R(g, 5, 3, 14, 3, '#3a2050'); P(g, [9, 6, 12, 8, 15, 6], '#3a2050');
    R(g, 10, 15, 4, 2, '#ffd23a');
  }, (g) => {
    if (shout) {
      R(g, 7, 9, 3, 1, '#ff3a5a'); R(g, 14, 9, 3, 1, '#ff3a5a');
      R(g, 10, 11, 4, 3, INK); R(g, 11, 12, 2, 1, '#ff6a8a');
    } else {
      R(g, 8, 8, 2, 3, '#ff3a5a'); R(g, 14, 8, 2, 3, '#ff3a5a'); R(g, 8, 8, 1, 1, '#ffffff'); R(g, 14, 8, 1, 1, '#ffffff');
      R(g, 11, 13, 2, 1, '#3a2050');
    }
    R(g, 6, 11, 2, 1, '#ff8fb0'); R(g, 16, 11, 2, 1, '#ff8fb0');
  });
}

export function starSprite() {
  return make('star', 5, 5, (g) => { R(g, 2, 0, 1, 5, '#ffe36a'); R(g, 0, 2, 5, 1, '#ffe36a'); R(g, 1, 1, 3, 3, '#ffe36a'); });
}

// 落とし物：魔力の袋・召喚の札
export function dropSprite(kind) {
  if (kind === 'ticket') {
    return make('drop:ticket', 10, 8, (g) => { R(g, 0, 0, 10, 8, '#ffd23a'); R(g, 1, 1, 8, 6, '#ffe890'); }, (g) => { R(g, 4, 2, 2, 4, '#c8467a'); R(g, 3, 3, 4, 2, '#c8467a'); });
  }
  return make('drop:bag', 10, 10, (g) => { ell(g, 5, 6.5, 4.6, 3.6, '#8a5ad0'); P(g, [3, 3.5, 5, 0, 7, 3.5], '#8a5ad0'); R(g, 3, 3, 4, 1, '#ffd23a'); },
    (g) => { R(g, 4, 6, 2, 2, '#e8d8ff'); });
}

// 魔物の絵を大きくした画像（手持ち・召喚・図鑑で使う）
const urls = new Map();
export function spriteUrl(key, cv) {
  if (!urls.has(key)) urls.set(key, cv.toDataURL());
  return urls.get(key);
}
