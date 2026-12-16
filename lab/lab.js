// 迷宮開園 小窓（Document Picture-in-Picture）の調査ページ
// 28項目を人が試し、自動で測れる値はここで記録する。「結果をコピー」で全部を文字にする。
// 自動の確かめ（tools/pip-probe.mjs）は window.__lab を使う。

const LAB_VERSION = 'lab-2026-12-16';
const KEY = { log: 'mk-lab-log', ans: 'mk-lab-answers', store: 'mk-lab-store', geo: 'mk-lab-lastgeo', open: 'mk-lab-pipopen' };
const loadId = Math.random().toString(36).slice(2, 6);
const T0 = { date: Date.now(), perf: performance.now() };

const R = {};            // 自動で測った結果（項目の番号 → 文）
const OPENS = [];        // 開いた記録（頼んだ大きさと実際）
const RESIZES = [];      // 広げた記録
const HIDDEN = [];       // 裏にしていた間のまとめ
const SERIES = [];       // 10秒ごとの速さ
let LOG = readJSON(KEY.log, []);
let ANS = readJSON(KEY.ans, {});
let pip = null;          // 小窓
let pipOpts = null;
let pipUi = null;        // 小窓の中の部品
let actx = null;         // 音
let otherOpenAt = 0;     // ほかのタブが小窓を開いた時刻
let videoEnterAt = 0;    // 動画の小窓に入った時刻
let closingByUs = false;
let lastPipCloseAt = 0;  // 小窓が閉じた時刻（入れ替わりの判定）
const autoEls = {};        // 項目ごとの「自動」の欄
let logEl, clockBody, hiddenEl, outEl;

const addLine = (a, b) => (a && a.split('\n').includes(b) ? a : (a ? a + '\n' : '') + b);
function readJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 満杯など */ } }
const pad2 = (n) => String(n).padStart(2, '0');
const hhmmss = (t) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
const mdhm = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmtSec = (s) => (s < 60 ? `${s.toFixed(1)}秒` : `${Math.floor(s / 60)}分${pad2(Math.round(s % 60))}秒`);

function log(src, msg) {
  LOG.push({ t: Date.now(), id: loadId, src, msg });
  if (LOG.length > 600) LOG = LOG.slice(-600);
  writeJSON(KEY.log, LOG);
  renderLog();
}

function el(doc, tag, props = {}, ...kids) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : doc.createTextNode(String(c)));
  return e;
}
const h = (tag, props, ...kids) => el(document, tag, props, ...kids);

// ---------------- ブラウザ ----------------
function browserLabel() {
  const ua = navigator.userAgent;
  const brands = navigator.userAgentData?.brands?.map((b) => b.brand) || [];
  let m;
  if (brands.includes('Microsoft Edge') || /Edg\//.test(ua)) return `Edge ${(ua.match(/Edg\/(\d+)/) || [])[1] || ''}`;
  if ((m = ua.match(/Firefox\/(\d+)/))) return `Firefox ${m[1]}`;
  if (/Safari\//.test(ua) && !/Chrome|Chromium/.test(ua)) return `Safari ${(ua.match(/Version\/(\d+)/) || [])[1] || ''}`;
  if ((m = ua.match(/Chrome\/(\d+)/))) return `${brands.includes('Google Chrome') ? 'Chrome' : 'Chromium'} ${m[1]}`;
  return '不明';
}
const HAS_PIP = 'documentPictureInPicture' in window;
const STANDALONE = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches;

// ---------------- 時計（速さを測る） ----------------
class Clock {
  constructor(key, label, kind, period) { Object.assign(this, { key, label, kind, period }); this.reset(); }
  reset() { this.start = 0; this.ticks = 0; this.last = 0; this.recent = []; this.gaps = []; }
  tick(now = Date.now()) {
    if (!this.start) { this.start = now; this.last = now; }
    const gap = now - this.last;
    if (gap > 5000) this.gaps.push({ at: now, sec: gap / 1000 });
    this.last = now;
    this.ticks++;
    this.recent.push(now);
    if (this.recent.length > 4000) this.recent.splice(0, 2000);
    if (gap > 5000) onGap(this, gap);
  }
  rate(now = Date.now(), win = 10000) {
    let n = 0;
    for (let i = this.recent.length - 1; i >= 0 && this.recent[i] > now - win; i--) n++;
    return n / (win / 1000);
  }
  // 直近 win ミリ秒の、いちばん長い間と、25ミリ秒を超えた間の数
  jitter(now = Date.now(), win = 10000) {
    let max = 0, long = 0;
    for (let i = this.recent.length - 1; i > 0 && this.recent[i] > now - win; i--) {
      const g = this.recent[i] - this.recent[i - 1];
      if (g > max) max = g;
      if (g > 25) long++;
    }
    return { max, long };
  }
  expected() { return this.kind === 'timer' ? 1000 / this.period : null; }
}
const CLOCKS = [
  new Clock('tabTimer', 'タブの時計（setInterval 0.1秒）', 'timer', 100),
  new Clock('tabFrame', 'タブのアニメ（requestAnimationFrame）', 'frame'),
  new Clock('pipTimer', '小窓の時計（小窓の setInterval 0.1秒）', 'timer', 100),
  new Clock('pipFrame', '小窓のアニメ（小窓の requestAnimationFrame）', 'frame'),
  new Clock('worker', 'ワーカーの時計（Worker の setInterval 0.1秒）', 'timer', 100),
];
const C = Object.fromEntries(CLOCKS.map((c) => [c.key, c]));

setInterval(() => C.tabTimer.tick(), 100);
(function tabFrame() { C.tabFrame.tick(); requestAnimationFrame(tabFrame); })();

// ワーカー：裏でも間引かれにくい時計。10秒ごとの記録もここから取る
let lastSample = Date.now();
try {
  const src = 'setInterval(() => postMessage(Date.now()), 100);';
  const wk = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  wk.onmessage = () => {
    C.worker.tick();
    const now = Date.now();
    if (now - lastSample >= 10000) { lastSample = now; sample(now); }
  };
} catch (e) { log('ワーカー', `作れない ${e.message}`); }

function sample(now) {
  SERIES.push({
    t: now,
    tab: document.visibilityState,
    pip: pip && !pip.closed ? pip.document.visibilityState : '-',
    r: Object.fromEntries(CLOCKS.map((c) => [c.key, +c.rate(now).toFixed(1)])),
  });
  if (SERIES.length > 800) SERIES.splice(0, 100);
}

let lastGapLog = 0;
function onGap(clock, gap) {
  const now = Date.now();
  const drift = (now - T0.date) - (performance.now() - T0.perf);
  const tabHidden = document.visibilityState === 'hidden';
  // タブの時計は裏で1分に1回まで落ちることがあるので、止まった判定は小窓とワーカーで見る
  if (clock.key === 'worker' || clock.key === 'pipTimer') {
    if (now - lastGapLog > 3000) {
      lastGapLog = now;
      R[11] = `${hhmmss(now)} に ${fmtSec(gap / 1000)} 止まっていた（${clock.label.split('（')[0]}）。進みは Date.now の差で計算するので、その分も足される。Date.now と performance.now のずれ ${Math.round(drift)}ミリ秒`;
      log('止まり', `${fmtSec(gap / 1000)} 止まっていた（${clock.label.split('（')[0]}、タブ=${tabHidden ? '裏' : '前'}）`);
    }
  }
}

// 裏にしていた間のまとめ（項目9）
let hiddenSnap = null;
const snap = () => ({ t: Date.now(), c: Object.fromEntries(CLOCKS.map((c) => [c.key, c.ticks])) });
function summarize(a, b, why) {
  const sec = (b.t - a.t) / 1000;
  const parts = CLOCKS.map((c) => {
    const per = (b.c[c.key] - a.c[c.key]) / sec;
    const exp = c.expected();
    return `${c.label.split('（')[0]} ${per.toFixed(1)}/秒${exp ? `（${Math.round((per / exp) * 100)}%）` : ''}`;
  });
  return { sec, why, text: `${why} ${fmtSec(sec)}：${parts.join('、')}` };
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenSnap = snap();
    log('タブ', '裏になった（見えない）');
  } else {
    log('タブ', '前に出た（見える）');
    if (hiddenSnap) {
      const s = summarize(hiddenSnap, snap(), 'タブが裏');
      HIDDEN.push(s);
      if (HIDDEN.length > 20) HIDDEN.shift();
      R[9] = HIDDEN.slice(-3).map((x) => x.text).join('\n');
      log('裏の間', s.text);
      hiddenSnap = null;
    }
  }
  renderAll();
});
addEventListener('pagehide', () => log('タブ', `ページを離れる（再読み込み・閉じる）。小窓は${pip && !pip.closed ? '開いていた' : '閉じていた'}`));

// ---------------- 保存（項目21） ----------------
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('mk-lab', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const idbDo = (db, mode, fn) => new Promise((res, rej) => {
  const tx = db.transaction('kv', mode);
  const q = fn(tx.objectStore('kv'));
  tx.oncomplete = () => res(q?.result);
  tx.onerror = () => rej(tx.error);
});
async function storageCheck() {
  const prev = readJSON(KEY.store, null);
  writeJSON(KEY.store, { opens: (prev?.opens || 0) + 1, last: Date.now() });
  let idbPrev = null, idbErr = '';
  try {
    const db = await idb();
    idbPrev = await idbDo(db, 'readonly', (s) => s.get('store'));
    await idbDo(db, 'readwrite', (s) => s.put({ opens: (idbPrev?.opens || 0) + 1, last: Date.now() }, 'store'));
  } catch (e) { idbErr = e.message; }
  let persisted = '';
  try { persisted = (await navigator.storage?.persisted?.()) ? '・消されにくい保存' : ''; } catch { /* なし */ }
  R[21] = prev
    ? `前の保存が残っていた：localStorage ${prev.opens}回目（${mdhm(prev.last)}）、IndexedDB ${idbPrev ? `${idbPrev.opens}回目（${mdhm(idbPrev.last)}）` : `なし${idbErr ? ' ' + idbErr : ''}`}${persisted}`
    : `はじめて開いた（保存はまだない）${idbErr ? '。IndexedDB のエラー ' + idbErr : ''}`;
  renderAll();
}

// ---------------- 再読み込み・ほかのタブ（項目24・25） ----------------
if (sessionStorage.getItem(KEY.open) === '1') {
  R[24] = '再読み込みの前は小窓が開いていた → 読み込み直したこのページに小窓はない（開き直すにはボタンが要る）';
  log('読み込み', '再読み込みの前は小窓が開いていた');
}
sessionStorage.removeItem(KEY.open);
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('mk-lab') : null;
if (bc) {
  bc.onmessage = (e) => {
    if (e.data?.type === 'pip-open' && e.data.id !== loadId) {
      otherOpenAt = Date.now();
      if (otherOpenAt - lastPipCloseAt < 3000) { R[25] = addLine(R[25], '別のタブが小窓を開いたら、こちらの小窓は閉じた（同時に開ける小窓は1つ）'); renderAll(); }
      log('ほかのタブ', `別のタブ（${e.data.id}）が小窓を開いた`);
    }
    if (e.data?.type === 'hello' && e.data.id !== loadId) log('ほかのタブ', `同じページが別のタブでも開いている（${e.data.id}）`);
  };
  bc.postMessage({ type: 'hello', id: loadId });
}

// ---------------- 絵（コードで描くドット絵） ----------------
const PAL = {
  k: '#2b1d2f', s: '#f2c79b', h: '#8a4b2a', b: '#3b6fd4', B: '#2a4f9e', w: '#ffffff', g: '#5fcf6f', G: '#3a9a4f',
  l: '#b6f5a0', m: '#2b1d2f', r: '#ff8fb1', y: '#6b3e26', c: '#c0c8d8', o: '#ffb347', f: '#ff6a3d', t: '#7a5a3a',
};
const SPR = {
  hero: [
    '.....kkkkk......',
    '....khhhhhk.....',
    '...khhhhhhhk....',
    '...khsssssshk...',
    '...ksswsswsk....',
    '...ksskssksk....',
    '...kssssrssk....',
    '....kssssssk....',
    '...kkbbbbbbkk...',
    '..kcbbbBBbbbck..',
    '..kcbbbBBbbbk...',
    '...kbbbbbbbbk...',
    '...kBBBkkBBBk...',
    '....kbbk.kbbk...',
    '....kyyk.kyyk...',
    '....kkkk.kkkk...',
  ],
  slime: [
    '................',
    '................',
    '.......kk.......',
    '......kgGk......',
    '.....kggggk.....',
    '....kgllgggk....',
    '...kglgggggGk...',
    '...kggggggggk...',
    '..kggwkggwkggk..',
    '..kggkkggkkggk..',
    '..kgrggggggrgk..',
    '..kgggggmmgggk..',
    '..kGgggggggggk..',
    '..kGGggggggGGk..',
    '...kkkkkkkkkk...',
    '................',
  ],
  torch: [
    '.......o........',
    '......ofo.......',
    '.....offfo......',
    '.....ofwfo......',
    '......ofo.......',
    '......ttt.......',
    '.......t........',
    '.......t........',
  ],
};
function spriteCanvas(doc, rows) {
  const c = doc.createElement('canvas');
  c.width = 16; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((row, y) => [...row.padEnd(16, '.').slice(0, 16)].forEach((ch, i) => {
    if (ch !== '.' && PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(i, y, 1, 1); }
  }));
  return c;
}
function tileCanvas(doc) {
  const c = doc.createElement('canvas');
  c.width = 16; c.height = 16;
  const x = c.getContext('2d');
  x.fillStyle = '#3a3550'; x.fillRect(0, 0, 16, 16);
  x.fillStyle = '#2a2640'; x.fillRect(0, 7, 16, 1); x.fillRect(0, 15, 16, 1); x.fillRect(7, 0, 1, 7); x.fillRect(15, 8, 1, 7);
  x.fillStyle = '#4a4466'; x.fillRect(1, 1, 5, 1); x.fillRect(9, 9, 5, 1);
  x.fillStyle = '#332e48'; [[3, 4], [11, 2], [5, 12], [13, 13], [9, 5]].forEach(([a, b]) => x.fillRect(a, b, 1, 1));
  return c;
}

// 小窓の場面：キャラは真ん中に止め、背景が流れる（項目18）。描き方を3つ選べる（項目8）
const LW = 160, LH = 72;
function makeScene(win, canvas) {
  const doc = win.document;
  const off = doc.createElement('canvas');
  off.width = LW; off.height = LH;
  const ox = off.getContext('2d');
  const hero = spriteCanvas(doc, SPR.hero), slime = spriteCanvas(doc, SPR.slime), torch = spriteCanvas(doc, SPR.torch), tile = tileCanvas(doc);
  const S = { on: true, speed: 24, mode: 'dot', fps: 60, x: 0, lastT: 0, lastDraw: 0, drawn: 0, still: false, alive: true, scale: 1 };
  // 描く前に大きさを決める。「点に合わせる」は1ドットを整数の画面の点にし、横の幅（ドットの数）を窓に合わせて変える
  function layout() {
    const cssW = canvas.clientWidth || LW;
    const dpr = win.devicePixelRatio || 1;
    let lw = LW;
    if (S.mode === 'dot') {
      const cw = Math.round(cssW * dpr);
      S.scale = Math.max(1, Math.round(cw / LW));
      lw = Math.ceil(cw / S.scale);
      const ch = LH * S.scale;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      canvas.style.height = `${ch / dpr}px`;
      canvas.style.imageRendering = 'pixelated';
    } else {
      if (canvas.width !== LW || canvas.height !== LH) { canvas.width = LW; canvas.height = LH; }
      canvas.style.height = `${(cssW * LH) / LW}px`;
      canvas.style.imageRendering = S.mode === 'css' ? 'pixelated' : 'auto';
    }
    if (off.width !== lw) off.width = lw;
    return lw;
  }
  function draw(t) {
    if (!S.alive || win.closed) return;
    C.pipFrame.tick();
    win.requestAnimationFrame(draw);
    const dt = S.lastT ? Math.min(0.1, (t - S.lastT) / 1000) : 0;
    S.lastT = t;
    if (S.on) S.x += S.speed * dt;
    // 止めている間は描かない（CPU が減るかを測るため）。コマ数を減らすときは間を空けて描く
    if (!S.on && S.still) return;
    if (S.fps < 60 && t - S.lastDraw < 1000 / S.fps - 4) return;
    S.lastDraw = t;
    S.drawn++;
    S.still = !S.on;
    const sx = Math.floor(S.x);
    const lw = layout();
    ox.fillStyle = '#141020'; ox.fillRect(0, 0, lw, LH);
    for (let ty = 0; ty < 3; ty++) for (let tx = -1; tx < lw / 16 + 1; tx++) ox.drawImage(tile, tx * 16 - (sx % 16), ty * 16);
    ox.fillStyle = '#2a2640'; ox.fillRect(0, 48, lw, 24);
    ox.fillStyle = '#4a4466'; for (let tx = -1; tx < lw / 16 + 1; tx++) ox.fillRect(tx * 16 - (sx % 16), 48, 15, 1);
    for (let k = -1; k < lw / 64 + 2; k++) ox.drawImage(torch, k * 64 - (sx % 64) + 24, 14 + (Math.floor(t / 180) % 2));
    // 床に座っている魔物（背景と一緒に流れる）
    const loop = lw + 80;
    ox.drawImage(slime, lw + 40 - (sx % loop), 33 + (Math.floor(t / 400) % 2));
    // 勇者は真ん中に止めて歩く
    ox.drawImage(hero, Math.floor(lw / 2) - 8, 32 - (S.on && Math.floor(t / 150) % 2 ? 1 : 0));
    const x = canvas.getContext('2d');
    x.imageSmoothingEnabled = false;
    if (S.mode === 'dot') x.drawImage(off, 0, 0, lw * S.scale, LH * S.scale);
    else x.drawImage(off, 0, 0);
  }
  win.requestAnimationFrame(draw);
  return S;
}

// 項目8の見本：同じ魔物を3つの描き方で
function pixelSamples(win) {
  const doc = win.document;
  const dpr = win.devicePixelRatio || 1;
  const fig = (label, canvas) => el(doc, 'figure', {}, canvas, el(doc, 'figcaption', { text: label }));
  const a = doc.createElement('canvas');
  const scale = Math.max(1, Math.floor(32 * dpr / 16));
  a.width = 16 * scale; a.height = 16 * scale;
  a.style.width = `${a.width / dpr}px`; a.style.height = `${a.height / dpr}px`;
  const ax = a.getContext('2d'); ax.imageSmoothingEnabled = false; ax.drawImage(spriteCanvas(doc, SPR.slime), 0, 0, a.width, a.height);
  const b = spriteCanvas(doc, SPR.slime); b.style.cssText = 'width:32px;height:32px;image-rendering:pixelated';
  const c = spriteCanvas(doc, SPR.slime); c.style.cssText = 'width:32px;height:32px;image-rendering:auto';
  return el(doc, 'div', { class: 'samples' }, fig('①点に合わせる', a), fig('②くっきり', b), fig('③なめらか', c));
}

// ---------------- 小窓 ----------------
function geo(w) {
  return { iw: w.innerWidth, ih: w.innerHeight, ow: w.outerWidth, oh: w.outerHeight, x: w.screenX, y: w.screenY, sw: w.screen.availWidth, sh: w.screen.availHeight, sl: w.screen.availLeft ?? 0, st: w.screen.availTop ?? 0, dpr: w.devicePixelRatio };
}
const gtxt = (g) => `中身 ${g.iw}×${g.ih}・外 ${g.ow}×${g.oh}・位置 (${g.x}, ${g.y})`;

async function openPip(opts = {}) {
  const o = { width: 320, height: 320, preferInitialWindowPlacement: false, disallowReturnToOpener: false, ...opts };
  if (!HAS_PIP) {
    R[1] = `このブラウザ（${browserLabel()}）には小窓（Document Picture-in-Picture）がない。代わりは「動画の小窓」`;
    log('小窓', 'このブラウザでは開けない（API がない）');
    renderAll();
    return null;
  }
  const prev = readJSON(KEY.geo, null);
  let w;
  try {
    w = await documentPictureInPicture.requestWindow(o);
  } catch (e) {
    R[1] = `開けない：${e.name} ${e.message}`;
    log('小窓', `開けない ${e.name} ${e.message}`);
    renderAll();
    return null;
  }
  pip = w; pipOpts = o; closingByUs = false;
  sessionStorage.setItem(KEY.open, '1');
  bc?.postMessage({ type: 'pip-open', id: loadId });
  buildPip(w);
  const g0 = geo(w);
  OPENS.push({ req: o, g: g0, prev });
  R[1] = `開けた（${browserLabel()}）`;
  R[2] = OPENS.slice(-8).map((x) => `頼んだ ${x.req.width}×${x.req.height} → ${gtxt(x.g)}`).join('\n');
  if (prev) {
    const same = (a, b) => a.ow === b.ow && a.oh === b.oh;
    R[3] = `前に閉じた時：${gtxt(prev)}\n今回（頼んだ ${o.width}×${o.height}、毎回同じ大きさ=${o.preferInitialWindowPlacement ? 'はい' : 'いいえ'}）：${gtxt(g0)}\n→ 大きさ ${same(prev, g0) ? '前と同じ' : '前と違う'}・位置 ${prev.x === g0.x && prev.y === g0.y ? '前と同じ' : '前と違う'}`;
    R[6] = (R[6] ? R[6].split('\n').filter((l) => !l.startsWith('開いた位置')).join('\n') + '\n' : '') + `開いた位置：前に閉じた (${prev.x}, ${prev.y}) → 今回 (${g0.x}, ${g0.y})`;
  }
  R[7] = `中身 ${g0.iw}×${g0.ih}（外 ${g0.ow}×${g0.oh}、上の枠 約${g0.oh - g0.ih}px・横の枠 約${g0.ow - g0.iw}px）`;
  R[8] = `拡大率 ${g0.dpr}（devicePixelRatio）`;
  R[23] = `「タブに戻る」ボタンを${o.disallowReturnToOpener ? '消す' : '出す'}設定で開いた（ボタンの有無は人が見る）`;
  log('小窓', `開いた 頼んだ ${o.width}×${o.height}${o.preferInitialWindowPlacement ? '・毎回同じ大きさ' : ''}${o.disallowReturnToOpener ? '・戻るボタンなし' : ''} → ${gtxt(g0)}`);
  setTimeout(() => { if (!w.closed) { const g = geo(w); if (g.ow !== g0.ow || g.oh !== g0.oh || g.x !== g0.x || g.y !== g0.y) log('小窓', `少し後の大きさ ${gtxt(g)}`); } }, 400);
  renderAll();
  return w;
}

function copyStyles(w) {
  let rules = 0, links = 0;
  for (const ss of document.styleSheets) {
    try {
      const css = [...ss.cssRules].map((r) => r.cssText).join('\n');
      w.document.head.append(el(w.document, 'style', { text: css }));
      rules++;
    } catch {
      if (ss.href) { w.document.head.append(el(w.document, 'link', { rel: 'stylesheet', href: ss.href })); links++; }
    }
  }
  return { rules, links };
}

function buildPip(w) {
  const doc = w.document;
  doc.title = '迷宮開園';
  const copied = copyStyles(w);
  doc.body.className = 'pip';
  doc.body.dataset.theme = localStorage.getItem('mk-lab-theme') || '1';
  const U = (pipUi = { clicks: 0, drags: 0, maxDrag: 0, wheels: 0, keys: 0, lastKey: '', focusIn: 0, focusOut: 0, sel: 0 });

  const canvas = el(doc, 'canvas', { class: 'pip-scene' });
  const bar = el(doc, 'div', { class: 'pip-bar' }, el(doc, 'span', { id: 'sz' }), el(doc, 'span', { id: 'fps' }));
  const btn = (label, fn, cls) => el(doc, 'button', { onclick: fn, class: cls }, label);
  const row = (...kids) => el(doc, 'div', { class: 'row' }, ...kids);
  const lbl = (t) => el(doc, 'span', { class: 'lbl', text: t });

  const scene = makeScene(w, canvas);
  U.scene = scene;
  const modeBtns = {};
  const setMode = (m) => { scene.mode = m; scene.still = false; Object.entries(modeBtns).forEach(([k, b]) => b.classList.toggle('on', k === m)); };
  const fpsBtns = {};
  const setFps = (v) => { scene.fps = v; Object.entries(fpsBtns).forEach(([k, b]) => b.classList.toggle('on', +k === v)); };
  const speedBtns = {};
  const setSpeed = (v) => { scene.speed = v; Object.entries(speedBtns).forEach(([k, b]) => b.classList.toggle('on', +k === v)); };
  const runBtn = btn('背景を止める', () => { scene.on = !scene.on; runBtn.textContent = scene.on ? '背景を止める' : '背景を動かす'; log('小窓', scene.on ? '背景を動かした' : '背景を止めた'); });
  const themeBtns = ['1', '2', '3', '4'].map((t) => {
    const colors = { 1: '#1b1830', 2: '#2a1838', 3: '#2e2219', 4: '#d8d0bd' };
    const b = btn(t, () => {
      doc.body.dataset.theme = t; localStorage.setItem('mk-lab-theme', t);
      themeBtns.forEach((x) => x.classList.toggle('on', x === b));
      R[17] = `選んだ色の見本：${t}`; renderAll();
    }, 'swatch' + (doc.body.dataset.theme === t ? ' on' : ''));
    b.style.background = colors[t]; b.style.color = t === '4' ? '#2b2433' : '#fff';
    return b;
  });

  const pad = el(doc, 'div', { class: 'pad' },
    el(doc, 'div', { text: '試し場：押す・引く・ホイール・キー' }),
    el(doc, 'div', { class: 'font-dot', text: '迷宮開園 ドットの字 0123' }),
    el(doc, 'div', { text: '迷宮開園 ふつうの字 0123' }),
    el(doc, 'div', { class: 'cnt', id: 'cnt' }));
  let down = null;
  pad.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, d: 0 }; try { pad.setPointerCapture(e.pointerId); } catch { /* なし */ } });
  pad.addEventListener('pointermove', (e) => { if (down) down.d = Math.max(down.d, Math.hypot(e.clientX - down.x, e.clientY - down.y)); });
  pad.addEventListener('pointerup', () => {
    if (!down) return;
    if (down.d > 6) { U.drags++; U.maxDrag = Math.max(U.maxDrag, Math.round(down.d)); } else U.clicks++;
    down = null;
    U.sel = (w.getSelection()?.toString() || '').length;
    R[15] = `ドラッグのあと選ばれた文字 ${U.sel}字（0なら選ばれない）`;
    padText();
  });
  pad.addEventListener('wheel', (e) => { e.preventDefault(); U.wheels++; padText(); }, { passive: false });
  doc.addEventListener('keydown', (e) => { U.keys++; U.lastKey = e.key; padText(); });
  w.addEventListener('focus', () => { U.focusIn++; padText(); });
  w.addEventListener('blur', () => { U.focusOut++; padText(); });
  function padText() {
    doc.getElementById('cnt').textContent = `押す ${U.clicks}・引く ${U.drags}（最長 ${U.maxDrag}px）・ホイール ${U.wheels}・キー ${U.keys}${U.lastKey ? `（${U.lastKey}）` : ''}`;
    R[13] = `押す ${U.clicks}回・引く ${U.drags}回（最長 ${U.maxDrag}px）・ホイール ${U.wheels}回・キー ${U.keys}回${U.lastKey ? `（最後 ${U.lastKey}）` : ''}`;
    R[14] = `小窓が入力を持った ${U.focusIn}回・離した ${U.focusOut}回`;
    renderAll();
  }

  const panel = el(doc, 'div', { class: 'pip-panel' },
    row(lbl('大きさ'), btn('広げる', () => resizeNow('grow')), btn('縮める', () => resizeNow('shrink')), btn('横長', () => resizeNow('wide')), btn('縦長', () => resizeNow('tall'))),
    row(lbl('試し'), btn('3秒後に広げる', () => resizeLater()), btn('動かす', () => moveNow())),
    row(lbl('背景'), runBtn, ...[12, 24, 48].map((v) => (speedBtns[v] = btn(v === 12 ? '遅' : v === 24 ? '中' : '速', () => setSpeed(v), v === 24 ? 'on' : null)))),
    row(lbl('コマ'), ...[60, 30, 15].map((v) => (fpsBtns[v] = btn(`${v}`, () => setFps(v), v === 60 ? 'on' : null))), el(doc, 'span', { class: 'lbl', text: '（1秒に描く回数）' })),
    row(lbl('描き方'), (modeBtns.dot = btn('点に合わせる', () => setMode('dot'), 'on')), (modeBtns.css = btn('くっきり', () => setMode('css'))), (modeBtns.smooth = btn('なめらか', () => setMode('smooth')))),
    row(lbl('色'), ...themeBtns),
    row(lbl('音'), btn('鳴らす', () => soundNow('小窓')), btn('10秒後に鳴らす', () => soundLater())),
    pad,
    pixelSamples(w),
  );
  doc.body.append(el(doc, 'div', { class: 'pip-root' }, canvas, bar, panel));
  padText();

  // 小窓の時計（項目9）
  w.setInterval(() => C.pipTimer.tick(), 100);
  w.setInterval(() => {
    const g = geo(w);
    writeJSON(KEY.geo, { ...g, at: Date.now() });
    doc.getElementById('sz').textContent = `${g.iw}×${g.ih} ×${g.dpr}`;
    const j = C.pipFrame.jitter(Date.now(), 2000);
    doc.getElementById('fps').textContent = `${C.pipFrame.rate(Date.now(), 2000).toFixed(0)}コマ/秒 とび${j.long}`;
  }, 500);

  // 拡大率が変わったら記録（別のモニターへ移したとき）
  let lastDpr = w.devicePixelRatio;
  w.addEventListener('resize', () => {
    scene.still = false;
    const g = geo(w);
    if (g.dpr !== lastDpr) { log('小窓', `拡大率が変わった ${lastDpr} → ${g.dpr}`); lastDpr = g.dpr; R[8] = `拡大率 ${g.dpr}（変わった記録は下の記録に）`; doc.querySelector('.samples')?.replaceWith(pixelSamples(w)); }
    R[7] = `中身 ${g.iw}×${g.ih}（外 ${g.ow}×${g.oh}、上の枠 約${g.oh - g.ih}px・横の枠 約${g.ow - g.iw}px）`;
    renderAll();
  });
  w.addEventListener('pagehide', () => {
    sessionStorage.removeItem(KEY.open);
    const now = Date.now();
    let why = closingByUs ? 'このページから閉じた' : '×・入れ替わり・ほかの理由で閉じた';
    if (now - otherOpenAt < 3000) why = '別のタブが小窓を開いたので入れ替わった';
    if (now - videoEnterAt < 3000) why = '動画の小窓に入れ替わった';
    R[22] = `閉じたとき pagehide が届いた（${why}）。後片付けはここでできる`;
    if (/入れ替わった/.test(why)) R[25] = (R[25] ? R[25] + '\n' : '') + why;
    log('小窓', `閉じた（pagehide、${why}）`);
    pip = null; pipUi = null;
    lastPipCloseAt = Date.now();
    C.pipTimer.reset(); C.pipFrame.reset();
    renderAll();
  });
  R[16] = `写した CSS：中身を写した ${copied.rules}・リンクで写した ${copied.links}`;
  checkFont(w);
}

async function checkFont(w) {
  // fonts.check() は「その字の形が登録されていない」ときも true を返すので、登録された形が読み込まれたかを数える
  const faces = (d) => [...d.fonts].filter((f) => /DotGothic16/.test(f.family));
  const stat = (d) => { const fs = faces(d); return fs.length ? `${fs.filter((f) => f.status === 'loaded').length}/${fs.length} 読み込み済み` : '登録なし'; };
  try {
    await w.document.fonts.load('16px "DotGothic16"', '迷宮開園ドットの字');
    await new Promise((r) => w.setTimeout(r, 1500));
    const ok = faces(w.document).some((f) => f.status === 'loaded');
    R[16] = R[16].split('。')[0] + `。Webフォント（DotGothic16）：小窓 ${ok ? '効いた' : '効かない'}（${stat(w.document)}）・タブ（${stat(document)}）`;
  } catch (e) { R[16] += `。Webフォントの確かめでエラー ${e.message}`; }
  renderAll();
}

function resizeNow(kind) {
  if (!pip) return;
  const w = pip, before = geo(w);
  let err = '';
  try {
    if (kind === 'grow') w.resizeBy(40, 40);
    else if (kind === 'shrink') w.resizeBy(-40, -40);
    else if (kind === 'wide') w.resizeTo(480, 280);
    else if (kind === 'tall') w.resizeTo(280, 480);
  } catch (e) { err = `${e.name} ${e.message}`; }
  setTimeout(() => {
    const after = geo(w);
    const dir = [];
    if (after.x < before.x) dir.push('左へ');
    if (after.x + after.ow > before.x + before.ow) dir.push('右へ');
    if (after.y < before.y) dir.push('上へ');
    if (after.y + after.oh > before.y + before.oh) dir.push('下へ');
    const changed = after.ow !== before.ow || after.oh !== before.oh;
    const text = `${kind}：${err ? `エラー ${err}` : changed ? `外 ${before.ow}×${before.oh} → ${after.ow}×${after.oh}、位置 (${before.x}, ${before.y}) → (${after.x}, ${after.y})、伸びた向き ${dir.join('・') || 'なし'}` : '大きさは変わらない'}`;
    RESIZES.push(text);
    R[4] = RESIZES.slice(-5).join('\n');
    log('小窓', `広げる試し ${text}`);
    renderAll();
  }, 400);
}
function resizeLater() {
  if (!pip) return;
  const w = pip;
  log('小窓', '3秒後に、クリックなしで広げる');
  w.setTimeout(() => {
    const before = geo(w);
    let err = '';
    try { w.resizeBy(60, 60); } catch (e) { err = `${e.name}: ${e.message}`; }
    setTimeout(() => {
      const after = geo(w);
      const overflow = w.document.documentElement.scrollWidth > w.innerWidth + 1 ? '・横にはみ出した' : '・はみ出しなし';
      R[5] = err ? `クリックなしは失敗した（${err}）${overflow}` : (after.ow !== before.ow ? `クリックなしでも広がった（${before.ow}×${before.oh} → ${after.ow}×${after.oh}）${overflow}` : `エラーは出ないが大きさは変わらない${overflow}`);
      log('小窓', R[5]);
      renderAll();
    }, 400);
  }, 3000);
}
function moveNow() {
  if (!pip) return;
  const w = pip, before = geo(w);
  let err1 = '', err2 = '';
  try { w.moveBy(-60, -60); } catch (e) { err1 = `${e.name}`; }
  try { w.moveTo(0, 0); } catch (e) { err2 = `${e.name}`; }
  setTimeout(() => {
    const after = geo(w);
    const moved = after.x !== before.x || after.y !== before.y;
    const line = `moveBy・moveTo：${moved ? `動いた (${before.x}, ${before.y}) → (${after.x}, ${after.y})` : '動かない'}${err1 || err2 ? `（エラー ${err1 || '-'}・${err2 || '-'}）` : '（エラーは出ない）'}`;
    R[6] = [line, ...(R[6] || '').split('\n').filter((l) => l.startsWith('開いた位置'))].join('\n');
    log('小窓', line);
    renderAll();
  }, 400);
}

// ---------------- 音（項目19） ----------------
function beep(freq = 660, dur = 0.15) {
  if (!actx) return;
  const t = actx.currentTime;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(actx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
async function soundNow(where) {
  if (!actx) actx = new AudioContext();
  const before = actx.state;
  try { await actx.resume(); } catch { /* なし */ }
  beep();
  R[19] = `${where}で押した：音の状態 ${before} → ${actx.state}`;
  log('音', R[19]);
  renderAll();
}
function soundLater() {
  const w = pip || window;
  log('音', '10秒後に鳴らす（その間にタブを裏に回す）');
  w.setTimeout(async () => {
    const st = actx ? actx.state : 'まだない';
    const t1 = actx ? actx.currentTime : 0;
    beep(880, 0.25);
    await new Promise((r) => w.setTimeout(r, 400));
    const adv = actx ? actx.currentTime - t1 : 0;
    const line = `10秒後：タブ=${document.visibilityState === 'hidden' ? '裏' : '前'}・音の状態=${st}・音の時間が進んだ=${adv > 0.2 ? 'はい' : 'いいえ'}`;
    R[19] = (R[19] || '').split('\n')[0] + '\n' + line;
    log('音', line);
    renderAll();
  }, 10000);
}

// ---------------- 知らせ（項目20） ----------------
async function notifyTest() {
  if (!('Notification' in window)) { R[20] = 'Notification がない'; renderAll(); return; }
  let p;
  try { p = await Notification.requestPermission(); } catch (e) { p = `エラー ${e.message}`; }
  R[20] = `許可：${p}`;
  if (p === 'granted') {
    setTimeout(() => {
      try { new Notification('迷宮開園（試し）', { body: '宣伝の区切りが終わりました', silent: true }); R[20] += '・5秒後に出した（出たかは人が見る）'; } catch (e) { R[20] += `・出せない ${e.message}`; }
      renderAll();
    }, 5000);
  }
  log('知らせ', R[20]);
  renderAll();
}

// ---------------- 動画の小窓（Safari の代わり、項目1・25） ----------------
let vid = null;
async function videoPip() {
  try {
    const cv = h('canvas', { width: 160, height: 72 });
    const x = cv.getContext('2d');
    const hero = spriteCanvas(document, SPR.hero), tile = tileCanvas(document);
    let pos = 0, frames = 0;
    const t0 = Date.now();
    setInterval(() => {
      pos += 1; frames++;
      for (let ty = 0; ty < 5; ty++) for (let tx = -1; tx < 11; tx++) x.drawImage(tile, tx * 16 - (pos % 16), ty * 16);
      x.drawImage(hero, 72, 40);
    }, 33);
    vid = h('video', { muted: '', playsinline: '', style: 'width:160px;image-rendering:pixelated' });
    vid.muted = true;
    vid.srcObject = cv.captureStream(30);
    document.getElementById('vidbox').replaceChildren(vid);
    await vid.play();
    vid.addEventListener('enterpictureinpicture', () => {
      videoEnterAt = Date.now();
      log('動画の小窓', '入った');
      if (videoEnterAt - lastPipCloseAt < 3000) { R[25] = addLine(R[25], '動画の小窓を開いたら、小窓は閉じた（動画の小窓と入れ替わる）'); renderAll(); }
    });
    vid.addEventListener('leavepictureinpicture', () => {
      const sec = (Date.now() - t0) / 1000;
      log('動画の小窓', `出た（絵を描いた回数 ${frames}・${(frames / sec).toFixed(1)}回/秒）`);
    });
    await vid.requestPictureInPicture();
    R[1] = (R[1] ? R[1] + '\n' : '') + '動画の小窓：開けた（見るだけ。ボタンは押せない）';
  } catch (e) {
    R[1] = (R[1] ? R[1] + '\n' : '') + `動画の小窓：開けない ${e.name} ${e.message}`;
  }
  log('動画の小窓', R[1].split('\n').pop());
  renderAll();
}

// ---------------- インストール（項目26） ----------------
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); installEvt = e;
  R[26] = 'インストールできる（このページのボタン、またはアドレス欄のしるし）';
  log('インストール', 'インストールできる知らせが来た');
  renderAll();
});
addEventListener('appinstalled', () => { log('インストール', 'インストールされた'); R[26] = 'インストールされた'; renderAll(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => log('インストール', 'サービスワーカーを入れた')).catch((e) => log('インストール', `サービスワーカーが入らない ${e.message}`));
}
if (STANDALONE) R[26] = '今はアプリとして開いている（インストール済みから起動）';

// ---------------- 項目 ----------------
// Chrome・Edge 159（Windows、拡大率 1）で、tools/pip-probe.mjs が自動で確かめた項目。ほかは人の目・耳・手が要る
const AUTO_DONE = new Set([2, 5, 7, 13, 15, 16, 21, 22, 24]);
const ITEMS = [
  ['開く・大きさ・位置', [
    [1, 'ボタンで小窓が開くか（Safari では何を出すか）', '「小窓を開く」を押す。Safari などで開けないときは「動画の小窓」を押す'],
    [2, '頼んだ幅・高さがそのまま効くか。下限と上限', '幅・高さを変えて開く（例 100・240・320・600・2000）'],
    [3, '閉じて開き直すと、前の大きさ・位置になるか', '小窓の端を引いて大きさと場所を変えて閉じ、また開く。次に「毎回同じ大きさ」に印をつけて同じことをする'],
    [4, '小窓のボタンで広げられるか。どの向きに伸びるか', '小窓の「広げる」を押す。小窓を画面の下の端・右の端に置いてからも押す'],
    [5, 'クリックなしで広げると失敗するか。崩れないか', '小窓の「3秒後に広げる」を押して待つ'],
    [6, '動かせないこと。人が置いた場所に次も出るか', '小窓の「動かす」を押す。手で場所を変えて閉じ、また開く'],
    [7, '中身に使える本当の大きさ', '見るだけ（開くと自動で記録）'],
    [8, '画面の端・別のモニター・拡大率125%・150%でドット絵がにじまないか', '小窓を別のモニターへ移す。Windows の拡大率を変えて、小窓の下の①②③と、描き方の3つを見比べる'],
  ]],
  ['裏で動き続けるか（いちばん大事）', [
    [9, '裏・隠す・最小化で、アニメとタイマーが遅くならないか', 'タブを裏に回す／別の窓で隠す／ブラウザを最小化して、1分ほど待って戻る（戻ると自動でまとめる）'],
    [10, '10分〜1時間置いて、時計とずれないか', '小窓を開いたまま10分〜1時間置く'],
    [11, 'スリープ・画面ロックから戻ったとき、置いた分が進むか', '小窓を開いたまま画面をロック（Win+L）かスリープして、数分後に戻る'],
    [12, 'CPU とメモリ（背景を止めると軽くなるか）', 'タスクマネージャー（Ctrl+Shift+Esc）でブラウザの行を見る。小窓の「背景を止める」の前後で比べる（メモに数字）'],
  ]],
  ['操作', [
    [13, '小窓の中でクリック・ドラッグ・ホイール・キーが効くか', '小窓の「試し場」で押す・引く・ホイール。小窓を選んだ状態でキーを打つ'],
    [14, '小窓を触ったあと、作業中のアプリにすぐ戻れるか', 'メモ帳などで文字を打ちながら、小窓を押して、またメモ帳で打つ'],
    [15, 'ドラッグで文字が選ばれないか', '小窓の試し場の文字の上をドラッグする'],
  ]],
  ['見た目', [
    [16, 'CSS を小窓へ写せるか。フォントが効くか', '小窓の試し場の「ドットの字」が、ドットの形になっているか見る'],
    [17, '背景の色と枠（透明にはできない）', '小窓の「色」の1〜4を切り替えて、合う物を選ぶ'],
    [18, 'キャラを止めて背景を流す動きが滑らかか', '小窓の絵を見る。速さ（遅・中・速）と描き方を変える'],
  ]],
  ['音・知らせ・保存', [
    [19, '小窓から音が鳴るか。タブが裏でも鳴るか', '小窓の「鳴らす」を押す。「10秒後に鳴らす」を押してから、タブを裏に回す'],
    [20, 'OS の知らせ（Notification）を出せるか', '下の「知らせを試す」を押して許可する（企画では使わない予定）'],
    [21, '保存して、ブラウザを開き直したら戻るか', 'ブラウザを全部閉じて開き直し、このページを開く（自動で前の保存を読む）'],
  ]],
  ['閉じる・入れ替わり', [
    [22, '小窓の×で閉じたとき、元のページで後片付けできるか', '小窓の×で閉じる'],
    [23, '小窓の「タブに戻る」ボタン（消せるか・消すべきか）', '「戻るボタンを消す」に印をつけて開き、ボタンが消えるか見る'],
    [24, '元のページを再読み込みすると小窓が閉じるか', '小窓を開いたまま、このタブを再読み込みする（F5）'],
    [25, 'ほかの小窓を開いたら入れ替わるか。2つのタブで開いたら', 'YouTube の動画をピクチャーインピクチャーにする。このページを2つのタブで開いて、両方で小窓を開く'],
  ]],
  ['アプリっぽくする', [
    [26, 'インストール（PWA）して、起動 → ボタンで小窓、の流れになるか', '下の「インストール」かアドレス欄のしるしで入れる。入れたアプリを起動して小窓を開く'],
    [27, 'ゲームや動画を全画面にしているとき、小窓が上に出るか', '動画やゲームを全画面にして、小窓が見えるか'],
    [28, 'Firefox で Chrome と違うところ', 'Firefox 151 以降でこのページを開き、同じことをする'],
  ]],
];

// ---------------- 画面 ----------------
function buildPage() {
  document.getElementById('env').textContent =
    `${browserLabel()}・画面 ${screen.width}×${screen.height}・拡大率 ${devicePixelRatio}・小窓 ${HAS_PIP ? 'あり' : 'なし'}${STANDALONE ? '・アプリとして起動中' : ''}・${LAB_VERSION}`;
  const app = document.getElementById('app');
  const wIn = h('input', { type: 'number', value: '320', min: '1', id: 'w' });
  const hIn = h('input', { type: 'number', value: '320', min: '1', id: 'h' });
  const place = h('input', { type: 'checkbox', id: 'place' });
  const noRet = h('input', { type: 'checkbox', id: 'noret' });
  const openBtn = h('button', { class: 'big', onclick: () => openPip({ width: +wIn.value, height: +hIn.value, preferInitialWindowPlacement: place.checked, disallowReturnToOpener: noRet.checked }) }, '小窓を開く');
  const closeBtn = h('button', { onclick: () => { if (pip) { closingByUs = true; pip.close(); } } }, '小窓を閉じる');
  app.append(h('section', { class: 'card' },
    h('h2', {}, '小窓を開く'),
    h('div', { class: 'row' }, openBtn, closeBtn, '幅', wIn, '高さ', hIn,
      h('label', {}, place, '毎回同じ大きさ（preferInitialWindowPlacement）'),
      h('label', {}, noRet, '戻るボタンを消す（disallowReturnToOpener）')),
    h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: videoPip }, '動画の小窓（Safari の代わり・見るだけ）'), h('span', { id: 'vidbox' })),
    h('p', { class: 'note' }, 'このタブは閉じずに裏に置いてください（タブを閉じると小窓も消えます）。試した結果は、いちばん下の「結果をコピー」でまとめて取れます。'),
    HAS_PIP ? null : h('p', { class: 'note warn' }, 'このブラウザには小窓（Document Picture-in-Picture）がありません。「動画の小窓」だけ試せます。')));

  clockBody = h('tbody');
  hiddenEl = h('div', { class: 'note', style: 'white-space:pre-wrap' });
  app.append(h('section', { class: 'card' },
    h('h2', {}, '時計の速さ（直近10秒）'),
    h('table', { class: 'clocks' }, h('thead', {}, h('tr', {}, h('th', {}, '時計'), h('th', {}, '回/秒'), h('th', {}, 'ねらいとの割合'), h('th', {}, 'いちばん長い間'), h('th', {}, '5秒以上止まった回数'))), clockBody),
    hiddenEl));

  for (const [gname, items] of ITEMS) {
    const sec = h('section', { class: 'card group' }, h('h3', {}, gname));
    for (const [n, title, how] of items) {
      const a = ANS[n] || {};
      const marks = h('div', { class: 'marks' }, ...[['ok', '○'], ['ng', '×'], ['na', '－']].map(([m, t]) => {
        const b = h('button', { 'data-m': m, class: a.mark === m ? 'on' : null, title: m === 'ok' ? 'できた' : m === 'ng' ? 'できない・困る' : '試していない', onclick: () => {
          ANS[n] = { ...(ANS[n] || {}), mark: ANS[n]?.mark === m ? '' : m };
          writeJSON(KEY.ans, ANS);
          marks.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.m === ANS[n].mark));
        } }, t);
        return b;
      }));
      const memo = h('input', { type: 'text', class: 'memo', placeholder: 'メモ（気づいたこと・数字）', value: a.memo || '' });
      memo.addEventListener('input', () => { ANS[n] = { ...(ANS[n] || {}), memo: memo.value }; writeJSON(KEY.ans, ANS); });
      autoEls[n] = h('div', { class: 'auto' });
      let extra = null;
      if (n === 20) extra = h('div', { class: 'extra' }, h('button', { onclick: notifyTest }, '知らせを試す'));
      if (n === 26) extra = h('div', { class: 'extra' }, h('button', { onclick: async () => { if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; log('インストール', `選んだ：${r.outcome}`); } else log('インストール', 'まだインストールの知らせが来ていない（アドレス欄のしるしかメニューから）'); } }, 'インストール'));
      sec.append(h('div', { class: 'item' },
        h('div', { class: 'num' }, n),
        h('div', {}, h('div', { class: 'title' }, title, h('span', { class: AUTO_DONE.has(n) ? 'tag done' : 'tag human' }, AUTO_DONE.has(n) ? 'Chrome・Edge は自動で確かめ済み' : '人に見てほしい')), h('div', { class: 'how' }, how), autoEls[n]),
        marks, memo, extra));
    }
    app.append(sec);
  }

  outEl = h('textarea', { class: 'out', readonly: '' });
  app.append(h('section', { class: 'card' },
    h('h2', {}, '結果をまとめる'),
    h('div', { class: 'row' },
      h('button', { class: 'big', onclick: copyResults }, '結果をコピー'),
      h('button', { onclick: () => { if (confirm('記録・○×・メモを全部消します。よいですか？')) { LOG = []; ANS = {}; writeJSON(KEY.log, LOG); writeJSON(KEY.ans, ANS); location.reload(); } } }, '記録を消す')),
    h('p', { class: 'note' }, 'コピーした文を、そのままチャットに貼ってください（ブラウザごとに1回ずつ）。'),
    outEl));
  logEl = h('div', { class: 'logbox' });
  app.append(h('section', { class: 'card' }, h('h2', {}, '記録（新しい順）'), logEl));
}

function renderClocks() {
  if (!clockBody) return;
  const now = Date.now();
  clockBody.replaceChildren(...CLOCKS.map((c) => {
    const r = c.rate(now);
    const exp = c.expected();
    const j = c.jitter(now);
    return h('tr', {}, h('td', {}, c.label), h('td', {}, r.toFixed(1)), h('td', {}, exp ? `${Math.round((r / exp) * 100)}%` : '－'), h('td', {}, `${j.max}ミリ秒`), h('td', {}, c.gaps.length));
  }));
  hiddenEl.textContent = HIDDEN.length ? '裏にしていた間：\n' + HIDDEN.slice(-5).map((x) => x.text).join('\n') : '裏にしていた間のまとめは、タブを裏に回して戻すと出ます。';
  const el10 = (now - T0.date) / 1000;
  const drift = Math.round((now - T0.date) - (performance.now() - T0.perf));
  R[10] = `開いてから ${fmtSec(el10)}：Date.now の差 ${el10.toFixed(1)}秒 ／ 小窓の時計で数えると ${(C.pipTimer.ticks / 10).toFixed(1)}秒（小窓を開いてから） ／ タブの時計で数えると ${(C.tabTimer.ticks / 10).toFixed(1)}秒 ／ ワーカーで数えると ${(C.worker.ticks / 10).toFixed(1)}秒 ／ performance.now とのずれ ${drift}ミリ秒`;
  if (pip && !pip.closed) {
    const j = C.pipFrame.jitter(now);
    const sc = pipUi?.scene;
    if (sc) { const d = sc.drawn - (sc._d0 ?? sc.drawn); sc._d0 = sc.drawn; sc._drawRate = d; }
    R[18] = `描いた ${sc?._drawRate ?? '-'}回/秒（ねらい ${sc?.fps}）・小窓のアニメ ${C.pipFrame.rate(now).toFixed(1)}回/秒・いちばん長い間 ${j.max}ミリ秒・25ミリ秒を超えた間 ${j.long}回（直近10秒、背景 ${pipUi?.scene?.on ? '動く' : '止める'}・速さ ${pipUi?.scene?.speed}・描き方 ${pipUi?.scene?.mode}）`;
  }
}
function renderAll() {
  for (const [n, e] of Object.entries(autoEls)) { const v = R[n] || ''; if (e.textContent !== v) e.textContent = v; }
}
function renderLog() {
  if (!logEl) return;
  logEl.textContent = LOG.slice(-120).reverse().map((e) => `${mdhm(e.t)}:${pad2(new Date(e.t).getSeconds())} [${e.src}] ${e.msg}${e.id !== loadId ? `（前の読み込み ${e.id}）` : ''}`).join('\n');
}

function resultText() {
  const L = [];
  L.push(`迷宮開園 小窓の調査（${LAB_VERSION}）`);
  L.push(`日時 ${mdhm(Date.now())}`);
  L.push(`ブラウザ ${browserLabel()}／${navigator.userAgent}`);
  L.push(`画面 ${screen.width}×${screen.height}（使える所 ${screen.availWidth}×${screen.availHeight}）・拡大率 ${devicePixelRatio}・小窓 ${HAS_PIP ? 'あり' : 'なし'}${STANDALONE ? '・アプリとして起動' : ''}`);
  for (const [gname, items] of ITEMS) {
    L.push(`\n■ ${gname}`);
    for (const [n, title] of items) {
      const a = ANS[n] || {};
      const mark = { ok: '○', ng: '×', na: '－' }[a.mark] || '（未）';
      L.push(`[${n}] ${title}：人 ${mark}${a.memo ? `（${a.memo}）` : ''}`);
      if (R[n]) L.push('    自動 ' + R[n].replace(/\n/g, '\n    '));
    }
  }
  L.push('\n■ 10秒ごとの速さ（最新40、回/秒：タブの時計・タブのアニメ・小窓の時計・小窓のアニメ・ワーカー）');
  for (const s of SERIES.slice(-40)) L.push(`${hhmmss(s.t)} タブ=${s.tab} 小窓=${s.pip} ${['tabTimer', 'tabFrame', 'pipTimer', 'pipFrame', 'worker'].map((k) => s.r[k]).join(' / ')}`);
  L.push('\n■ 記録（新しい順、最新150）');
  for (const e of LOG.slice(-150).reverse()) L.push(`${mdhm(e.t)}:${pad2(new Date(e.t).getSeconds())} [${e.src}] ${e.msg}`);
  return L.join('\n');
}
async function copyResults() {
  const text = resultText();
  outEl.value = text;
  try { await navigator.clipboard.writeText(text); log('まとめ', 'コピーした'); } catch { outEl.select(); log('まとめ', 'コピーできないので、下の枠から写してください'); }
}

buildPage();
renderLog();
storageCheck();
log('読み込み', `ページを開いた（${browserLabel()}、拡大率 ${devicePixelRatio}）`);
setInterval(() => { renderClocks(); renderAll(); }, 1000);

// 自動の確かめ用
window.__lab = {
  R, OPENS, HIDDEN, SERIES, CLOCKS,
  open: openPip,
  close: () => { if (pip) { closingByUs = true; pip.close(); } },
  pip: () => pip,
  geo: () => (pip ? geo(pip) : null),
  resize: resizeNow, resizeLater, move: moveNow,
  sound: soundNow, soundLater, notify: notifyTest, video: videoPip,
  ui: () => pipUi && { ...pipUi, scene: { on: pipUi.scene.on, speed: pipUi.scene.speed, mode: pipUi.scene.mode, fps: pipUi.scene.fps, drawn: pipUi.scene.drawn } },
  scene: (o) => { if (pipUi) Object.assign(pipUi.scene, o, { still: false }); },
  rates: () => Object.fromEntries(CLOCKS.map((c) => [c.key, { rate: c.rate(), ticks: c.ticks, gaps: c.gaps.length, jitter: c.jitter() }])),
  snap, summarize,
  text: resultText,
  log: () => LOG,
};
