// 時計。ふだんは Date.now。?test のときだけ、早送りと時間飛ばしができる（確かめる人が12時間待たなくてよいように）
const params = new URLSearchParams(location.search);
export const TEST = params.has('test');
const KEY = 'meikyu-kaien-test-clock';

let anchorReal = Date.now();
let anchorGame = anchorReal;
let speed = 1;

if (TEST) {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o) { anchorGame = anchorReal + o.offset; speed = o.speed || 1; }
  } catch { /* なし */ }
}

function keep() {
  if (!TEST) return;
  localStorage.setItem(KEY, JSON.stringify({ offset: now() - Date.now(), speed }));
}

export function now() {
  return Math.floor(anchorGame + (Date.now() - anchorReal) * speed);
}

export function getSpeed() { return speed; }

export function setSpeed(x) {
  if (!TEST) return;
  anchorGame = now(); anchorReal = Date.now(); speed = x; keep();
}

export function skip(ms) {
  if (!TEST) return;
  anchorGame += ms; keep();
}

export function resetTestClock() {
  localStorage.removeItem(KEY);
}
