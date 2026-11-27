// Website looper engine: what is recorded lands where it was played whatever the USB latency, overdubs line up with the
// loop, layers undo and redo one by one, and the footswitch map acts on the press and takes it back on a double or hold.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const root = new URL('../../web/', import.meta.url);
const app = await fs.readFile(new URL('app.js', root), 'utf8');
const version = app.match(/export const VERSION = '([^']+)'/)[1];
const { LoopEngine, LoopController, FootGestures, FOOT_MAP } = await import(new URL(`looper_engine.js?v=${version}`, root));

const RATE = 1000, IN = 10, OUT = 7, BLOCK = 10;
const sig = p => ((p * 37) % 997) / 1000 + 0.001;          // a different value for every played instant
// Run the engine until frame `to`; the guitarist plays play(p) at played time p, which arrives IN frames later.
function run(e, to, play = () => 0, out = []) {
  while (e.t < to) {
    const t0 = e.t, a = new Float32Array(BLOCK), b = new Float32Array(BLOCK);
    for (let s = 0; s < BLOCK; s++) a[s] = b[s] = play(t0 + s - IN);
    const o = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
    e.process([a, b], o, BLOCK);
    for (let s = 0; s < BLOCK; s++) out[t0 + s] = o[0][s];
  }
  return out;
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-5, `${msg}: ${a} vs ${b}`);

// The first loop: pressed at 100 and 600, so it is 500 frames long and starts with what was played at 100.
let e = new LoopEngine(RATE, 2); e.setLatency(IN, OUT);
run(e, 100, sig); e.record(0, 100); assert.equal(e.trackState(0), 'rec');
run(e, 600, sig); e.record(0, 600); e.close(0, 600);        // REC -> DUB, then DUB -> PLAY at once
assert.equal(e.len, 500); assert.equal(e.trackState(0), 'play');
run(e, 700, sig);
const base = e.tracks[0].layers[0][0];
for (const j of [150, 300, 420]) near(base[j], sig(100 + j), `position ${j} holds what was played at ${100 + j}`);
assert.ok(base[0] < sig(100) && base[499] < sig(599), 'the edges fade, so the seam does not click');
// What is heard at frame t + OUT is the loop position of played time t: it lines up with the guitarist.
const heard = run(e, 1700);
for (const t of [900, 1234, 1555]) near(heard[t], base[((t + OUT - 100) % 500 + 500) % 500], `output at ${t}`);

// An overdub lands where it was played: a note played at 1950 belongs to loop position (1950 - 100) mod 500 = 350.
const note = p => (p >= 1950 && p < 1960 ? 0.5 : 0);   // well past the 96-frame fade at this test rate
run(e, 1800); e.record(0, 1800); assert.equal(e.trackState(0), 'dub');
run(e, 2000, note); e.record(0, 2000); run(e, 2100, note);
const dub = e.tracks[0].layers[1][0];
near(dub[350], 0.5, "the overdub note is at position 350"); near(dub[349], 0, "and not before");
assert.equal(e.tracks[0].layers.length, 2);
// Undo and redo, one layer at a time; the playing mix follows.
e.undo(0); assert.equal(e.tracks[0].layers.length, 1); assert.equal(e.tracks[0].redo.length, 1); near(e.tracks[0].mix[0][350], base[350], "undone");
e.redo(0); assert.equal(e.tracks[0].layers.length, 2); near(e.tracks[0].mix[0][350], base[350] + 0.5, "redone");
// Reverse plays the loop backwards; mute silences it.
e.reverse(0); const rev = run(e, 2700); const t = 2611; near(rev[t], e.tracks[0].mix[0][499 - ((t + OUT - e.anchor) % 500 + 500) % 500], 'reversed');
e.reverse(0); e.mute(0); const muted = run(e, 2900); near(muted[2899], 0, 'muted');
// A second track records into the same length, in time with the first.
e.mute(0); e.record(1, 2900); run(e, 3100, sig); e.record(1, 3100); e.stop(1, 3100); run(e, 3200, sig);
assert.equal(e.tracks[1].layers[0][0].length, 500); assert.equal(e.trackState(1), 'stop');
// Clearing every track forgets the length, so the next recording sets a new one.
e.clearAll(); assert.equal(e.len, 0);

// Gestures: the press acts at once; a second press within 0.4 s or a 2 s hold first takes it back.
let now = 0; const log = [];
const g = new FootGestures({ press: sw => { log.push('press' + sw); return () => log.push('undo' + sw); }, double: sw => log.push('double' + sw), hold: sw => log.push('hold' + sw) }, () => now);
g.press(0); g.release(0); now = 300; g.press(0); g.release(0);
assert.deepEqual(log, ['press0', 'undo0', 'double0']);
now = 1000; g.press(1); now = 2999; g.tick(); assert.equal(log.at(-1), 'press1'); now = 3000; g.tick(); assert.deepEqual(log.slice(-2), ['undo1', 'hold1']);
now = 4000; g.release(1); g.press(1); g.release(1); now = 4500; g.press(1); assert.equal(log.at(-1), 'press1', 'too late for a double: a new press');

// The looper's footswitch map on the engine clock (1 frame = 1 ms here).
e = new LoopEngine(RATE, 2); e.setLatency(IN, OUT);
const events = [], c = new LoopController(e, ev => events.push(ev));
const step = ms => { const to = e.t + ms; while (e.t < to) { c.tick(); run(e, e.t + BLOCK, sig); } };
c.press(0); c.release(0); step(1000);                       // A: record
c.press(0); c.release(0); step(1000);                       // A: loop closed, overdub starts
assert.equal(e.len, 1000); assert.equal(e.trackState(0), 'dub');
c.press(0); c.release(0); step(100); c.press(0); c.release(0); step(10);   // A, A within 0.4 s: double = stop the track
assert.equal(e.trackState(0), 'stop'); assert.equal(e.tracks[0].layers.length, 2, 'the overdub before the double press is kept');
c.press(2); c.release(2); assert.equal(c.sel, 1); step(500);                 // C: next track
c.press(1); c.release(1); assert.equal(c.sel, 0); step(500);                 // B: previous track
c.press(0); c.release(0); step(500); assert.equal(e.trackState(0), 'play');  // A on a stopped track: play
c.press(0); step(2100); c.release(0);                       // A held while playing: the overdub it started goes, then undo
assert.equal(e.tracks[0].layers.length, 1); assert.equal(e.trackState(0), 'play'); assert.equal(e.tracks[0].redo.length, 1);
c.press(3); step(2100); c.release(3); assert.deepEqual(events, ['tuner']); assert.equal(e.tracks[0].muted, false, 'the hold took the mute back');
c.press(1); c.release(1); step(100); c.press(1); c.release(1); step(10);     // B double: stop all
assert.equal(e.trackState(0), 'stop'); assert.equal(c.sel, 0, 'the double press took back the track change');
c.press(1); step(2100); c.release(1); assert.equal(e.tracks[0].layers.length, 2, 'B held: redo');
c.press(0); step(2100); c.release(0);                       // A held on a stopped track: clear it
assert.equal(e.trackState(0), 'empty'); assert.equal(e.len, 0, 'nothing left: the next loop sets a new length');
assert.equal(FOOT_MAP.length, 4);

// Count-in: at 120 bpm (500 frames a beat here) and one bar of 4/4, a press at 100 clicks at 100, 600, 1100 and 1600
// (heard OUT frames later, on the beat) and the recording starts on the next downbeat: 100 + OUT + 2000.
e = new LoopEngine(RATE, 2); e.setLatency(IN, OUT); e.setTempo({ bpm: 120, beats: 4, countBars: 1, quantize: true });
run(e, 100); e.record(0, 100);
assert.equal(e.trackState(0), 'count'); assert.deepEqual(e.snapshot().count, { beat: 1, of: 4, bar: 4 });
const counted = run(e, 2200, sig);
for (const at of [100, 600, 1100, 1600]) assert.ok(Math.abs(counted[at + 3]) > 0.01, `a click at ${at}`);
for (const at of [400, 900, 1400, 1900, 2150]) near(counted[at], 0, `silence at ${at}`);
assert.ok(Math.abs(counted[100 + 3]) > Math.abs(counted[600 + 3]) * 0 && e.trackState(0) === 'rec', 'recording after the count-in');
assert.equal(e.first.start, 100 + OUT + 2000);
// Rounded to whole bars (2000 frames): a press 1.85 bars in makes a 2-bar loop, recorded to its real end, then the overdub.
const start = e.first.start; run(e, start + 3700, sig); e.record(0, start + 3700);
assert.equal(e.len, 4000); assert.equal(e.tracks[0].writer.start, start + 4000, 'the overdub starts where the loop really ends');
run(e, start + 4100, sig); near(e.tracks[0].layers[0][0][3900], sig(start + 3900), 'the base loop got its last bars');
// A press during the count-in cancels it.
e = new LoopEngine(RATE, 2); e.setTempo({ bpm: 120, countBars: 1 }); e.record(0, 0); run(e, 300); e.record(0, 300);
assert.equal(e.first, null); assert.equal(e.trackState(0), 'empty');
// Tap tempo on D before the first loop: four taps 500 frames apart are 120 bpm.
e = new LoopEngine(RATE, 2); const tc = new LoopController(e, () => {});
for (let k = 0; k < 4; k++) { tc.press(3); tc.release(3); run(e, e.t + 500); }
assert.equal(e.bpm, 120); assert.equal(e.tracks[0].muted, false, 'no loop yet: D tapped, it did not mute');
e = new LoopEngine(RATE, 2); const fast = new LoopController(e, () => {});
for (let k = 0; k < 6; k++) { fast.press(3); fast.release(3); run(e, e.t + 300); }   // 200 bpm: taps closer than a double press
assert.equal(e.bpm, 200);

console.log('Looper engine: latency, overdub alignment, layers, reverse, tracks, count-in, bars, tap tempo and footswitch gestures checked');
