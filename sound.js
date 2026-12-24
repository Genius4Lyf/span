// Every sound is made in the browser. Starts only after a tap or click.
let ac, out, noise, engine, tune, wet, on = true, musicOn = true;
export const setSound = (v) => { on = v; if (out) out.gain.setTargetAtTime(v ? 0.6 : 0, ac.currentTime, 0.05); };
export const setMusic = (v) => { musicOn = v; if (tune) tune.gain.setTargetAtTime(v ? 0.5 : 0, ac.currentTime, 0.25); };
export function wake() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); const lim = ac.createDynamicsCompressor(); lim.connect(ac.destination); out.gain.value = on ? 0.6 : 0; out.connect(lim);
      tune = ac.createGain(); tune.gain.value = musicOn ? 0.5 : 0; tune.connect(lim);
      // a canyon-sized echo, made from fading noise
      wet = ac.createConvolver(); const ir = ac.createBuffer(2, ac.sampleRate * 3.4, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } wet.buffer = ir; const wg = ac.createGain(); wg.gain.value = 0.55; wet.connect(wg).connect(tune); const wo = ac.createGain(); wo.gain.value = 0.35; wo.connect(wet); out.send = wo; out.connect(wo);
      setInterval(score, 90); setTimeout(() => weather(wantStorm), 0);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    ac.resume().catch(() => {});
  } catch { ac = null; }
}
const env = (g, peak, a, d, t = ac.currentTime) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
function hiss(type, f0, f1, peak, a, d, q = 1) {
  if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + a + d); env(g, peak, a, d); s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + a + d + 0.05);
}
function tone(type, f0, f1, peak, a, d, at = 0) {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d); env(g, peak, a, d, t); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.05);
}
export const play = {
  place(mat) { if (mat === 'steel') { tone('triangle', 620, 540, 0.22, 0.003, 0.22); tone('sine', 1480, 1400, 0.09, 0.003, 0.3); } else if (mat === 'cable') tone('sawtooth', 210, 330, 0.07, 0.004, 0.2); else { hiss('bandpass', 700, 300, 0.5, 0.002, 0.07, 2); tone('sine', 170, 110, 0.4, 0.002, 0.09); } },
  remove() { hiss('highpass', 1800, 900, 0.14, 0.004, 0.09); },
  snap(mat) { hiss('bandpass', mat === 'timber' ? 1500 : 2800, 260, 0.9, 0.002, 0.32, 0.8); if (mat === 'steel' || mat === 'cable') { tone('square', 940, 160, 0.16, 0.002, 0.5); tone('sine', 2100, 1500, 0.12, 0.002, 0.7); } else tone('sine', 130, 48, 0.8, 0.003, 0.3); },
  creak(r) { tone('sawtooth', 80 + r * 60, 60 + r * 90, 0.045 * r, 0.09, 0.28); },
  splash() { hiss('lowpass', 2600, 240, 0.9, 0.03, 1.5, 0.4); tone('sine', 95, 34, 0.8, 0.01, 0.6); },
  crash() { hiss('lowpass', 900, 90, 1, 0.004, 0.7); tone('sine', 80, 30, 0.9, 0.004, 0.5); },
  across() { tone('triangle', 330, 332, 0.2, 0.01, 0.18); tone('triangle', 440, 442, 0.2, 0.01, 0.28, 0.1); },
  win() { [349, 440, 523, 698, 880].forEach((f, i) => { tone('triangle', f, f, 0.2, 0.012, 1.4, i * 0.10); tone('sawtooth', f / 2, f / 2, 0.035, 0.05, 1.6, i * 0.10); }); },
  boom() { hiss('lowpass', 1800, 50, 1.4, 0.006, 2.6, 0.5); tone('sine', 62, 22, 1.2, 0.006, 1.8); },
  thunder() { hiss('lowpass', 420, 60, 1.1, 0.05, 3.4, 0.4); tone('sine', 52, 26, 0.6, 0.08, 2.2); },
  hover() { tone('sine', 1500, 1450, 0.03, 0.003, 0.05); }, click() { tone('triangle', 520, 380, 0.14, 0.003, 0.09); hiss('highpass', 3000, 2000, 0.05, 0.002, 0.03); },
  start() { tone('sine', 70, 36, 0.8, 0.01, 1.4); hiss('bandpass', 400, 2400, 0.16, 0.5, 0.9, 0.7); },
};
export function engineOn() {
  if (!ac || engine) return; const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o.frequency.value = 44; o2.type = 'square'; o2.frequency.value = 29; f.type = 'lowpass'; f.frequency.value = 190; g.gain.value = 0.0001; g.gain.setTargetAtTime(0.16, ac.currentTime, 0.8);
  o.connect(f); o2.connect(f); f.connect(g).connect(out); o.start(); o2.start(); engine = { o, o2, g };
}
export function engineOff() { if (!engine) return; const e = engine; engine = null; e.g.gain.setTargetAtTime(0.0001, ac.currentTime, 0.35); e.o.stop(ac.currentTime + 2); e.o2.stop(ac.currentTime + 2); }

/* ---------- the score: written as it plays, tighter as the bridge strains ---------- */
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [[38, 57, 62, 65, 69], [34, 58, 62, 65, 70], [41, 57, 60, 65, 72], [36, 55, 60, 64, 67]]; // Dm, Bb, F, C
let mood = 'title', heat = 0, beat = 0, nextAt = 0;
export function setMood(m) { if (m === mood) return; mood = m; heat = 0; if (m === 'fail' && ac) { nextAt = ac.currentTime + 2.6; beat = 0; } if (m === 'test' && ac) { beat = 0; nextAt = ac.currentTime + 0.05; } }
export const setHeat = (v) => { heat = v; };
function note(type, f, t, a, hold, d, peak, cut, send = 0.6) {
  const o = ac.createOscillator(), g = ac.createGain(), l = ac.createBiquadFilter(), w = ac.createGain(); o.type = type; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 10; l.type = 'lowpass'; l.frequency.value = cut; w.gain.value = send;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + d); o.connect(l).connect(g); g.connect(tune); g.connect(w).connect(wet); o.start(t); o.stop(t + a + hold + d + 0.05);
}
function hit(t, f, peak, d, type, q) { const s = ac.createBufferSource(), l = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; l.type = type; l.frequency.value = f; l.Q.value = q; g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(l).connect(g); g.connect(tune); g.connect(wet); s.start(t, Math.random()); s.stop(t + d + 0.02); }
function score() {
  if (!ac || ac.state !== 'running' || !musicOn) return; const test = mood === 'test', len = 60 / (test ? 104 : 76) / 2;
  if (nextAt < ac.currentTime - 0.5) nextAt = ac.currentTime + 0.1;
  while (nextAt < ac.currentTime + 0.25) {
    const t = nextAt, b = beat % 8, c = CHORDS[Math.floor(beat / 8) % 4];
    if (b === 0) { const L = len * 8; note('sawtooth', hz(c[0]), t, 0.5, L * 0.6, 1.4, 0.10, test ? 160 + heat * 420 : 170, 0.3); for (const n of c.slice(1)) for (const d of [-0.06, 0.06]) note('sawtooth', hz(n + d), t, test ? 0.5 : 1.3, L * 0.5, 1.9, test ? 0.018 + heat * 0.018 : 0.020, test ? 520 + heat * 2400 : 640, 0.9); }
    if (!test && mood !== 'fail') { const p = [1, 3, 4, 2, 3, 1, 4, 3][b]; if (hash(beat) > (mood === 'build' ? 0.45 : 0.3)) note('triangle', hz(c[p] + 12), t, 0.006, 0.02, 1.3, 0.055, 2600, 1); }
    if (test) {
      if (b % 4 === 0) { note('sine', 58, t, 0.004, 0.03, 0.34, 0.42, 300, 0.25); hit(t, 120, 0.25, 0.09, 'lowpass', 1); }
      if (b % 2 === 1) hit(t, 6500, 0.028 + heat * 0.05, 0.05, 'highpass', 1); note('sawtooth', hz(c[0] + 12 + (b % 4 === 3 ? 7 : 0)), t, 0.006, 0.05, 0.12, 0.05 + heat * 0.06, 320 + heat * 1500, 0.2);
      if (heat > 0.75) hit(t + len / 2, 3200, 0.03 * heat, 0.05, 'bandpass', 3);
    }
    beat++; nextAt += len;
  }
}
const hash = (n) => { const v = Math.sin(n * 91.7) * 4373.5; return v - Math.floor(v); };

/* rain and wind, looped quietly under the storm stage */
let storm = null, wantStorm = false;
export function weather(v) {
  wantStorm = v; if (!ac) return; if (!v) { if (storm) { storm.gain.setTargetAtTime(0.0001, ac.currentTime, 0.4); const s = storm; storm = null; setTimeout(() => s.disconnect(), 2500); } return; }
  if (storm) return; storm = ac.createGain(); storm.gain.value = 0.0001; storm.gain.setTargetAtTime(0.5, ac.currentTime, 1); storm.connect(out);
  for (const [type, f, q, g] of [['highpass', 2600, 0.4, 0.05], ['bandpass', 420, 0.8, 0.22]]) { const n = ac.createBufferSource(), l = ac.createBiquadFilter(), k = ac.createGain(); n.buffer = noise; n.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q; k.gain.value = g; if (type === 'bandpass') { const o = ac.createOscillator(), d = ac.createGain(); o.frequency.value = 0.17; d.gain.value = 180; o.connect(d).connect(l.frequency); o.start(); } n.connect(l).connect(k).connect(storm); n.start(); }
}
