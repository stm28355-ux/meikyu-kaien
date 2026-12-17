// 召喚の演出：魔法陣がたまり、出た中でいちばん良いめずらしさの色まで上がってから、札が1枚ずつめくれる。
// 押すと飛ばせる（最後の並びにすぐ行く）。絵はドットのまま（小さく描いて整数倍に広げる）
import { MONSTERS } from '../core/data.js';

const W = 96;
const COLORS = {
  0: ['#7a5ab0', '#b98aff', '#e8d8ff'],
  1: ['#a0603a', '#e8a070', '#ffd8b0'],
  2: ['#8a9ab8', '#dfe8f8', '#ffffff'],
  3: ['#c89a10', '#ffd23a', '#fff6c0'],
};
const GLOW = { 0: '#b98aff', 1: '#ff9a5a', 2: '#e8f0ff', 3: '#ffd23a' };

// 1ドットずつ打つ（ぼかさない）
function dot(g, x, y) { g.fillRect(Math.round(x), Math.round(y), 1, 1); }
function ring(g, cx, cy, r, step = 1) {
  const n = Math.ceil(2 * Math.PI * r / step);
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; dot(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
}
function line(g, x0, y0, x1, y1) {
  const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
  for (let i = 0; i <= n; i++) dot(g, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
}
function tri(g, cx, cy, r, a0) {
  const p = [0, 1, 2].map((i) => [cx + Math.cos(a0 + (i * 2 * Math.PI) / 3) * r, cy + Math.sin(a0 + (i * 2 * Math.PI) / 3) * r]);
  for (let i = 0; i < 3; i++) line(g, ...p[i], ...p[(i + 1) % 3]);
}
// 小さな文字（3×3）を輪の上に
const RUNES = [[1, 0, 1, 0, 1, 0, 1, 0, 1], [1, 1, 1, 0, 1, 0, 0, 1, 0], [1, 0, 0, 1, 1, 1, 0, 0, 1], [0, 1, 0, 1, 1, 1, 0, 1, 0], [1, 1, 0, 0, 1, 0, 0, 1, 1], [1, 0, 1, 1, 1, 1, 1, 0, 1]];

function drawCircle(g, t, lv, power, parts) {
  const [c0, c1, c2] = COLORS[lv];
  const cx = W / 2, cy = W / 2;
  g.clearRect(0, 0, W, W);
  // 外の輪と文字
  g.fillStyle = c0;
  ring(g, cx, cy, 45);
  g.fillStyle = c1;
  ring(g, cx, cy, 42);
  const rot = t * 0.0006;
  for (let i = 0; i < 12; i++) {
    const a = rot + (i / 12) * Math.PI * 2;
    const x = cx + Math.cos(a) * 38.5 - 1, y = cy + Math.sin(a) * 38.5 - 1;
    const r = RUNES[i % RUNES.length];
    g.fillStyle = i % 3 === 0 ? c2 : c1;
    for (let k = 0; k < 9; k++) if (r[k]) dot(g, x + (k % 3), y + Math.floor(k / 3));
  }
  g.fillStyle = c0;
  ring(g, cx, cy, 35);
  // 六芒星（逆に回る）
  g.fillStyle = c1;
  tri(g, cx, cy, 34, -rot * 1.6 - Math.PI / 2);
  tri(g, cx, cy, 34, -rot * 1.6 + Math.PI / 2);
  // 内の輪（脈うつ）
  const pr = 12 + Math.sin(t * 0.012) * 1.5 + power * 4;
  g.fillStyle = c2;
  ring(g, cx, cy, pr);
  if (power > 0.3) { g.fillStyle = c1; ring(g, cx, cy, pr * 0.55); }
  // 真ん中の光
  g.fillStyle = c2;
  const core = Math.floor(2 + power * 5);
  g.fillRect(cx - core, cy - 1, core * 2, 2);
  g.fillRect(cx - 1, cy - core, 2, core * 2);
  // 立ちのぼる粒
  for (const p of parts) { g.fillStyle = p.c; g.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); }
}

// host に舞台を作って演出を流す。cardHtml(r, i) で1枚の表を作る。終わると onDone
export function runSummon(host, results, { cardHtml, play, onDone }) {
  const best = Math.max(...results.map((r) => MONSTERS[r.k].rar));
  const ten = results.length > 1;
  host.innerHTML = `<div class="sm-stage ${ten ? 'ten' : 'one'}">
    <div class="sm-rays"></div>
    <canvas class="sm-circle" width="${W}" height="${W}"></canvas>
    <div class="sm-flash"></div>
    <div class="sm-cards">${results.map((r, i) => `<div class="g-card rar${MONSTERS[r.k].rar}" data-i="${i}">${MONSTERS[r.k].rar === 3 ? '<div class="g-burst"></div>' : ''}<div class="g-back"></div><div class="g-front">${cardHtml(r, i)}</div></div>`).join('')}</div>
    <p class="sm-skip">押すと飛ばす</p>
  </div>`;
  const stage = host.querySelector('.sm-stage');
  const cv = stage.querySelector('canvas');
  const g = cv.getContext('2d');
  const cards = [...stage.querySelectorAll('.g-card')];

  // 魔法陣の段：銅 → 銀 → 金（出た中でいちばん良い色まで上がる）
  const ups = [{ at: 0, lv: 1 }];
  if (best >= 2) ups.push({ at: 750, lv: 2 });
  if (best >= 3) ups.push({ at: 1350, lv: 3 });
  const chargeMs = best === 3 ? 2100 : best === 2 ? 1600 : 1200;
  let lv = 0, upIdx = 0;
  const parts = [];
  let raf = 0, t0 = performance.now(), phase = 'charge', last = t0;
  const timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));

  play('charge');
  const frame = (now) => {
    const t = now - t0;
    const dt = Math.min(50, now - last); last = now;
    if (phase === 'charge') {
      while (upIdx < ups.length && t >= ups[upIdx].at) {
        lv = ups[upIdx].lv;
        if (upIdx > 0) { play('up'); stage.classList.remove('up'); void stage.offsetWidth; stage.classList.add('up'); }
        stage.style.setProperty('--glow', GLOW[lv]);
        stage.dataset.lv = lv;
        upIdx++;
      }
      const power = Math.min(1, t / chargeMs);
      const spawn = 1 + Math.floor(power * 4);
      for (let i = 0; i < spawn; i++) {
        const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 34;
        parts.push({ x: W / 2 + Math.cos(a) * r, y: W / 2 + Math.sin(a) * r, vy: -(0.01 + Math.random() * 0.03), life: 600 + Math.random() * 500, c: COLORS[lv][1 + (Math.random() < 0.4 ? 1 : 0)], s: Math.random() < 0.2 ? 2 : 1 });
      }
      for (const p of parts) { p.y += p.vy * dt; p.life -= dt; }
      for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life <= 0 || parts[i].y < 0) parts.splice(i, 1);
      drawCircle(g, t, lv, power, parts);
      if (t >= chargeMs) { reveal(false); return; }
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  // 札をめくる。金の前は少し待つ
  let finished = false;
  function reveal(fast) {
    phase = 'cards';
    cancelAnimationFrame(raf);
    stage.classList.add('open');
    if (!fast) play('burst');
    let d = fast ? 0 : 380;
    const step = ten ? 170 : 0;
    cards.forEach((c, i) => {
      const rar = MONSTERS[results[i].k].rar;
      if (!fast && rar === 3) d += 420;
      c.style.setProperty('--d', `${d}ms`);
      c.classList.add('go');
      if (!fast) {
        later(d, () => {
          play(rar === 3 ? 'gold' : rar === 2 ? 'silver' : 'flip');
          if (rar === 3) { stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); }
        });
        if (results[i].isNew) later(d + 380, () => play('new'));
      }
      d += fast ? 25 : rar === 3 ? 520 : step;
    });
    later(d + 450, done);
  }
  function done() {
    if (finished) return;
    finished = true;
    stage.classList.add('done');
    onDone?.();
  }
  stage.addEventListener('click', () => {
    if (finished) return;
    timers.forEach(clearTimeout); timers.length = 0;
    if (phase === 'charge') { reveal(true); return; }
    for (const c of cards) c.style.setProperty('--d', '0ms');
    stage.classList.add('fast');
    done();
  });
  return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); };
}
