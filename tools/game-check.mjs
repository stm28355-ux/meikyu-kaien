// ゲームの心臓部を、画面ありの Chrome・Edge で確かめる（窓が画面に出る）
// node tools/game-check.mjs [--browser chrome|edge] [--shots <dir>] [--hide 秒]
// 確かめること：小窓が開く・タブを裏にしても進む・小窓の一声と落とし物がタブに出る・閉じたら「もう一度開く」・2つのタブ
import { launch, attach, sleep } from './cdp.mjs';
import { serve } from './serve.mjs';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const browser = arg('--browser', 'chrome');
const shots = arg('--shots', null);
const hideSec = Number(arg('--hide', 40));
const PORT = 5263 + (browser === 'edge' ? 1 : 0);
const CDP = 9361 + (browser === 'edge' ? 1 : 0);
const URL0 = `http://localhost:${PORT}/?test`;
const prof = join(tmpdir(), `mk-game-${browser}-${Date.now()}`);
if (shots) mkdirSync(shots, { recursive: true });

const out = [];
const ok = (name, cond, info = '') => { out.push(`${cond ? '○' : '×'} ${name}${info ? '：' + info : ''}`); console.log(out.at(-1)); };

const server = await serve(PORT);
const conn = await launch({ browser, headless: false, port: CDP, userDataDir: prof });
const targets = new Map();
conn.on((m) => {
  if (m.method === 'Target.targetCreated' || m.method === 'Target.targetInfoChanged') targets.set(m.params.targetInfo.targetId, m.params.targetInfo);
  if (m.method === 'Target.targetDestroyed') targets.delete(m.params.targetId);
});
await conn.send('Target.setDiscoverTargets', { discover: true });

async function waitTrue(p, expr, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await p.evaluate(expr)) return true; } catch { /* 読み込み中 */ } await sleep(150); }
  return false;
}
async function shot(p, name) {
  if (!shots) return;
  const { data } = await p.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(shots, `${browser}-${name}.png`), Buffer.from(data, 'base64'));
}
async function click(p, x, y) {
  await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
async function clickSel(p, sel) {
  const r = await p.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  if (!r) throw new Error(`ない：${sel}`);
  await click(p, r.x, r.y);
}

try {
  const { targetId } = await conn.send('Target.createTarget', { url: URL0 });
  // 窓の大きさは起動の引数で決めない（引数で決めると小窓も同じ大きさになる。12/16 の調査）
  const { windowId } = await conn.send('Browser.getWindowForTarget', { targetId });
  await conn.send('Browser.setWindowBounds', { windowId, bounds: { left: 20, top: 20, width: 1400, height: 900, windowState: 'normal' } });
  const tab = await attach(conn, targetId);
  await tab.send('Page.enable');
  await tab.send('Runtime.enable');
  conn.on((m) => {
    if (m.sessionId !== tab.sessionId) return;
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'warning' || m.params.type === 'error')) console.log('  [console]', m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Runtime.exceptionThrown') console.log('  [error]', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  });
  ok('ゲームが動き出す', await waitTrue(tab, 'window.__mk && __mk.active'));
  // ようこそ（第1話の場面と遊び方）：閉じるまで押す
  for (let i = 0; i < 12 && !(await tab.evaluate("document.getElementById('overlay').hidden")); i++) {
    await clickSel(tab, '#dialog .btn.primary');
    await sleep(250);
  }
  // 小窓を開く（本物のクリック）
  await clickSel(tab, '#pip-open');
  await sleep(1200);
  const pipT = [...targets.values()].find((t) => t.type === 'page' && t.openerId === targetId);
  ok('小窓が開く', !!pipT && await tab.evaluate('!!__mk.pip'));
  const pip = pipT ? await attach(conn, pipT.targetId) : null;
  if (pip) {
    const size = await pip.evaluate('[innerWidth, innerHeight]');
    ok('小窓の大きさ', size[0] >= 240, size.join('×'));
    await sleep(1500);
    await shot(pip, 'pip-1');
  }
  await shot(tab, 'tab-1');
  // 宣伝を始める（タブのボタン）
  await clickSel(tab, '#ad-start');
  await sleep(300);
  ok('宣伝が始まる', await tab.evaluate('!__mk.s.ad.done'));
  // 小窓で魔王の一声と落とし物を押す
  if (pip) {
    await tab.evaluate('__mk.s.shout = 400');
    await sleep(700);
    await clickSel(pip, '.pip-shout');
    await sleep(300);
    ok('小窓の一声がタブの状態に出る', (await tab.evaluate('__mk.s.stats.shouts')) === 1);
    // 床のマスに落とし物を置いて、小窓の絵の上を押す
    const c = await tab.evaluate(`(() => { const s = __mk.s; const c = __mkS.cellAt(s, 6, 9); s.drops.push({ id: 999, c, t: s.tick, kind: 'bag', amount: 77 }); __mk.pipDirty = true; return c; })()`);
    await sleep(500);
    const pt = await tab.evaluate(`(() => { const i = __mk.pip.info, s = __mk.s, d = __mk.pip.win.devicePixelRatio || 1; const r = __mk.pip.map.getBoundingClientRect(); return { x: r.left + (i.ox + (6 + (${c} % s.w) * 16 + 8) * i.scale) / d, y: r.top + (i.oy + (34 + Math.floor(${c} / s.w) * 16 + 6) * i.scale) / d }; })()`);
    const picks = await tab.evaluate('__mk.s.stats.picks');
    await click(pip, pt.x, pt.y);
    await sleep(300);
    ok('小窓で落とし物を拾える', (await tab.evaluate('__mk.s.stats.picks')) === picks + 1, `(${Math.round(pt.x)}, ${Math.round(pt.y)})`);
  }
  // タブを裏にする（別のタブを前に）
  const before = await tab.evaluate('({ parties: __mk.s.partyNo, tick: __mk.s.tick, clock: __mk.s.clockMs, real: Date.now() })');
  const other = await conn.send('Target.createTarget', { url: 'about:blank' });
  await conn.send('Target.activateTarget', { targetId: other.targetId });
  await sleep(1000);
  ok('タブが裏になる', (await tab.evaluate('document.visibilityState')) === 'hidden');
  await sleep(hideSec * 1000);
  const after = await tab.evaluate('({ parties: __mk.s.partyNo, tick: __mk.s.tick, clock: __mk.s.clockMs, real: Date.now(), lag: Date.now() - __mk.s.clockMs })');
  const ticks = after.tick - before.tick;
  const expect = Math.floor((after.real - before.real) / 100);
  ok(`裏の ${hideSec}秒も1刻みずつ進む`, ticks >= expect * 0.97, `${ticks} 刻み（時刻の差 ${expect}）・遅れ ${after.lag}ミリ秒`);
  ok('裏の間も一団が来る', after.parties > before.parties, `${before.parties} → ${after.parties}`);
  if (pip) {
    const pv = await pip.evaluate('document.visibilityState');
    ok('小窓は見えている', pv === 'visible', pv);
    await shot(pip, 'pip-2');
  }
  await conn.send('Target.activateTarget', { targetId });
  await sleep(800);
  await shot(tab, 'tab-2');
  // 小窓を×で閉じる（ターゲットを閉じる）
  if (pipT) {
    await conn.send('Target.closeTarget', { targetId: pipT.targetId });
    await sleep(800);
    const label = await tab.evaluate("document.querySelector('#pip-open span').textContent");
    ok('小窓を閉じたら「もう一度開く」', !(await tab.evaluate('!!__mk.pip')) && label.includes('もう一度'), label);
  }
  // 2つめのタブ
  const second = await conn.send('Target.createTarget', { url: URL0 });
  const tab2 = await attach(conn, second.targetId);
  await tab2.send('Page.enable');
  await waitTrue(tab2, "!!document.querySelector('#dialog h2')");
  const h2 = await tab2.evaluate("document.querySelector('#dialog h2')?.textContent || ''");
  ok('2つめのタブは止まって待つ', h2.includes('別のタブで遊んでいます') && !(await tab2.evaluate('!!(window.__mk && __mk.active)')), h2);
  const magic1 = await tab.evaluate('__mk.s.magic');
  await clickSel(tab2, '#dialog .btn.primary');
  ok('「こちらで遊ぶ」で引き継ぐ', await waitTrue(tab2, '__mk.active', 5000));
  await sleep(500);
  const h1 = await tab.evaluate("document.querySelector('#dialog h2')?.textContent || ''");
  ok('前のタブは止まる', h1.includes('別のタブに移りました') && !(await tab.evaluate('__mk.active')), h1);
  const magic2 = await tab2.evaluate('__mk.s.magic');
  ok('引き継いだ記録がそろう', magic2 >= magic1, `${magic1} → ${magic2}`);
  await shot(tab2, 'tab-3');
} catch (err) {
  ok('とちゅうで止まった', false, err.message);
} finally {
  await conn.close();
  server.close();
  await sleep(500);
  try { rmSync(prof, { recursive: true, force: true }); } catch { /* 使用中 */ }
}
if (shots) writeFileSync(join(shots, `${browser}-result.txt`), out.join('\n'));
