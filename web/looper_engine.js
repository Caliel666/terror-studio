// Looper engine: the audio part of the website's looper, without Web Audio, so it runs in an AudioWorklet and in tests.
//
// Time is counted in frames. The guitarist plays a note at "played time" p; it reaches this engine inLatency frames
// later (USB in), and what the engine outputs at frame t is heard outLatency frames later (USB out). All tracks share
// one loop length (len) and one anchor: played time p belongs to loop position (p - anchor) mod len, and the output at
// frame t reads position (t - anchor + outLatency) mod len. So what is heard lines up with what is played, and an
// overdub lands where it was played, whatever the latency.
//
// Each pass of recording is a layer kept on its own (unlimited undo and redo per track); a track plays the sum of its
// layers. Every recorded edge fades over about 2 ms, so the loop seam does not click.
//
// Tempo (optional): with a tempo set, the first recording can start after a count-in of clicks (it starts exactly on
// the next bar's downbeat), its length can be rounded to whole bars, and a metronome can click while recording and
// looping. The clicks go to the output only: the GP-5 does not send the computer's playback back, so they are never
// recorded.
export const TRACKS = 4;
const FADE = 96;
const MIN_LOOP_S = 0.25, MAX_LOOP_S = 600;
const mod = (a, n) => ((a % n) + n) % n;

export class LoopEngine {
  constructor(rate, channels = 2, tracks = TRACKS) {
    this.rate = rate; this.ch = channels; this.t = 0; this.inLat = 0; this.outLat = 0;
    this.len = 0; this.anchor = 0;
    this.first = null;                                  // the first loop while it is recorded: { track, start, data, count, clickFrom, countBeats }
    this.tracks = Array.from({ length: tracks }, () => this.emptyTrack());
    this.bpm = 0; this.beats = 4; this.countBars = 0; this.quantize = false; this.metro = false; this.clickGain = 0.3;
    this.clicks = []; this.taps = [];
  }
  setTempo({ bpm, beats, countBars, quantize, metro, clickGain } = {}) {
    if (bpm !== undefined) this.bpm = bpm ? Math.max(40, Math.min(240, Number(bpm))) : 0;
    if (beats !== undefined) this.beats = Math.max(1, Math.min(12, beats | 0));
    if (countBars !== undefined) this.countBars = Math.max(0, Math.min(4, countBars | 0));
    if (quantize !== undefined) this.quantize = !!quantize;
    if (metro !== undefined) this.metro = !!metro;
    if (clickGain !== undefined) this.clickGain = Math.max(0, Math.min(1, Number(clickGain)));
  }
  beatFrames() { return this.bpm ? Math.round(60 / this.bpm * this.rate) : 0; }
  /** Tap tempo: the average of the last taps (a pause over 2 s starts over). Returns the tempo, or 0 after one tap. */
  tap(at = this.t) {
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined && at - last > 2 * this.rate) this.taps = [];
    this.taps.push(at); if (this.taps.length > 5) this.taps.shift();
    if (this.taps.length < 2) return 0;
    const avg = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
    this.bpm = Math.max(40, Math.min(240, Math.round(60 * this.rate / avg)));
    return this.bpm;
  }
  emptyTrack() { return { layers: [], redo: [], mix: null, writer: null, tails: [], playing: false, muted: false, reversed: false, gain: 0, slow: false, peak: 0 }; }
  setLatency(inFrames, outFrames) { this.inLat = Math.max(0, Math.round(inFrames)); this.outLat = Math.max(0, Math.round(outFrames)); }

  // ---- what the page shows
  trackState(i) {
    const k = this.tracks[i];
    if (this.first?.track === i) return this.t < this.first.start ? 'count' : 'rec';
    if (k.writer) return k.writer.kind;
    if (!k.layers.length) return 'empty';
    return k.playing ? 'play' : 'stop';
  }
  snapshot() {
    const heard = this.len ? mod(this.t - this.anchor, this.len) / this.len : 0;
    return {
      len: this.len / this.rate, pos: heard, recording: this.first ? Math.max(0, this.t - this.inLat - this.first.start) / this.rate : 0,
      bpm: this.bpm, beats: this.beats, count: this.countNow(),
      tracks: this.tracks.map((k, i) => ({ state: this.trackState(i), layers: k.layers.length, redo: k.redo.length, muted: k.muted, reversed: k.reversed, peak: k.peak })),
    };
  }
  countNow() {                                         // during a count-in: { beat: 1.., of: beats in the count-in }
    const f = this.first, bf = this.beatFrames();
    if (!f || !f.countBeats || !bf || this.t >= f.start) return null;
    return { beat: Math.min(f.countBeats, Math.floor((this.t - f.clickFrom) / bf) + 1), of: f.countBeats, bar: this.beats };
  }
  anyPlaying() { return this.tracks.some(k => k.playing && k.layers.length); }

  // ---- commands (at: the frame of the footswitch press; the default is now)
  record(i, at = this.t) {                            // REC -> DUB -> PLAY on one footswitch, as most loopers do
    const k = this.tracks[i], s = this.trackState(i);
    if (s === 'count') { this.first = null; return; }   // a press during the count-in cancels it
    if (s === 'rec' || s === 'dub') { const end = this.close(i, at); if (s === 'rec' && this.len) this.openLayer(i, Math.max(at, end ?? at), 'dub'); return; }
    if (s === 'play') { this.openLayer(i, at, 'dub'); return; }
    if (s === 'stop') { this.play(i, at); return; }
    if (!this.len) {                                   // the first loop sets the length of every track
      if (this.first) return;
      const bf = this.beatFrames(), countBeats = this.countBars && bf ? this.countBars * this.beats : 0;
      // The clicks start now and are heard outLatency later; the recording starts on the beat after the last click.
      const start = countBeats ? at + this.outLat + countBeats * bf : at;
      this.first = { track: i, start, data: Array.from({ length: this.ch }, () => new Float32Array(this.rate * 4)), count: 0, clickFrom: at, countBeats };
      return;
    }
    if (!this.anyPlaying()) this.reanchor(at);
    k.playing = true; this.openLayer(i, at, 'rec');
  }
  openLayer(i, at, kind) {
    const k = this.tracks[i], layer = Array.from({ length: this.ch }, () => new Float32Array(this.len));
    k.layers.push(layer); k.redo = []; k.writer = { kind, layer, start: at, end: Infinity }; k.playing = true; k.slow = false;
  }
  close(i, at = this.t) {
    const k = this.tracks[i];
    if (this.first?.track === i) {
      const f = this.first, bf = this.beatFrames();
      let len = at - f.start;
      this.first = null;
      if (len < MIN_LOOP_S * this.rate) return;        // a slip of the foot (or a press during the count-in): nothing recorded
      if (this.quantize && bf) { const bar = bf * this.beats; len = Math.max(1, Math.round(len / bar)) * bar; }   // whole bars
      this.len = len; this.anchor = f.start;
      const layer = Array.from({ length: this.ch }, (_, c) => { const d = new Float32Array(len); d.set(f.data[c].subarray(0, Math.min(f.count, len))); return d; });
      const n = Math.min(f.count, len);                // fade in what is already there; the rest arrives as a tail
      for (let j = 0; j < Math.min(FADE, n); j++) for (let c = 0; c < this.ch; c++) layer[c][j] *= j / FADE;
      for (const kk of this.tracks) kk.mix = null;
      k.layers = [layer]; k.redo = []; k.playing = true; k.slow = false;
      k.tails.push({ kind: 'rec', layer, start: f.start, end: f.start + len, from: f.start + n });
      this.remix(i);
      return f.start + len;                            // when the loop really ends (later than the press if rounded up)
    }
    if (k.writer) {
      const w = k.writer; k.writer = null;
      if (at <= w.start) { k.layers.splice(k.layers.indexOf(w.layer), 1); this.remix(i); return; }   // opened and closed at once: no layer
      w.end = at; k.tails.push(w);
    }
  }
  reanchor(at) { this.anchor = at + this.outLat; }     // the loop starts over: position 0 is heard right after the press
  play(i, at = this.t) {
    const k = this.tracks[i];
    if (!k.layers.length) return;
    if (!this.anyPlaying()) this.reanchor(at);
    k.playing = true; k.slow = false;
  }
  stop(i, at = this.t) { const k = this.tracks[i]; if (k.writer || this.first?.track === i) this.close(i, at); k.playing = false; k.slow = false; }
  stopAll(at = this.t) { this.tracks.forEach((k, i) => { if (k.writer || this.first?.track === i) this.close(i, at); k.playing = false; k.slow = true; }); }
  playAll(at = this.t) { if (!this.anyPlaying()) this.reanchor(at); for (const k of this.tracks) if (k.layers.length) { k.playing = true; k.slow = false; } }
  /** Undo: a pass being recorded is dropped; otherwise the last layer goes to the redo list. */
  undo(i) {
    const k = this.tracks[i];
    if (this.first?.track === i) { this.first = null; return; }
    let layer;
    if (k.writer) { layer = k.writer.layer; k.writer = null; k.layers.splice(k.layers.indexOf(layer), 1); }
    else if (k.layers.length) { layer = k.layers.pop(); k.redo.push(layer); }
    else return;
    k.tails = k.tails.filter(w => w.layer !== layer);
    this.remix(i); this.forgetIfEmpty();
  }
  redo(i) {
    const k = this.tracks[i];
    if (!k.redo.length || k.writer) return;
    const wasEmpty = !k.layers.length;
    k.layers.push(k.redo.pop()); this.remix(i);
    if (wasEmpty) { if (!this.anyPlaying()) this.reanchor(this.t); k.playing = true; }   // a stopped track stays stopped
  }
  clear(i) {
    const keepMuted = this.tracks[i].muted;
    if (this.first?.track === i) this.first = null;
    this.tracks[i] = this.emptyTrack(); this.tracks[i].muted = keepMuted; this.forgetIfEmpty();
  }
  clearAll() { this.first = null; this.tracks = this.tracks.map(() => this.emptyTrack()); this.len = 0; }
  reverse(i) { this.tracks[i].reversed = !this.tracks[i].reversed; }
  mute(i) { this.tracks[i].muted = !this.tracks[i].muted; }
  forgetIfEmpty() {                                    // no layer anywhere: the next recording sets a new length
    if (this.first || this.tracks.some(k => k.layers.length || k.writer)) return;
    this.len = 0; for (const k of this.tracks) { k.redo = []; k.mix = null; k.playing = false; }
  }
  remix(i) {
    const k = this.tracks[i];
    k.mix = Array.from({ length: this.ch }, () => new Float32Array(this.len));
    for (const layer of k.layers) for (let c = 0; c < this.ch; c++) { const m = k.mix[c], d = layer[c]; for (let j = 0; j < this.len; j++) m[j] += d[j]; }
  }

  // ---- audio: input and output are arrays of channels (Float32Array), n frames each; output is overwritten
  process(input, output, n) {
    const ch = this.ch, inC = c => input[Math.min(c, input.length - 1)];
    for (const o of output) o.fill(0, 0, n);
    if (this.first && input.length) {
      const f = this.first;
      for (let s = 0; s < n; s++) {
        const p = this.t + s - this.inLat;
        if (p < f.start) continue;
        if (f.count >= MAX_LOOP_S * this.rate) break;
        if (f.count >= f.data[0].length) f.data = f.data.map(d => { const b = new Float32Array(d.length * 2); b.set(d); return b; });
        for (let c = 0; c < ch; c++) f.data[c][f.count] = inC(c)[s];
        f.count++;
      }
    }
    this.clickTick(output, n);
    if (!this.len) { this.t += n; return; }
    const len = this.len, step = 1 / (0.005 * this.rate), slow = 1 / (0.25 * this.rate);
    for (let i = 0; i < this.tracks.length; i++) {
      const k = this.tracks[i];
      if (!k.mix) this.remix(i);
      const writers = k.writer ? [k.writer, ...k.tails] : k.tails;
      if (writers.length && input.length) {
        for (const w of writers) {
          for (let s = 0; s < n; s++) {
            const p = this.t + s - this.inLat;
            if (p < w.start || p >= w.end || (w.from !== undefined && p < w.from)) continue;
            const g = Math.min(1, (p - w.start) / FADE, (w.end - p) / FADE), idx = mod(p - this.anchor, len);
            for (let c = 0; c < ch; c++) { const x = inC(c)[s] * g; w.layer[c][idx] += x; k.mix[c][idx] += x; }
          }
        }
        k.tails = k.tails.filter(w => this.t + n - this.inLat < w.end);
      }
      const target = k.playing && !k.muted ? 1 : 0;
      if (!k.mix || (k.gain === 0 && target === 0)) { k.peak = 0; continue; }
      let peak = 0;
      for (let s = 0; s < n; s++) {
        k.gain += Math.max(-(k.slow ? slow : step), Math.min(step, target - k.gain));
        let pos = mod(this.t + s - this.anchor + this.outLat, len);
        if (k.reversed) pos = len - 1 - pos;
        for (let c = 0; c < output.length; c++) {
          const v = k.mix[Math.min(c, ch - 1)][pos] * k.gain;
          output[c][s] += v; if (Math.abs(v) > peak) peak = Math.abs(v);
        }
      }
      k.peak = peak;
    }
    this.t += n;
  }
  /** Count-in and metronome clicks, added to the output (beat 1 higher). Each click is timed to be heard on the beat. */
  clickTick(output, n) {
    const bf = this.beatFrames(), f = this.first;
    if (bf) for (let s = 0; s < n; s++) {
      const t = this.t + s; let k = -1;
      if (f && f.countBeats && t >= f.clickFrom && t < f.clickFrom + f.countBeats * bf) { if ((t - f.clickFrom) % bf === 0) k = ((t - f.clickFrom) / bf) % this.beats; }
      else if (this.metro && f && t + this.outLat >= f.start) { const p = t + this.outLat - f.start; if (p % bf === 0) k = (p / bf) % this.beats; }
      else if (this.metro && !f && this.len && this.anyPlaying()) { const p = mod(t + this.outLat - this.anchor, this.len); if (p % bf === 0) k = (p / bf) % this.beats; }
      if (k >= 0) this.clicks.push({ at: t, f: k === 0 ? 1760 : 1175 });
    }
    if (!this.clicks.length) return;
    const L = Math.round(0.03 * this.rate), tau = 0.006 * this.rate;
    for (const c of this.clicks) {
      for (let s = Math.max(0, c.at - this.t); s < n; s++) {
        const j = this.t + s - c.at; if (j >= L) break;
        const v = this.clickGain * Math.sin(2 * Math.PI * c.f * j / this.rate) * Math.exp(-j / tau);
        for (const o of output) o[s] += v;
      }
    }
    this.clicks = this.clicks.filter(c => this.t + n - c.at < L);
  }
}

// ---- footswitch gestures for the looper, decided on the page: the press acts at once (no wait for a double press);
// a second press within 0.4 s or a 2-second hold first takes back what the press did, then does its own action.
export const DOUBLE_MS = 400, HOLD_MS = 2000;
export class FootGestures {
  /** actions: { press(sw) -> undo function or null, double(sw), hold(sw) }; now() in ms. */
  constructor(actions, now = () => Date.now()) { this.actions = actions; this.now = now; this.last = []; }
  press(sw) {
    const t = this.now(), prev = this.last[sw];
    if (prev && !prev.used && t - prev.t <= DOUBLE_MS) {
      prev.used = true; prev.down = true; prev.undo?.(); this.actions.double(sw); return 'double';
    }
    this.last[sw] = { t, down: true, used: false, undo: this.actions.press(sw) };
    return 'press';
  }
  release(sw) { const p = this.last[sw]; if (p) p.down = false; }
  tick() {
    const t = this.now();
    this.last.forEach((p, sw) => {
      if (p && p.down && !p.used && t - p.t >= HOLD_MS) { p.used = true; p.undo?.(); this.actions.hold(sw); }
    });
  }
}

// ---- the looper's footswitch map (Loop mode), on the engine's own clock:
//   A  press: record -> overdub -> play      double: stop the track       hold: undo (stopped: clear the track)
//   B  press: previous track                 double: stop all / play all  hold: redo
//   C  press: next track                     double: reverse the track    hold: clear the track
//   D  press: tap tempo (no loop yet) / mute  double: clear all (stopped)  hold: tuner on the GP-5 (event)
export const FOOT_MAP = [
  ['Record / overdub / play', 'Stop the track', 'Undo (stopped: clear the track)'],
  ['Previous track', 'Stop all / play all', 'Redo'],
  ['Next track', 'Reverse the track', 'Clear the track'],
  ['Tap tempo (before the first loop), then mute the track', 'Clear all (when stopped)', 'Tuner on the GP-5'],
];
export class LoopController {
  constructor(engine, onevent = () => {}) {
    this.e = engine; this.sel = 0; this.onevent = onevent;
    const e = engine, sel = () => this.sel, n = engine.tracks.length;
    this.gestures = new FootGestures({
      press: sw => {
        const i = sel();
        if (sw === 0) {
          const before = e.trackState(i); e.record(i); const after = e.trackState(i);
          if (before === 'stop' && after === 'play') return () => e.stop(i);
          if ((after === 'rec' || after === 'dub' || after === 'count') && before !== after) return () => e.undo(i);
          return null;
        }
        if (sw === 1) { this.sel = (i + n - 1) % n; return () => { this.sel = i; }; }
        if (sw === 2) { this.sel = (i + 1) % n; return () => { this.sel = i; }; }
        if (sw === 3) {
          if (!e.len && !e.first) { e.tap(); this.onevent('bpm'); return null; }   // no loop yet: tap the tempo
          e.mute(i); return () => e.mute(i);
        }
        return null;
      },
      double: sw => {
        const i = sel();
        if (sw === 0) e.stop(i);
        if (sw === 1) { if (e.anyPlaying()) e.stopAll(); else e.playAll(); }
        if (sw === 2) e.reverse(i);
        if (sw === 3 && !e.len && !e.first) { e.tap(); this.onevent('bpm'); return; }   // fast taps are taps, not a double
        if (sw === 3 && !e.anyPlaying() && !e.first && !e.tracks.some(k => k.writer)) e.clearAll();
      },
      hold: sw => {
        const i = sel(), s = e.trackState(i);
        if (sw === 0) { if (s === 'stop' || s === 'empty') e.clear(i); else e.undo(i); }
        if (sw === 1) e.redo(i);
        if (sw === 2) e.clear(i);
        if (sw === 3) this.onevent('tuner');
      },
    }, () => engine.t / engine.rate * 1000);
  }
  press(sw) { return this.gestures.press(sw); }
  release(sw) { this.gestures.release(sw); }
  tick() { this.gestures.tick(); }
}
