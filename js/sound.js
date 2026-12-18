// Synthesised, so there is nothing to download. unlock() must run inside a tap.
let ctx;
export const sound = { on: true };

export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  ctx.resume().catch(() => {});
}

function note(freq, at, length, type = 'triangle', gain = 0.35) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + length + 0.02);
}

const tunes = {
  correct: () => { note(660, 0, 0.12); note(990, 0.09, 0.28); },
  pass: () => { note(260, 0, 0.14); note(185, 0.1, 0.25); },
  tick: () => note(880, 0, 0.07, 'square', 0.12),
  go: () => note(1320, 0, 0.35),
  win: () => { [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.13, i === 3 ? 0.6 : 0.16)); },
  time: () => { for (const at of [0, 0.22, 0.44]) note(150, at, 0.19, 'sawtooth', 0.3); },
};
const buzz = { win: [60, 40, 60, 40, 160], correct: 60, pass: [30, 50, 30], time: [200, 80, 200] };

export function play(name) {
  if (buzz[name]) navigator.vibrate?.(buzz[name]);
  if (sound.on && ctx?.state === 'running') tunes[name]();
}
