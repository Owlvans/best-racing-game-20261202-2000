// audio.js — a small WebAudio engine hum. Optional flavour only: it never
// gates play, and a browser without audio still runs the game fine.

let ctx = null;
let osc = null;
let gain = null;
let started = false;

export function ensureAudio() {
  if (started) return;
  started = true;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    gain = ctx.createGain();
    gain.gain.value = 0.0;
    osc.connect(filter).connect(gain).connect(ctx.destination);
    osc.start();
  } catch {
    ctx = null;
  }
}

// speed01: 0 = idling, 1 = flat out. Called every frame while racing.
export function setEngine(speed01, racing) {
  if (!ctx || !osc || !gain) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const target = racing ? 0.035 + speed01 * 0.05 : 0.0;
    gain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
    osc.frequency.setTargetAtTime(52 + speed01 * 130, ctx.currentTime, 0.1);
  } catch {
    // Audio is decoration; silence is always acceptable.
  }
}
