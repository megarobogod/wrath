// Every sound is made here with Web Audio: no sound files.
import { synth, VOICE, VOICES } from './voice.js';

let ctx = null, master = null, noiseBuf = null, crunch = null;
let muted = false, talking = null;
const VOLUME = 0.7;
const ear = { x: 0, z: 0, yaw: 0 };   // where the player is, for distance and left/right

const filt = (type, freq, q = 1) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
function env(peak, a, d, t) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return g;
}
// where a sound goes: straight out, or quieter and panned if it has a position
function out(pos) {
  if (!pos) return { node: master, k: 1 };
  const dx = pos.x - ear.x, dz = pos.z - ear.z, d = Math.hypot(dx, dz);
  const p = ctx.createStereoPanner();
  p.pan.value = d < 0.5 ? 0 : 0.8 * (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d;
  p.connect(master);
  return { node: p, k: 1 / (1 + d / 9) };
}
function hiss(peak, a, d, type, freq, q = 1, { when = 0, pos, to } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = out(pos);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const f = filt(type, freq, q);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + a + d);
  n.connect(f).connect(env(peak * o.k, a, d, t)).connect(o.node);
  n.start(t, Math.random()); n.stop(t + a + d + 0.05);
}
function tone(type, f0, f1, peak, a, d, { when = 0, pos, dirty } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = out(pos);
  const s = ctx.createOscillator(); s.type = type;
  s.frequency.setValueAtTime(f0, t);
  s.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + a + d);
  const e = env(peak * o.k, a, d, t);
  s.connect(e);
  if (dirty) { const w = ctx.createWaveShaper(); w.curve = crunch; e.connect(w).connect(o.node); } else e.connect(o.node);
  s.start(t); s.stop(t + a + d + 0.05);
}

export const audio = {
  init() {
    if (ctx) { ctx.resume(); return; }
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = muted ? 0 : VOLUME;
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    crunch = new Float32Array(256).map((_, i) => Math.tanh((i / 128 - 1) * 5) * 0.7);
    // the hum of the structure, and air moving through the shaft
    for (const [f, v] of [[36.5, 0.09], [37.1, 0.09], [73.4, 0.025]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; g.gain.value = v; o.connect(g).connect(master); o.start();
    }
    const n = ctx.createBufferSource(), g = ctx.createGain(), f = filt('lowpass', 260, 0.8), lfo = ctx.createOscillator(), lg = ctx.createGain();
    n.buffer = noiseBuf; n.loop = true; g.gain.value = 0.07; lfo.frequency.value = 0.06; lg.gain.value = 120;
    lfo.connect(lg).connect(f.frequency); n.connect(f).connect(g).connect(master); n.start(); lfo.start();
  },
  toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : VOLUME; },
  listen(pos, yaw) { ear.x = pos.x; ear.z = pos.z; ear.yaw = yaw; },

  // ---- him. Heavy, mechanical.
  step(k = 1) { hiss(0.13 * k, 0.003, 0.07, 'lowpass', 420); tone('sine', 85, 45, 0.2 * k, 0.003, 0.08); hiss(0.03 * k, 0.002, 0.04, 'bandpass', 2600, 4, { when: 0.03 }); },
  jump() { hiss(0.15, 0.005, 0.16, 'bandpass', 700, 1.5, { to: 1800 }); tone('sine', 90, 150, 0.2, 0.005, 0.1); },
  land(k) { tone('sine', 80, 32, 0.6 * k, 0.003, 0.2); hiss(0.3 * k, 0.002, 0.14, 'lowpass', 700); },
  slide() { hiss(0.32, 0.02, 0.5, 'bandpass', 2400, 0.8, { to: 700 }); tone('sawtooth', 120, 60, 0.08, 0.01, 0.35); },
  swing() { hiss(0.35, 0.05, 0.16, 'bandpass', 500, 1.4, { to: 1700 }); tone('sawtooth', 70, 210, 0.1, 0.04, 0.1); },
  punch(kill) {
    tone('sine', 140, 28, 1.1, 0.001, kill ? 0.5 : 0.3, { dirty: true });
    hiss(0.9, 0.001, 0.12, 'lowpass', 2200);
    hiss(0.4, 0.001, 0.3, 'bandpass', 3400, 3);
    if (kill) { hiss(0.5, 0.02, 0.5, 'lowpass', 500); tone('square', 210, 60, 0.12, 0.001, 0.2); }
  },
  punchWall() { tone('sine', 95, 35, 0.7, 0.001, 0.2); hiss(0.45, 0.001, 0.14, 'lowpass', 1300); },
  shotgun() {
    hiss(1.1, 0.001, 0.4, 'lowpass', 3800, 0.6, { to: 300 });
    hiss(0.5, 0.001, 0.06, 'highpass', 3000);
    tone('sine', 125, 32, 1.0, 0.001, 0.32, { dirty: true });
    hiss(0.12, 0.1, 1.1, 'lowpass', 700);
  },
  cock() { hiss(0.28, 0.002, 0.04, 'bandpass', 1900, 3, { when: 0.16 }); hiss(0.34, 0.002, 0.05, 'bandpass', 1300, 3, { when: 0.42 }); tone('square', 170, 90, 0.06, 0.002, 0.05, { when: 0.42 }); },
  reload() { hiss(0.22, 0.002, 0.06, 'bandpass', 1100, 3); for (const w of [0.32, 0.5, 0.68]) hiss(0.25, 0.002, 0.05, 'bandpass', 2300, 5, { when: w }); hiss(0.4, 0.002, 0.06, 'bandpass', 1300, 3, { when: 0.95 }); },
  hurt() { tone('sawtooth', 170, 55, 0.3, 0.002, 0.16, { dirty: true }); hiss(0.35, 0.001, 0.12, 'bandpass', 2800, 2); },
  salvage(k) { tone('triangle', 260 + k * 60, 520 + k * 90, 0.2, 0.004, 0.13); hiss(0.14, 0.002, 0.07, 'bandpass', 3600, 5); },
  die() { tone('sawtooth', 220, 18, 0.5, 0.01, 1.8, { dirty: true }); hiss(0.3, 0.01, 1.4, 'lowpass', 1800, 1, { to: 60 }); },
  hitmark() { tone('triangle', 1500, 1200, 0.07, 0.001, 0.04); },

  // ---- them
  bolt(pos) { tone('sawtooth', 900, 180, 0.22, 0.002, 0.12, { pos }); hiss(0.25, 0.001, 0.08, 'highpass', 2200, 1, { pos }); },
  aim(pos) { tone('sine', 700, 1250, 0.12, 0.3, 0.1, { pos }); },
  boltHit(pos) { hiss(0.22, 0.001, 0.1, 'bandpass', 2600, 1.5, { pos }); },
  enemyStep(pos) { hiss(0.12, 0.002, 0.05, 'bandpass', 900, 2, { pos }); },
  shatter(pos) { hiss(0.8, 0.001, 0.3, 'bandpass', 1700, 1, { pos, to: 500 }); for (let i = 0; i < 5; i++) tone('square', 300 + Math.random() * 900, 200, 0.07, 0.001, 0.06, { pos, when: 0.05 + Math.random() * 0.35 }); },
  thud(pos) { tone('sine', 90, 40, 0.8, 0.001, 0.15, { pos }); hiss(0.4, 0.001, 0.1, 'bandpass', 600, 2, { pos }); },
  door(pos) { hiss(0.5, 0.05, 0.6, 'bandpass', 420, 2, { pos }); tone('sawtooth', 60, 85, 0.25, 0.05, 0.5, { pos }); tone('sine', 70, 35, 0.7, 0.002, 0.2, { pos, when: 0.55 }); },
  gunDrop(pos) { for (const w of [0.3, 0.42, 0.5]) hiss(0.35, 0.001, 0.05, 'bandpass', 2100, 5, { pos, when: w }); },
  // ---- speech. The voices are made in voice.js. The AI comes over loudspeakers;
  // he speaks from inside your own head, close and clean.
  // Returns how long the line lasts, in seconds.
  speak(text, who = 'ai') {
    const data = synth(text, VOICES[who]), secs = data.length / VOICE.rate;
    if (!ctx) return secs;
    this.hush();
    const b = ctx.createBuffer(1, data.length, VOICE.rate); b.copyToChannel(data, 0);
    const n = ctx.createBufferSource(), low = filt('highpass', 160), g = ctx.createGain(), echo = ctx.createDelay(1), back = ctx.createGain();
    n.buffer = b; g.gain.value = who === 'him' ? 1.1 : 0.85; echo.delayTime.value = who === 'ai' ? 0.17 : 0.09; back.gain.value = who === 'ai' ? 0.24 : 0.1;
    n.connect(low).connect(g).connect(master); g.connect(echo).connect(back).connect(echo); back.connect(master);
    if (who === 'him') { // round off the top, and double it slightly out of step: smooth, but not human
      const soft = filt('lowpass', 4200, 0.5), twin = ctx.createDelay(0.1), drift = ctx.createOscillator(), depth = ctx.createGain(), mix = ctx.createGain();
      twin.delayTime.value = 0.013; drift.frequency.value = 0.35; depth.gain.value = 0.0025; mix.gain.value = 0.55;
      drift.connect(depth).connect(twin.delayTime); drift.start(); drift.stop(ctx.currentTime + secs + 1);
      low.disconnect(); low.frequency.value = 70; low.connect(soft).connect(g); soft.connect(twin).connect(mix).connect(g);
    }
    n.start(); talking = { n, g };
    return secs;
  },
  hush() { if (!talking) return; const { n, g } = talking; talking = null; g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); n.stop(ctx.currentTime + 0.1); },
  chime() { tone('sine', 880, 880, 0.1, 0.01, 0.3); tone('sine', 660, 660, 0.1, 0.01, 0.4, { when: 0.16 }); },
  // ---- level events
  arm() { hiss(0.4, 0.002, 0.08, 'bandpass', 1400, 3); tone('square', 90, 180, 0.2, 0.01, 0.25); hiss(0.5, 0.002, 0.1, 'bandpass', 900, 3, { when: 0.28 }); tone('sine', 60, 40, 0.8, 0.002, 0.3, { when: 0.28 }); },
  snap() { hiss(1, 0.001, 1.2, 'highpass', 1500, 1, { to: 200 }); tone('sawtooth', 2400, 40, 0.5, 0.001, 1.1, { dirty: true }); tone('sine', 45, 28, 1, 0.01, 1.6); },
  alarm() { for (let i = 0; i < 3; i++) tone('square', 420, 300, 0.12, 0.02, 0.5, { when: i * 0.8 }); },
  launch() { hiss(0.7, 0.005, 0.35, 'bandpass', 500, 1, { to: 2600 }); tone('sine', 70, 240, 0.6, 0.005, 0.25); },
  smash(pos) { hiss(1.1, 0.001, 0.7, 'lowpass', 2200, 0.7, { pos, to: 150 }); tone('sine', 110, 24, 1.1, 0.001, 0.7, { pos, dirty: true }); for (let i = 0; i < 7; i++) hiss(0.35, 0.001, 0.08, 'bandpass', 900 + Math.random() * 2200, 5, { pos, when: 0.1 + Math.random() * 0.7 }); },
  lift() { tone('sawtooth', 48, 62, 0.22, 0.6, 1.4); hiss(0.3, 0.3, 1.6, 'lowpass', 300); },
  // ---- the mini-boss
  bossStep(pos) { tone('sine', 65, 26, 0.9, 0.002, 0.2, { pos }); hiss(0.4, 0.002, 0.1, 'lowpass', 600, 1, { pos }); },
  bossRoar(pos) { tone('sawtooth', 70, 46, 0.7, 0.08, 1.1, { pos, dirty: true }); tone('sawtooth', 105, 60, 0.5, 0.08, 1, { pos, dirty: true }); hiss(0.4, 0.1, 1, 'bandpass', 500, 2, { pos }); },
  bossWind(pos) { tone('sawtooth', 60, 260, 0.5, 0.5, 0.15, { pos, dirty: true }); },
  clang(pos) { for (const f of [640, 1130, 1790]) tone('triangle', f, f * 0.98, 0.16, 0.001, 0.35, { pos }); hiss(0.4, 0.001, 0.06, 'highpass', 2500, 1, { pos }); },
  // ---- drones: clean, electronic, no voice at all
  droneHum(pos, k) { tone('triangle', 150 + k * 50, 155 + k * 50, 0.09, 0.08, 0.2, { pos }); },
  droneLock(pos) { for (let i = 0; i < 6; i++) tone('square', 1100 + i * 90, 1100 + i * 90, 0.07, 0.002, 0.04, { pos, when: i * 0.1 }); },
  droneShot(pos) { tone('sawtooth', 1700, 90, 0.4, 0.001, 0.22, { pos, dirty: true }); hiss(0.4, 0.001, 0.12, 'highpass', 1800, 1, { pos }); },
  droneBoom(pos) { hiss(1, 0.001, 0.5, 'lowpass', 2600, 0.7, { pos, to: 200 }); tone('sine', 160, 30, 0.9, 0.001, 0.35, { pos, dirty: true }); tone('square', 1400, 120, 0.12, 0.001, 0.4, { pos }); },
  // A person's cry coming through a broken voice box.
  scream(pos, pitch = 1) {
    if (!ctx) return;
    const t = ctx.currentTime, o = out(pos), len = 0.35 + Math.random() * 0.4;
    const s = ctx.createOscillator(); s.type = 'sawtooth';
    const f = (230 + Math.random() * 120) * pitch;
    s.frequency.setValueAtTime(f * 0.8, t);
    s.frequency.linearRampToValueAtTime(f * 1.5, t + 0.08);
    s.frequency.linearRampToValueAtTime(f * 0.75, t + len);
    const trem = ctx.createOscillator(), tg = ctx.createGain();
    trem.type = 'square'; trem.frequency.value = 28 + Math.random() * 22; tg.gain.value = f * 0.09;
    trem.connect(tg).connect(s.frequency);
    const e = env(0.6 * o.k, 0.03, len, t);
    for (const [ff, q, v] of [[850, 7, 1], [1400, 9, 0.7], [2700, 10, 0.4]]) {
      const b = filt('bandpass', ff, q), g = ctx.createGain(); g.gain.value = v; s.connect(b).connect(g).connect(e);
    }
    e.connect(o.node);
    s.start(t); trem.start(t); s.stop(t + len + 0.1); trem.stop(t + len + 0.1);
  },
};
