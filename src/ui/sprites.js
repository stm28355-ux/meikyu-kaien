// 絵（全部コード）。形を小さな画面に描き、ふちの半透明を切ってドット絵にする。
// 絵の見本（②で人が選ぶ）：A ふち取り（濃いふちと陰）／B やわらか（ふちなし・淡い色）。
// どの絵も、まわりに1ドットのすき間をつけた (w+2)×(h+2) で作る（ふち取りのため）。描く側は 1 ドット左上へずらす。

const cache = new Map();
let style = 'A';
export const ART_STYLES = { A: 'ふち取り', B: 'やわらか' };
export function setArtStyle(st) { if (ART_STYLES[st]) style = st; }
export function artStyle() { return style; }

const OUTLINE = [42, 26, 58];
function post(img, w, h) {
  const d = img.data;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * 4 + 3]);
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 110 ? 255 : 0;
  const src = new Uint8ClampedArray(d);
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3]) {
        // 上が空なら明るく、下が空なら暗く（光は左上から）
        const top = !A(x, y - 1), bottom = !A(x, y + 1), left = !A(x - 1, y);
        let k = 1;
        if (style === 'A') { if (top || left) k = 1.18; else if (bottom) k = 0.72; }
        else {
          if (top) k = 1.1; else if (bottom) k = 0.86;
          for (let c = 0; c < 3; c++) d[i + c] = d[i + c] * 0.8 + 255 * 0.2; // 淡く
        }
        for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, d[i + c] * k);
      } else if (style === 'A' && (A(x - 1, y) || A(x + 1, y) || A(x, y - 1) || A(x, y + 1))) {
        d[i] = OUTLINE[0]; d[i + 1] = OUTLINE[1]; d[i + 2] = OUTLINE[2]; d[i + 3] = 255;
      }
    }
  }
  void at;
}

function make(key, w, h, draw) {
  const full = `${style}:${key}`;
  if (cache.has(full)) return cache.get(full);
  const cv = document.createElement('canvas');
  cv.width = w + 2; cv.height = h + 2;
  const g = cv.getContext('2d');
  g.translate(1, 1);
  draw(g);
  const img = g.getImageData(0, 0, w + 2, h + 2);
  post(img, w + 2, h + 2);
  g.putImageData(img, 0, 0);
  cache.set(full, cv);
  return cv;
}

function ell(g, x, y, rx, ry, color) {
  g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}
function rect(g, x, y, w, h, color) { g.fillStyle = color; g.fillRect(x, y, w, h); }
function poly(g, pts, color) {
  g.fillStyle = color; g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath(); g.fill();
}
function eyes(g, x, y, gap, color = '#1c1430', hi = '#ffffff') {
  rect(g, x - gap - 1, y - 2, 3, 4, color); rect(g, x + gap - 1, y - 2, 3, 4, color);
  rect(g, x - gap, y - 2, 1, 1, hi); rect(g, x + gap, y - 2, 1, 1, hi);
}
function blush(g, x, y, gap) {
  rect(g, x - gap - 3, y + 2, 2, 1, '#ff8fb0'); rect(g, x + gap + 2, y + 2, 2, 1, '#ff8fb0');
}
function smile(g, x, y) { rect(g, x - 1, y, 3, 1, '#1c1430'); rect(g, x - 2, y - 1, 1, 1, '#1c1430'); rect(g, x + 2, y - 1, 1, 1, '#1c1430'); }

// 段の印：2段は小さな星、3段は冠
function rankMark(g, r) {
  if (r === 2) poly(g, [27, 2, 28.5, 5.5, 32, 6, 29.5, 8.5, 30, 12, 27, 10, 24, 12, 24.5, 8.5, 22, 6, 25.5, 5.5], '#ffe36a');
  if (r === 3) {
    poly(g, [20, 9, 21, 2, 24, 6, 26.5, 1, 29, 6, 32, 2, 32, 9], '#ffd23a');
    rect(g, 20, 8, 12, 2, '#e0a020');
    rect(g, 25, 4, 2, 2, '#ff5a8a');
  }
}

const PIECE_DRAW = {
  slime(g) {
    ell(g, 16, 26, 13, 4, 'rgba(0,0,0,0.35)');
    poly(g, [3, 26, 5, 17, 10, 10, 16, 8, 22, 10, 27, 17, 29, 26], '#5fc26b');
    ell(g, 16, 18, 12, 9, '#5fc26b');
    rect(g, 4, 24, 24, 3, '#3e9a4c');
    ell(g, 10, 13, 3, 2, '#b8f5b0');
    eyes(g, 16, 18, 4); blush(g, 16, 18, 4); smile(g, 16, 22);
  },
  wisp(g) {
    poly(g, [16, 1, 22, 9, 26, 17, 24, 25, 16, 29, 8, 25, 6, 17, 10, 9, 13, 12], '#f08a3c');
    poly(g, [16, 8, 20, 14, 22, 20, 19, 26, 13, 26, 10, 20, 12, 14], '#ffcf5a');
    eyes(g, 16, 19, 3, '#5a1c10'); smile(g, 16, 23);
  },
  bat(g) {
    poly(g, [16, 12, 4, 6, 1, 14, 4, 13, 6, 19, 9, 15, 12, 20, 16, 16], '#7a5ac0');
    poly(g, [16, 12, 28, 6, 31, 14, 28, 13, 26, 19, 23, 15, 20, 20, 16, 16], '#7a5ac0');
    ell(g, 16, 17, 7, 7, '#7a5ac0');
    poly(g, [10, 11, 11, 5, 14, 10], '#7a5ac0'); poly(g, [22, 11, 21, 5, 18, 10], '#7a5ac0');
    ell(g, 16, 19, 4, 3, '#a58ae6');
    eyes(g, 16, 16, 3, '#ffe36a', '#ffffff'); rect(g, 14, 21, 1, 2, '#ffffff'); rect(g, 18, 21, 1, 2, '#ffffff');
  },
  ghost(g) {
    poly(g, [6, 28, 6, 14, 10, 6, 16, 4, 22, 6, 26, 14, 26, 28, 23, 25, 20, 29, 16, 25, 12, 29, 9, 25], '#d8dcf0');
    ell(g, 16, 13, 10, 9, '#eef0ff');
    eyes(g, 16, 14, 4); blush(g, 16, 14, 4);
    ell(g, 16, 20, 2, 2.5, '#1c1430');
  },
  pit(g) {
    ell(g, 16, 18, 14, 10, '#6a5040');
    ell(g, 16, 18, 11, 7.5, '#1a1020');
    ell(g, 16, 16, 9, 4, '#2a1c30');
    for (const [x, y] of [[4, 12], [27, 13], [9, 26], [24, 26]]) rect(g, x, y, 2, 2, '#8a6a4a');
  },
  bucket(g) {
    poly(g, [8, 10, 24, 10, 26, 28, 6, 28], '#7a5a3a');
    rect(g, 7, 14, 18, 2, '#4a3420'); rect(g, 6, 23, 20, 2, '#4a3420');
    ell(g, 16, 10, 8, 3, '#4aa3e0'); ell(g, 14, 9, 3, 1, '#bfe6ff');
    poly(g, [22, 6, 25, 2, 27, 6, 25, 8], '#4aa3e0');
    eyes(g, 16, 19, 4, '#1c1430'); smile(g, 16, 22);
  },
  spin(g) {
    rect(g, 3, 3, 26, 26, '#c89a3a');
    rect(g, 5, 5, 22, 22, '#e0b84a');
    g.strokeStyle = '#8a5a1a'; g.lineWidth = 2.2; g.beginPath();
    for (let a = 0; a < Math.PI * 5; a += 0.2) {
      const r = 1 + a * 1.25;
      const x = 16 + Math.cos(a) * r, y = 16 + Math.sin(a) * r;
      if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  },
  box(g) {
    rect(g, 6, 14, 20, 15, '#e05a8a');
    rect(g, 6, 14, 20, 3, '#ff8fb0'); rect(g, 15, 14, 2, 15, '#ffd23a');
    poly(g, [5, 14, 3, 5, 15, 10], '#c0406a');
    ell(g, 21, 8, 5, 5, '#ffe36a');
    rect(g, 18, 12, 2, 3, '#a0a0a0');
    eyes(g, 21, 8, 2, '#1c1430');
  },
};

export function pieceSprite(k, r = 1) {
  return make(`p:${k}:${r}`, 32, 32, (g) => {
    PIECE_DRAW[k]?.(g);
    if (r > 1) rankMark(g, r);
  });
}

const HERO_LOOK = {
  fighter: { body: '#e04848', hair: '#8a5a2a', item: 'sword' },
  thief: { body: '#4a9a5a', hair: '#2a2a3a', item: 'dagger' },
  mage: { body: '#4a6ae0', hair: '#f0d060', item: 'staff' },
  priest: { body: '#f0ead0', hair: '#c07a3a', item: 'cross' },
};

export function heroSprite(type, boss = false, frame = 0) {
  const L = HERO_LOOK[type] || HERO_LOOK.fighter;
  const size = boss ? 24 : 16;
  return make(`h:${type}:${boss}:${frame}`, size, size, (g) => {
    if (boss) g.scale(1.5, 1.5);
    const leg = frame ? 1 : 0;
    rect(g, 5, 12, 2, 3 + leg, '#3a3040'); rect(g, 9, 12, 2, 4 - leg, '#3a3040');
    rect(g, 4, 7, 8, 6, L.body);
    if (type === 'mage') poly(g, [3, 4, 8, -1, 13, 4], '#3a4ab0');
    ell(g, 8, 5, 3.6, 3.4, '#ffd9b0');
    rect(g, 4, 1, 8, 2, L.hair); rect(g, 4, 2, 2, 3, L.hair);
    rect(g, 6, 5, 1, 1, '#1c1430'); rect(g, 9, 5, 1, 1, '#1c1430');
    if (L.item === 'sword') { rect(g, 13, 3, 1, 8, '#d0d8e8'); rect(g, 12, 9, 3, 1, '#8a5a2a'); }
    if (L.item === 'dagger') { rect(g, 13, 8, 1, 4, '#d0d8e8'); }
    if (L.item === 'staff') { rect(g, 13, 3, 1, 11, '#8a5a2a'); rect(g, 12, 2, 3, 2, '#7ad0ff'); }
    if (L.item === 'cross') { rect(g, 13, 4, 1, 7, '#ffd23a'); rect(g, 12, 6, 3, 1, '#ffd23a'); }
    if (boss) { poly(g, [4, 1, 5, -2, 7, 0, 8, -3, 9, 0, 11, -2, 12, 1], '#ffd23a'); }
  });
}

export function lordSprite() {
  return make('lord', 24, 24, (g) => {
    poly(g, [3, 23, 5, 12, 12, 9, 19, 12, 21, 23], '#5a2a7a');
    ell(g, 12, 9, 7, 6.5, '#b8a0e8');
    poly(g, [5, 6, 3, 0, 8, 4], '#ffe8c0'); poly(g, [19, 6, 21, 0, 16, 4], '#ffe8c0');
    rect(g, 5, 4, 14, 3, '#3a2050');
    eyes(g, 12, 10, 3, '#ff3a5a', '#ffffff'); blush(g, 12, 10, 3);
    rect(g, 11, 14, 3, 1, '#3a2050');
  });
}

export function starSprite() {
  return make('star', 5, 5, (g) => {
    rect(g, 2, 0, 1, 5, '#ffe36a'); rect(g, 0, 2, 5, 1, '#ffe36a'); rect(g, 1, 1, 3, 3, '#ffe36a');
  });
}
