// FERNWARD — generated WebAudio: a soft garden pad, birdsong-ish chirps and
// synthesized effects. No audio files; everything is oscillators + noise.

let ctx = null;
let master = null;
let padNodes = [];
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startPad();
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}
export const isMuted = () => muted;

// A slow major-add9 pad (C E G D) with a gentle filter LFO — morning garden.
function startPad() {
  const freqs = [130.81, 196.0, 261.63, 329.63, 587.33];
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const padGain = ctx.createGain();
  padGain.gain.value = 0.035;
  filter.connect(padGain).connect(master);
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 320;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  for (const f of freqs) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = f;
    osc.detune.value = (Math.random() - 0.5) * 6;
    osc.connect(filter);
    osc.start();
    padNodes.push(osc);
  }
  scheduleBird();
}

// Random soft chirps, like a bird somewhere in the ruins.
function scheduleBird() {
  if (!ctx) return;
  setTimeout(() => {
    if (ctx && !muted) chirp();
    scheduleBird();
  }, 2600 + Math.random() * 5200);
}

function chirp() {
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const base = 2400 + Math.random() * 1400;
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.exponentialRampToValueAtTime(base * 1.35, t + 0.07);
  osc.frequency.exponentialRampToValueAtTime(base * 0.92, t + 0.16);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(0.028, t + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(gain).connect(master);
  osc.start(t); osc.stop(t + 0.22);
}

function tone(freq, dur, { type = 'sine', vol = 0.12, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t); osc.stop(t + dur + 0.05);
}

function noise(dur, { vol = 0.1, freq = 1200, q = 0.8, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

export const sfx = {
  select: () => tone(660, 0.08, { type: 'triangle', vol: 0.06 }),
  move: () => noise(0.16, { vol: 0.05, freq: 700 }),
  hit: () => { noise(0.12, { vol: 0.16, freq: 500 }); tone(160, 0.14, { type: 'square', vol: 0.07, slide: -70 }); },
  crit: () => { noise(0.2, { vol: 0.2, freq: 900 }); tone(880, 0.22, { type: 'sawtooth', vol: 0.08, slide: 500 }); },
  miss: () => noise(0.18, { vol: 0.07, freq: 2200, q: 2 }),
  zap: () => { noise(0.24, { vol: 0.14, freq: 3400, q: 1.4 }); tone(1400, 0.2, { type: 'sawtooth', vol: 0.05, slide: -1100 }); },
  splash: () => noise(0.35, { vol: 0.13, freq: 900, q: 0.6 }),
  heal: () => { tone(523, 0.25, { vol: 0.08 }); tone(784, 0.35, { vol: 0.08, delay: 0.1 }); },
  ward: () => tone(392, 0.4, { type: 'triangle', vol: 0.1, slide: 130 }),
  death: () => tone(320, 0.45, { type: 'triangle', vol: 0.1, slide: -220 }),
  turn: () => tone(494, 0.1, { type: 'triangle', vol: 0.05 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.1, delay: i * 0.13 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, { type: 'triangle', vol: 0.09, delay: i * 0.16 })),
  ui: () => tone(740, 0.06, { type: 'triangle', vol: 0.05 }),
};
