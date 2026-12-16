// 浮く小窓（Document Picture-in-Picture）。見る窓と「いつ戻ればいいか」のタイマー。操作は号令を1つ選ぶだけ
// 12/16 の調査：押した時にしか開けない・大きさと場所は人が置いたものを次も使う・再読み込みで閉じる・同時に1つ
import { render, mapDots, moving } from './scene.js';
import { heroSprite } from './sprites.js';
import { COMMANDS, COMMAND_IDS, HEROES } from '../core/data.js';
import { lineup, partiesToBoss, adLeftMs } from '../core/sim.js';
import { wake, play } from './audio.js';

export const pipSupported = 'documentPictureInPicture' in window;
const HUD = 56;
const FRAME_MS = 1000 / 30; // 30コマ（人：中30くらいはあった方が良さそう）

export const CMD_ICON = {
  hide: '<svg viewBox="0 0 20 20"><path d="M2 12 Q10 4 18 12" fill="none" stroke-width="2"/><path d="M4 12 Q10 17 16 12" fill="none" stroke-width="2"/><path d="M3 16 L6 13 M10 18 V15 M17 16 L14 13" stroke-width="1.6"/></svg>',
  together: '<svg viewBox="0 0 20 20"><path d="M10 2 L12 8 L18 8 L13 12 L15 18 L10 14 L5 18 L7 12 L2 8 L8 8 Z" stroke-width="1.4"/></svg>',
  lord: '<svg viewBox="0 0 20 20"><path d="M3 15 L4 6 L8 10 L10 4 L12 10 L16 6 L17 15 Z" stroke-width="1.4"/><path d="M3 17 H17" stroke-width="2"/></svg>',
};

export function fitSize(s) {
  const md = mapDots(s.w, s.h);
  let k = 2;
  while (k > 1 && (md.w * k > 720 || md.h * k + HUD > 720)) k--;
  return { width: Math.max(240, md.w * k), height: md.h * k + HUD };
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
          <div class="pip-next"><canvas class="pip-party" width="96" height="24"></canvas></div>
        </div>
        <div class="pip-cmds">${COMMAND_IDS.map((id) => `<button data-cmd="${id}" title="${COMMANDS[id].name}：${COMMANDS[id].text}（次の一団だけ）">${CMD_ICON[id]}</button>`).join('')}</div>
      </div>
    </div>`;
  const el = {
    win, doc,
    map: doc.querySelector('.pip-map'),
    ring: doc.querySelector('.ring'),
    ringFg: doc.querySelector('.ring-fg'),
    ringText: doc.querySelector('.ring-text'),
    magic: doc.querySelector('.pip-magic b'),
    party: doc.querySelector('.pip-party'),
    boss: doc.querySelector('.pip-boss'),
    cmds: [...doc.querySelectorAll('.pip-cmds button')],
    last: 0,
    lastHud: '',
  };
  doc.addEventListener('pointerdown', () => wake(), true);
  doc.addEventListener('keydown', () => wake(), true);
  for (const b of el.cmds) {
    b.addEventListener('click', () => { play('click'); app.command(b.dataset.cmd); });
  }
  doc.querySelector('.pip-fit').addEventListener('click', () => {
    const want = fitSize(app.s);
    try { win.resizeBy(want.width - win.innerWidth, want.height - win.innerHeight); } catch { /* 押した直後だけ効く */ }
  });
  el.ring.addEventListener('click', () => { app.seenAdEnd(); });
  win.addEventListener('pagehide', () => app.pipClosed());
  win.addEventListener('resize', () => { app.dirty = true; });
  const loop = (t) => {
    if (win.closed) return;
    win.requestAnimationFrame(loop);
    if (t - el.last < FRAME_MS - 2) return;
    app.update();
    if (doc.visibilityState === 'hidden') return; // ほかの窓に隠れている間は描かない
    if (moving(app.s, app.fx) || app.dirty || app.pipDirty) {
      el.last = t;
      app.pipDirty = false;
      render(el.map, app.s, { live: true, frac: app.frac(), fx: app.fx, small: true });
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
  const next = lineup(s.partyNo, s.chapter);
  const key = [s.magic, mins, Math.round(frac * 200), s.partyNo, s.cmd, app.adEndGlow, s.party?.no].join('|');
  if (!force && key === el.lastHud) return;
  el.lastHud = key;
  el.ringFg.style.strokeDasharray = `${RING_LEN * frac} ${RING_LEN}`;
  el.ringText.textContent = s.ad.done ? (app.adEndGlow ? '!' : '') : String(mins);
  el.ring.classList.toggle('glow', !!app.adEndGlow);
  el.ring.classList.toggle('on', !s.ad.done);
  el.magic.textContent = app.fmt(s.magic);
  // 次の一団
  const g = el.party.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, el.party.width, el.party.height);
  next.slice(0, 6).forEach((m, i) => {
    const sp = heroSprite(m.type, m.boss);
    const sz = m.boss ? 24 : 16;
    g.drawImage(sp, i * 16, 24 - sz, sz, sz);
  });
  el.party.title = '次の一団：' + next.map((m) => (m.boss ? '大物の' : '') + HEROES[m.type].name).join('・');
  const tb = partiesToBoss(s.partyNo);
  el.boss.textContent = tb === 0 ? '大物!' : `大物まで${tb}`;
  el.boss.classList.toggle('now', tb === 0);
  for (const b of el.cmds) b.classList.toggle('on', s.cmd === b.dataset.cmd);
}
