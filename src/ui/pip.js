// 浮く小窓（Document Picture-in-Picture）。見る窓と「いつ戻ればいいか」の輪。
// 触る所は2つ：魔王の一声（たまったら押す）と落とし物（押すと拾う）。どちらも放っておいて失う物はない。
// 12/16 の調査：押した時にしか開けない・大きさと場所は人が置いたものを次も使う・再読み込みで閉じる・同時に1つ
import { render, mapDots, moving, dropAt } from './scene.js';
import { lordSprite } from './sprites.js';
import { SHOUT_FULL } from '../core/data.js';
import { partiesToBoss, adLeftMs, shoutReady } from '../core/sim.js';
import { wake, play } from './audio.js';

export const pipSupported = 'documentPictureInPicture' in window;
const HUD = 52;
const FRAME_MS = 1000 / 30; // 30コマ（人：中30くらいはあった方が良さそう）

// 1ドットが画面の点の整数倍になる大きさ
export function fitSize(s, dpr = window.devicePixelRatio || 1) {
  const md = mapDots(s.w, s.h);
  const k = Math.max(1, Math.round(dpr));
  return { width: Math.max(240, Math.ceil((md.w * k) / dpr)), height: Math.ceil((md.h * k) / dpr) + HUD };
}

export async function openPip(app) {
  const size = fitSize(app.s);
  const win = await documentPictureInPicture.requestWindow(size);
  const doc = win.document;
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    const l = doc.createElement('link');
    l.rel = 'stylesheet';
    l.href = link.href;
    doc.head.append(l);
  }
  doc.title = '迷宮開園';
  doc.body.className = 'pip';
  doc.body.innerHTML = `
    <div class="pip-root">
      <div class="pip-stage"><canvas class="pip-map"></canvas>
        <button class="pip-fit" title="ちょうどよい大きさにする"><svg viewBox="0 0 20 20"><path d="M3 8 V3 H8 M12 3 H17 V8 M17 12 V17 H12 M8 17 H3 V12" fill="none" stroke-width="2"/></svg></button>
        <span class="pip-boss"></span>
      </div>
      <div class="pip-hud">
        <div class="ring" title="宣伝の残り"><svg viewBox="0 0 44 44"><circle class="ring-bg" cx="22" cy="22" r="18"/><circle class="ring-fg" cx="22" cy="22" r="18"/></svg><b class="ring-text"></b></div>
        <div class="pip-mid">
          <div class="pip-magic"><span class="ico-magic"></span><b></b></div>
          <div class="pip-sub"></div>
        </div>
        <button class="pip-shout" title="魔王の一声：中の冒険者みんなを驚かせる（驚かせるほどたまる）"><img alt=""><span class="pip-shout-bar"><i></i></span><b>一声</b></button>
      </div>
    </div>`;
  const el = {
    win, doc,
    map: doc.querySelector('.pip-map'),
    ring: doc.querySelector('.ring'),
    ringFg: doc.querySelector('.ring-fg'),
    ringText: doc.querySelector('.ring-text'),
    magic: doc.querySelector('.pip-magic b'),
    sub: doc.querySelector('.pip-sub'),
    boss: doc.querySelector('.pip-boss'),
    shout: doc.querySelector('.pip-shout'),
    shoutBar: doc.querySelector('.pip-shout-bar i'),
    info: null,
    last: 0,
    lastHud: '',
    hoverDrop: -1,
  };
  el.shout.querySelector('img').src = lordSprite(true).toDataURL();
  doc.addEventListener('pointerdown', () => wake(), true);
  doc.addEventListener('keydown', () => wake(), true);
  el.shout.addEventListener('click', () => app.shout());
  const pointAt = (e) => {
    const r = el.map.getBoundingClientRect();
    const dpr = win.devicePixelRatio || 1;
    return el.info ? dropAt(el.info, app.s, (e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr) : null;
  };
  el.map.addEventListener('pointerdown', (e) => { const d = pointAt(e); if (d) app.pick(d.id); });
  el.map.addEventListener('pointermove', (e) => {
    const d = pointAt(e);
    const id = d ? d.id : -1;
    el.map.style.cursor = d ? 'pointer' : '';
    if (id !== el.hoverDrop) { el.hoverDrop = id; app.pipDirty = true; }
  });
  doc.querySelector('.pip-fit').addEventListener('click', () => {
    const want = fitSize(app.s, win.devicePixelRatio || 1);
    try { win.resizeBy(want.width - win.innerWidth, want.height - win.innerHeight); } catch { /* 押した直後だけ効く */ }
  });
  el.ring.addEventListener('click', () => { app.seenAdEnd(); });
  win.addEventListener('pagehide', () => app.pipClosed());
  win.addEventListener('resize', () => { app.pipDirty = true; });
  const loop = (t) => {
    if (win.closed) return;
    win.requestAnimationFrame(loop);
    if (t - el.last < FRAME_MS - 2) return;
    app.update();
    if (doc.visibilityState === 'hidden') return; // ほかの窓に隠れている間は描かない
    if (moving(app.s, app.fx) || app.pipDirty) {
      el.last = t;
      app.pipDirty = false;
      el.info = render(el.map, app.s, { frac: app.frac(), fx: app.fx, small: true, hoverDrop: el.hoverDrop });
    }
  };
  win.requestAnimationFrame(loop);
  updatePipHud(app, el, true);
  return el;
}

const RING_LEN = 2 * Math.PI * 18;

export function updatePipHud(app, el, force = false) {
  const s = app.s;
  const left = adLeftMs(s);
  const total = s.ad.len * 60000 || 1;
  const frac = s.ad.done ? 0 : left / total;
  const mins = Math.ceil(left / 60000);
  const ready = shoutReady(s);
  const key = [Math.floor(s.magic), mins, Math.round(frac * 200), s.partyNo, app.adEndGlow, Math.floor((s.shout / SHOUT_FULL) * 40), s.rank, s.tickets].join('|');
  if (!force && key === el.lastHud) return;
  el.lastHud = key;
  el.ringFg.style.strokeDasharray = `${RING_LEN * frac} ${RING_LEN}`;
  el.ringText.textContent = s.ad.done ? (app.adEndGlow ? '!' : '') : String(mins);
  el.ring.classList.toggle('glow', !!app.adEndGlow);
  el.ring.classList.toggle('on', !s.ad.done);
  el.magic.textContent = app.fmt(s.magic);
  el.sub.innerHTML = `<span class="pip-rank" title="評判">評判${s.rank}</span><span class="pip-tix" title="召喚の札"><i class="ico-ticket"></i>${s.tickets}</span>`;
  el.shoutBar.style.width = `${Math.round((s.shout / SHOUT_FULL) * 100)}%`;
  el.shout.classList.toggle('ready', ready);
  el.shout.disabled = !ready;
  const tb = partiesToBoss(s.partyNo);
  el.boss.textContent = tb === 0 ? '次は大物！' : `大物まで${tb}組`;
  el.boss.classList.toggle('now', tb === 0);
}
