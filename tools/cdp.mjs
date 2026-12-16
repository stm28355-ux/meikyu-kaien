// Chrome・Edge を DevTools の通信（CDP）で動かす小さな道具（追加の道具なし、Node の WebSocket を使う）
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

export const BROWSERS = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ブラウザを起こし、ブラウザ全体への通信を返す
export async function launch({ browser = 'chrome', headless = true, port = 9333, userDataDir, args = [], windowSize = null } = {}) {
  mkdirSync(userDataDir, { recursive: true });
  const argv = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-sync',
    ...(windowSize ? [`--window-size=${windowSize}`] : []),
    ...(headless ? ['--headless=new'] : []),
    ...args,
    'about:blank',
  ];
  const proc = spawn(BROWSERS[browser] || browser, argv, { stdio: 'ignore' });
  let wsUrl;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      wsUrl = (await r.json()).webSocketDebuggerUrl;
      break;
    } catch { await sleep(100); }
  }
  if (!wsUrl) { proc.kill(); throw new Error('ブラウザにつながらない'); }
  const conn = await connect(wsUrl);
  conn.proc = proc;
  conn.close = async () => {
    try { await conn.send('Browser.close'); } catch {}
    await sleep(300);
    try { proc.kill(); } catch {}
  };
  return conn;
}

export async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { res, rej } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? rej(new Error(`${msg.error.message} ${msg.error.data || ''}`)) : res(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const mid = ++id;
    waiting.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const waitFor = (pred, ms = 10000) => new Promise((res, rej) => {
    const t = setTimeout(() => { off(); rej(new Error('待ちきれない')); }, ms);
    const off = on((m) => { if (pred(m)) { clearTimeout(t); off(); res(m); } });
  });
  return { ws, send, on, waitFor };
}

// ページ（タブ）に付いて、式を評価する道具を返す
export async function attach(conn, targetId) {
  const { sessionId } = await conn.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => conn.send(method, params, sessionId);
  const evaluate = async (expression, { gesture = false } = {}) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: gesture });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { sessionId, send: s, evaluate, targetId };
}

export { sleep };
