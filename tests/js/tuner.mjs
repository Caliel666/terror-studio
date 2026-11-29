// The page's tuner (web/tuner.js): the six open strings and a few frets, clean and distorted, a little out of tune.
import assert from 'node:assert/strict';
import { detectPitch, noteOf } from '../../web/tuner.js';
const rate = 44100;
let size = 2048;
const tone = (hz, shape) => {
  const b = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const t = i / rate;
    // a plucked string: fundamental and decaying harmonics; 'drive' clips it hard like a high-gain amp
    let v = 0; for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * hz * h * t + h) / h ** 1.3;
    if (shape === 'saw') { v = 0; for (let h = 1; h * hz < rate / 2; h++) v += Math.sin(2 * Math.PI * hz * h * t) / h; }   // band-limited, as an interface records it
    if (shape === 'drive') v = Math.tanh(6 * v);
    b[i] = 0.3 * v;
  }
  return b;
};
const strings = { E2: 82.41, A2: 110, D3: 146.83, G3: 196, B3: 246.94, E4: 329.63, A4: 440, E5: 659.26 };
for (const [name, hz] of Object.entries(strings)) for (const shape of ['pluck', 'saw', 'drive']) for (const off of [-20, 0, 13]) {
  const f = hz * 2 ** (off / 1200), got = detectPitch(tone(f, shape), rate);
  assert.ok(got, `${name} ${shape} ${off}: no pitch`);
  const n = noteOf(got);
  assert.equal(n.name + n.octave, name, `${name} ${shape} ${off}: read ${n.name}${n.octave} (${got.toFixed(2)} Hz)`);
  assert.ok(Math.abs(n.cents - off) < 2, `${name} ${shape} ${off}: ${n.cents.toFixed(1)} cents`);
}
// Low strings, in the page's 4096-sample buffer: A1 (7-string in drop A) and F#1 (8-string) read right; a note below
// the lowest one searched gives nothing, never a wrong note (55 Hz once read as B1, −49 cents).
size = 4096;
for (const [name, hz] of Object.entries({ A1: 55, 'F#1': 46.25, B1: 61.74 })) for (const shape of ['pluck', 'drive']) for (const off of [-20, 0, 13]) {
  const got = detectPitch(tone(hz * 2 ** (off / 1200), shape), rate), n = got && noteOf(got);
  assert.ok(got, `${name} ${shape} ${off}: no pitch`);
  assert.equal(n.name + n.octave, name, `${name} ${shape} ${off}: read ${n.name}${n.octave}`);
  assert.ok(Math.abs(n.cents - off) < 3, `${name} ${shape} ${off}: ${n.cents.toFixed(1)} cents`);
}
for (const hz of [36, 30, 25]) for (const shape of ['pluck', 'saw', 'drive']) {
  const got = detectPitch(tone(hz, shape), rate);
  assert.ok(!got || Math.abs(noteOf(got).midi - noteOf(hz).midi) % 12 === 0, `${hz} Hz ${shape}: read ${got && noteOf(got).name}`);
}
size = 2048;
assert.equal(detectPitch(new Float32Array(size), rate), null, 'silence: no note');
const noise = new Float32Array(size).map(() => Math.random() * 0.4 - 0.2);
assert.equal(detectPitch(noise, rate), null, 'noise: no note');
assert.deepEqual(noteOf(440), { name: 'A', octave: 4, cents: 0, midi: 69 });
assert.equal(noteOf(432, 432).cents, 0);
console.log('Tuner: open strings clean, saw and distorted, within 2 cents; A1 and F#1; below 40 Hz no wrong note; silence and noise give no note.');
