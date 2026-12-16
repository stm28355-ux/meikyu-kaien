// 小窓（Document PiP）の自動の確かめ。lab/ の調査ページを、画面ありの Chrome・Edge で動かして測る
//   node tools/pip-probe.mjs --browser chrome --out <json> [--hide 75] [--dsf 1.25] [--shots <dir>] [--only a,b]
// 画面に窓が出る（小窓は OS の手前に浮くので、画面なしでは本物と大きさが違う）
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, attach, sleep } from './cdp.mjs';
import { serve } from './serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const browser = arg('browser', 'chrome');
const out = arg('out', join(tmpdir(), `pip-probe-${browser}.json`));
const hideSec = Number(arg('hide', 75));
const dsf = arg('dsf', null);
const shots = arg('shots', null);
const only = arg('only', null)?.split(',');
const want = (k) => !only || only.includes(k);
const PORT = 5262 + (browser === 'edge' ? 1 : 0);
const CDP = 9351 + (browser === 'edge' ? 1 : 0);
const prof = join(tmpdir(), `mk-probe-${browser}-${Date.now()}`);
const URL0 = arg('url', `http://localhost:${PORT}/lab/`);
if (shots) mkdirSync(shots, { recursive: true });

const server = await serve(PORT);
const res = { browser, dsf, at: new Date().toISOString() };
const step = (name) => console.log(`[${new Date().toLocaleTimeString()}] ${name}`);

let conn, page, targets = new Map();
async function start() {
  conn = await launch({ browser, headless: false, port: CDP, userDataDir: prof, args: dsf ? [`--force-device-scale-factor=${dsf}`] : [] });
  targets = new Map();
  conn.on((m) => {
    if (m.method === 'Target.targetCreated' || m.method === 'Target.targetInfoChanged') targets.set(m.params.targetInfo.targetId, m.params.targetInfo);
    if (m.method === 'Target.targetDestroyed') targets.delete(m.params.targetId);
  });
  await conn.send('Target.setDiscoverTargets', { discover: true });
  const { targetId } = await conn.send('Target.createTarget', { url: URL0 });
  page = await attach(conn, targetId);
  await waitTrue(page, '!!window.__lab');
  res.version = await conn.send('Browser.getVersion');
  return page;
}
async function waitTrue(p, expr, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await p.evaluate(expr)) return true; } catch { /* 読み込み中 */ } await sleep(150); }
  throw new Error(`待ちきれない: ${expr}`);
}
const E = (expr, opt) => page.evaluate(expr, opt);
const pipTargets = () => [...targets.values()].filter((t) => t.type === 'page' && t.openerId === page.targetId);
async function openPip(o) {
  const before = new Set(pipTargets().map((t) => t.targetId));
  const ok = await E(`__lab.open(${JSON.stringify(o)}).then(w => !!w)`, { gesture: true });
  await sleep(600);
  const t = pipTargets().find((x) => !before.has(x.targetId)) || pipTargets().at(-1);
  return { ok, targetId: t?.targetId, geo: await E('__lab.geo()') };
}
async function closePip() { await E('__lab.close()'); await sleep(500); }
const R = (n) => E(`__lab.R[${n}] || ''`);

// 小窓の中のボタンを、本物のマウスで押す
async function pipSession(targetId) { return attach(conn, targetId); }
async function rectOf(ps, sel) {
  return ps.evaluate(`(() => { const e = [...document.querySelectorAll('button, .pad')].find(b => b.matches('.pad') ? ${JSON.stringify(sel)} === '.pad' : b.textContent === ${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x: r.x + r.width/2, y: r.y + r.height/2, w: r.width, h: r.height}; })()`);
}
async function click(ps, x, y) {
  await ps.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await ps.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await ps.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
async function clickBtn(ps, label) { const r = await rectOf(ps, label); if (!r) throw new Error(`ボタンがない: ${label}`); await click(ps, r.x, r.y); return r; }
async function shot(ps, name) {
  if (!shots) return;
  const { data } = await ps.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${browser}${dsf ? '-' + dsf : ''}-${name}.png`), Buffer.from(data, 'base64'));
}
function memMB() {
  try {
    const exe = browser === 'edge' ? 'msedge.exe' : 'chrome.exe';
    const key = prof.split(/[\\/]/).pop();
    const ps = `Get-CimInstance Win32_Process -Filter "Name='${exe}'" | Where-Object { $_.CommandLine -like '*${key}*' } | Measure-Object -Property WorkingSetSize -Sum | Select-Object -ExpandProperty Sum`;
    return Math.round(Number(execSync(`powershell -NoProfile -Command "${ps.replace(/"/g, '\\"')}"`).toString().trim()) / 1048576);
  } catch { return null; }
}
async function cpuOver(sec) {
  const a = await conn.send('SystemInfo.getProcessInfo');
  const t0 = Date.now();
  await sleep(sec * 1000);
  const b = await conn.send('SystemInfo.getProcessInfo');
  const wall = (Date.now() - t0) / 1000;
  const by = {};
  for (const p of b.processInfo) {
    const q = a.processInfo.find((x) => x.id === p.id);
    const d = p.cpuTime - (q ? q.cpuTime : 0);
    by[p.type] = (by[p.type] || 0) + d;
  }
  const total = Object.values(by).reduce((s, v) => s + v, 0);
  return { totalPct: +(total / wall * 100).toFixed(1), byType: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +(v / wall * 100).toFixed(1)])), memMB: memMB() };
}

try {
  step(`${browser} を起こす（拡大率 ${dsf || '画面のまま'}）`);
  await start();
  res.env = await E(`({ ua: navigator.userAgent, dpr: devicePixelRatio, screen: [screen.width, screen.height, screen.availWidth, screen.availHeight], hasPip: 'documentPictureInPicture' in window })`);
  console.log(res.env);

  if (want('sizes')) {
    step('1・2・7 頼んだ大きさと実際');
    res.sizes = [];
    for (const [w, h] of [[1, 1], [50, 50], [100, 100], [150, 150], [200, 200], [240, 240], [320, 320], [400, 400], [480, 270], [270, 480], [600, 600], [800, 800], [1200, 1200], [2000, 2000], [5000, 5000]]) {
      const o = await openPip({ width: w, height: h });
      res.sizes.push({ req: [w, h], ok: o.ok, geo: o.geo });
      await closePip();
    }
    res.R1 = await R(1);
  }

  if (want('resize')) {
    step('4・5・6 広げる・クリックなし・動かす');
    const o = await openPip({ width: 320, height: 320 });
    const ps = await pipSession(o.targetId);
    await sleep(500);
    await shot(ps, 'pip-open');
    res.resize = {};
    // 小窓の中のボタンを本物のマウスで押す
    await clickBtn(ps, '広げる'); await sleep(700);
    res.resize.realClickGrow = await R(4);
    // 小窓に「押した」扱いで式を走らせる
    const g0 = await E('__lab.geo()');
    try { await ps.evaluate('window.resizeBy(40, 40)', { gesture: true }); } catch (e) { res.resize.gestureErr = e.message; }
    await sleep(500);
    res.resize.pipGesture = { before: g0, after: await E('__lab.geo()') };
    // タブ側で「押した」扱い（小窓は押していない）
    const g1 = await E('__lab.geo()');
    await E('try { __lab.pip().resizeBy(40, 40); "ok" } catch (e) { e.name }', { gesture: true });
    await sleep(500);
    res.resize.openerGesture = { before: g1, after: await E('__lab.geo()') };
    // クリックなし
    await E('__lab.resizeLater()');
    await sleep(4200);
    res.resize.noClick = await R(5);
    // 動かす（本物のマウスで押す）
    await clickBtn(ps, '動かす'); await sleep(700);
    res.resize.move = await R(6);
    // 窓を画面の右下の角に寄せてから広げる（CDP で窓を動かす）
    const scr = res.env.screen;
    try {
      const { windowId } = await conn.send('Browser.getWindowForTarget', { targetId: o.targetId });
      const gNow = await E('__lab.geo()');
      await conn.send('Browser.setWindowBounds', { windowId, bounds: { left: scr[2] - gNow.ow, top: scr[3] - gNow.oh } });
      await sleep(500);
      const atCorner = await E('__lab.geo()');
      await clickBtn(ps, '広げる'); await sleep(700);
      res.resize.atCorner = { before: atCorner, after: await E('__lab.geo()'), text: await R(4) };
      await conn.send('Browser.setWindowBounds', { windowId, bounds: { left: 100, top: 100 } });
      await sleep(500);
      res.resize.cdpMove = await E('__lab.geo()');
    } catch (e) { res.resize.cornerErr = e.message; }
    await closePip();
  }

  if (want('reopen')) {
    step('3・6 閉じて開き直す');
    res.reopen = [];
    const a = await openPip({ width: 320, height: 320 });
    const ps = await pipSession(a.targetId);
    await ps.evaluate('window.resizeTo(420, 380)', { gesture: true });
    try {
      const { windowId } = await conn.send('Browser.getWindowForTarget', { targetId: a.targetId });
      await conn.send('Browser.setWindowBounds', { windowId, bounds: { left: 200, top: 150 } });
    } catch { /* なし */ }
    await sleep(600);
    res.reopen.push({ step: '大きさと場所を変えた', geo: await E('__lab.geo()') });
    await closePip();
    const b = await openPip({ width: 320, height: 320 });
    res.reopen.push({ step: '開き直した（320×320）', geo: b.geo, R3: await R(3) });
    await closePip();
    const c = await openPip({ width: 320, height: 320, preferInitialWindowPlacement: true });
    res.reopen.push({ step: '毎回同じ大きさで開き直した', geo: c.geo, R3: await R(3) });
    await closePip();
  }

  if (want('input')) {
    step('13・15・16・19 操作・字・音');
    const o = await openPip({ width: 320, height: 320 });
    const ps = await pipSession(o.targetId);
    await sleep(1500);
    const pad = await rectOf(ps, '.pad');
    await click(ps, pad.x, pad.y);
    await ps.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pad.x - 60, y: pad.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 6; i++) await ps.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pad.x - 60 + i * 20, y: pad.y, button: 'left', buttons: 1 });
    await ps.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pad.x + 60, y: pad.y, button: 'left', clickCount: 1 });
    await ps.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: pad.x, y: pad.y, deltaX: 0, deltaY: 100 });
    await ps.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', text: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await ps.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await sleep(400);
    res.input = { R13: await R(13), R14: await R(14), R15: await R(15) };
    await sleep(1500);
    res.font = await R(16);
    await clickBtn(ps, '鳴らす'); await sleep(500);
    res.sound = { now: await R(19) };
    await clickBtn(ps, '10秒後に鳴らす');
    const blank = await conn.send('Target.createTarget', { url: 'about:blank' });
    await conn.send('Target.activateTarget', { targetId: blank.targetId });
    await sleep(11500);
    res.sound.later = await R(19);
    await conn.send('Target.activateTarget', { targetId: page.targetId });
    await conn.send('Target.closeTarget', { targetId: blank.targetId });
    await sleep(500);
    for (const m of ['dot', 'css', 'smooth']) { await E(`__lab.scene({ mode: '${m}' })`); await sleep(300); await shot(ps, `mode-${m}`); }
    await E(`__lab.scene({ mode: 'dot' })`);
    await closePip();
  }

  if (want('cpu')) {
    step('12・18 CPU とメモリ・滑らかさ');
    res.cpu = {};
    res.cpu.noPip = await cpuOver(8);
    await openPip({ width: 320, height: 320 });
    await sleep(1500);
    for (const fps of [60, 30, 15]) {
      await E(`__lab.scene({ on: true, fps: ${fps} })`);
      await sleep(1500);
      res.cpu['scroll' + fps] = await cpuOver(8);
      res.cpu['smooth' + fps] = await R(18);
    }
    await E('__lab.scene({ on: false, fps: 60 })');
    await sleep(1500);
    res.cpu.still = await cpuOver(8);
    await E('__lab.scene({ on: true, speed: 48, fps: 60 })');
    await sleep(10500);
    res.cpu.fastSmooth = await R(18);
    await closePip();
  }

  if (want('hidden')) {
    step(`9 裏にする（${hideSec}秒ずつ：タブを裏・ブラウザを最小化）`);
    res.hidden = {};
    const o = await openPip({ width: 320, height: 320 });
    await sleep(11000);
    res.hidden.visible = await E('__lab.rates()');
    const blank = await conn.send('Target.createTarget', { url: 'about:blank' });
    await conn.send('Target.activateTarget', { targetId: blank.targetId });
    await sleep(hideSec * 1000);
    res.hidden.tabBehindRates = await E('__lab.rates()');
    res.hidden.tabBehindVis = await E('document.visibilityState');
    await conn.send('Target.activateTarget', { targetId: page.targetId });
    await sleep(1000);
    await conn.send('Target.closeTarget', { targetId: blank.targetId });
    res.hidden.afterTab = await R(9);
    // ブラウザの窓を最小化（小窓は別の窓なので残る）
    if (!process.argv.includes('--nomin')) try {
      const { windowId } = await conn.send('Browser.getWindowForTarget', { targetId: page.targetId });
      await conn.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
      await sleep(hideSec * 1000);
      res.hidden.minRates = await E('__lab.rates()');
      res.hidden.minVis = await E('document.visibilityState');
      res.hidden.pipAlive = await E('!!__lab.pip()');
      await conn.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
      await sleep(1500);
      res.hidden.afterMin = await R(9);
    } catch (e) { res.hidden.minErr = e.message; }
    res.hidden.R10 = await R(10);
    res.hidden.series = await E('__lab.SERIES.slice(-30)');
    res.hidden.pipStillOpen = !!pipTargets().find((t) => t.targetId === o.targetId);
    await closePip();
  }

  if (want('close')) {
    step('22・24・25 閉じる・再読み込み・入れ替わり');
    res.close = {};
    await openPip({ width: 320, height: 320 });
    await closePip();
    res.close.byPage = await R(22);
    const a = await openPip({ width: 320, height: 320 });
    await conn.send('Target.closeTarget', { targetId: a.targetId });
    await sleep(600);
    res.close.byTargetClose = await R(22);
    // 再読み込み
    const b = await openPip({ width: 320, height: 320 });
    await page.send('Page.reload');
    await sleep(1500);
    await waitTrue(page, '!!window.__lab');
    res.close.pipAfterReload = !!targets.get(b.targetId);
    res.close.R24 = await R(24);
    // 2つのタブ
    const a2 = await openPip({ width: 320, height: 320 });
    const t2 = await conn.send('Target.createTarget', { url: URL0 });
    const page2 = await attach(conn, t2.targetId);
    await waitTrue(page2, '!!window.__lab');
    await page2.evaluate('__lab.open({ width: 300, height: 300 }).then(w => !!w)', { gesture: true });
    await sleep(1000);
    res.close.tab1PipAfterTab2Open = !!targets.get(a2.targetId);
    res.close.tab1R25 = await R(25);
    res.close.tab1Log = (await E('__lab.log()')).slice(-4).map((e) => e.msg);
    // 動画の小窓を tab2 から開く
    await page2.evaluate('__lab.video()', { gesture: true });
    await sleep(1500);
    res.close.tab2AfterVideo = { R1: await page2.evaluate('__lab.R[1] || ""'), R22: await page2.evaluate('__lab.R[22] || ""'), R25: await page2.evaluate('__lab.R[25] || ""'), docPipOpen: await page2.evaluate('!!__lab.pip()') };
    await conn.send('Target.closeTarget', { targetId: t2.targetId });
    await conn.send('Target.activateTarget', { targetId: page.targetId });
  }

  if (want('install')) {
    step('26 インストールできるか');
    await sleep(1500);
    try { res.install = await page.send('Page.getInstallabilityErrors'); } catch (e) { res.install = { err: e.message }; }
    res.installR26 = await R(26);
    try {
      await conn.send('Browser.grantPermissions', { permissions: ['notifications'], origin: new URL(URL0).origin });
      await E('__lab.notify()');
      await sleep(5800);
      res.notify = await R(20);
    } catch (e) { res.notify = `エラー ${e.message}`; }
  }

  if (want('storage')) {
    step('21 保存して開き直す');
    res.storageFirst = await R(21);
    await conn.close();
    await sleep(1500);
    await start();
    await sleep(800);
    res.storageAfterRestart = await R(21);
  }
} catch (e) {
  res.error = String(e.stack || e);
  console.error(e);
} finally {
  writeFileSync(out, JSON.stringify(res, null, 1));
  try { await conn?.close(); } catch { /* なし */ }
  server.close();
  await sleep(800);
  try { rmSync(prof, { recursive: true, force: true }); } catch { /* 残っても害はない */ }
  console.log(`書いた: ${out}`);
}
