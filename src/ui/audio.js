// 小さな音（仕事中に鳴るので、うるさくしない）。音量と切る設定つき
let ctx = null;
let master = null;
let settings = { volume: 0.5, mute: false };
let lastHit = 0;

export function setAudio(o) {
  settings = o;
  if (master) master.gain.value = o.mute ? 0 : o.volume * 0.35;
}

// 押した時に呼ぶ（ブラウザは、押す前に音を始めさせない）
export function wake() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    setAudio(settings);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function tone(freq, start, dur, { type = 'triangle', vol = 0.5, slide = 0 } = {}) {
  if (!ctx || settings.mute) return;
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

export function play(kind, info = {}) {
  if (!ctx || settings.mute || ctx.state !== 'running') return;
  const n = performance.now();
  switch (kind) {
    case 'hit': {
      if (n - lastHit < 90) return;
      lastHit = n;
      const c = Math.min(info.chain || 0, 6);
      tone(520 * 2 ** (c / 6), 0, 0.09, { vol: 0.18 + c * 0.03 });
      break;
    }
    case 'dizzy':
      tone(880, 0, 0.12, { vol: 0.2, slide: 0.6 });
      tone(660, 0.1, 0.16, { vol: 0.18, slide: 0.5 });
      break;
    case 'party':
      tone(330, 0, 0.08, { type: 'square', vol: 0.06 });
      tone(392, 0.09, 0.08, { type: 'square', vol: 0.06 });
      break;
    case 'boss':
      tone(196, 0, 0.3, { type: 'sawtooth', vol: 0.08 });
      tone(262, 0.25, 0.3, { type: 'sawtooth', vol: 0.08 });
      break;
    case 'bossWin':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25, { vol: 0.25 }));
      break;
    case 'adEnd':
      [784, 988, 1175].forEach((f, i) => tone(f, i * 0.18, 0.5, { type: 'sine', vol: 0.3 }));
      break;
    case 'click':
      tone(660, 0, 0.04, { type: 'square', vol: 0.05 });
      break;
    case 'dig':
      tone(180, 0, 0.05, { type: 'square', vol: 0.06, slide: 0.7 });
      break;
    case 'fill':
      tone(140, 0, 0.06, { type: 'triangle', vol: 0.12, slide: 0.6 });
      break;
    case 'place':
      tone(520, 0, 0.05, { vol: 0.15 });
      tone(780, 0.05, 0.07, { vol: 0.12 });
      break;
    case 'level':
      [523, 659, 880].forEach((f, i) => tone(f, i * 0.06, 0.12, { vol: 0.16 }));
      break;
    case 'drop':
      tone(1320, 0, 0.06, { type: 'sine', vol: 0.08 });
      break;
    case 'pick':
      tone(988, 0, 0.07, { type: 'square', vol: 0.06 });
      tone(1319, 0.07, 0.12, { type: 'square', vol: 0.06 });
      break;
    case 'shout':
      tone(110, 0, 0.45, { type: 'sawtooth', vol: 0.16, slide: 2.2 });
      tone(220, 0.05, 0.35, { type: 'square', vol: 0.08, slide: 1.6 });
      break;
    case 'rank':
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.22, { type: 'sine', vol: 0.22 }));
      break;
    case 'flip':
      tone(700, 0, 0.05, { type: 'square', vol: 0.05 });
      break;
    case 'silver':
      tone(880, 0, 0.1, { type: 'sine', vol: 0.18 });
      tone(1175, 0.08, 0.18, { type: 'sine', vol: 0.16 });
      break;
    case 'gold':
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.07, 0.3, { type: 'sine', vol: 0.22 }));
      tone(1568, 0.3, 0.5, { type: 'triangle', vol: 0.12 });
      break;
    case 'new':
      [1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.09, 0.2, { type: 'square', vol: 0.06 }));
      break;
    case 'charge': // 魔法陣がたまる
      tone(220, 0, 1.2, { type: 'sine', vol: 0.12, slide: 3 });
      tone(330, 0.2, 1.0, { type: 'triangle', vol: 0.06, slide: 2.4 });
      break;
    case 'up': // 魔法陣の色が上がる
      tone(988, 0, 0.12, { type: 'square', vol: 0.07 });
      tone(1480, 0.08, 0.25, { type: 'sine', vol: 0.2 });
      break;
    case 'burst': // 札が出る光
      tone(1760, 0, 0.3, { type: 'sine', vol: 0.12, slide: 0.5 });
      tone(90, 0, 0.25, { type: 'sawtooth', vol: 0.08, slide: 0.5 });
      break;
    default:
  }
}
