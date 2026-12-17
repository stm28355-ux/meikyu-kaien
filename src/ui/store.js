// 保存（ブラウザに自動。書き出しと読み込み）と、ゲームを動かすタブを1つにする仕組み
import { SAVE_VERSION } from '../core/sim.js';
import { TEST } from './clock.js';

const KEY = TEST ? 'meikyu-kaien-test' : 'meikyu-kaien';
const SETTINGS = 'meikyu-kaien-settings';
const LOCK = TEST ? 'meikyu-kaien-test-play' : 'meikyu-kaien-play';
const bc = 'BroadcastChannel' in window ? new BroadcastChannel(LOCK) : null;

export function load() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && o.v === SAVE_VERSION && valid(o)) return o;
  } catch { /* 壊れていたら新しく始める */ }
  return null;
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}

export function wipe() { localStorage.removeItem(KEY); }

function valid(o) {
  return Number.isInteger(o.w) && Number.isInteger(o.h) && Array.isArray(o.floor) && o.floor.length === o.w * o.h
    && Array.isArray(o.mons) && o.mons.length === o.w * o.h && Array.isArray(o.heroes) && Array.isArray(o.parties)
    && Array.isArray(o.inv) && o.dex && Number.isFinite(o.magic) && Number.isFinite(o.clockMs) && o.stats && o.ad;
}

export function exportText(s) {
  return JSON.stringify({ game: 'meikyu-kaien', ...s });
}

export function importText(text) {
  const o = JSON.parse(text);
  if (o.game === 'meikyu-kaien' && o.v < SAVE_VERSION) { const e = new Error('old'); e.code = 'old'; throw e; }
  if (o.game !== 'meikyu-kaien' || o.v !== SAVE_VERSION || !valid(o)) throw new Error('迷宮開園の書き出しではありません');
  delete o.game;
  return o;
}

export function loadSettings() {
  try { return { volume: 0.5, mute: false, ...JSON.parse(localStorage.getItem(SETTINGS) || '{}') }; }
  catch { return { volume: 0.5, mute: false }; }
}
export function saveSettings(o) { localStorage.setItem(SETTINGS, JSON.stringify(o)); }

// ---- 動かすタブは1つ ----
// 同じゲームを2つのタブで開くと、両方が進めて保存が食い違う。先に開いたタブだけが動き、
// 後のタブには「こちらで遊ぶ」を出す。押すと前のタブに保存して止まってもらい、こちらが引き継ぐ。

let onYield = null;
if (bc) {
  bc.onmessage = (e) => {
    if (e.data?.type === 'yield' && onYield) onYield();
  };
}

export function whenAskedToYield(fn) { onYield = fn; }

function hold(opts, onLost) {
  return new Promise((resolve) => {
    navigator.locks.request(LOCK, opts, (lock) => {
      if (!lock) { resolve(false); return undefined; }
      resolve(true);
      return new Promise(() => {}); // ずっと持つ
    }).catch(() => onLost?.());
  });
}

export async function acquire(onLost) {
  if (!navigator.locks) return true;
  return hold({ ifAvailable: true }, onLost);
}

export async function takeOver(onLost) {
  if (!navigator.locks) return true;
  bc?.postMessage({ type: 'yield' });
  await new Promise((r) => setTimeout(r, 400));
  return hold({ steal: true }, onLost);
}
