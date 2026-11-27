// Looper page: a live looper that runs in this browser, with the GP-5 as its audio interface. The pedal's USB input
// brings the finished guitar sound (after Frost's effects) and the pedal mixes what the page plays into its outputs, so
// loops keep your tone and you play over them through the same amp. The footswitch controller switches between two
// modes with B+C pressed together: Effects (the presses go to the GP-5 as set on the Controller page) and Loop (they
// play the looper). Loops keep running in Effects mode, so you can change presets and come back to overdub.
// The GP-5 footswitch light shows the looper's state (CC 42 on channel 16) while Loop mode is on.
import { TRACKS, FOOT_MAP } from './looper_engine.js?v=1.9.1';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const STATE_LABEL = { empty: 'Empty', count: 'Count-in', rec: 'Recording', dub: 'Overdubbing', play: 'Playing', stop: 'Stopped' };
const LED_STATE = { count: 5, rec: 2, dub: 3, play: 4 };
const TEMPO_KEY = 'frost.looper.tempo';
const TEMPO_DEFAULT = { bpm: 100, beats: 4, countBars: 1, quantize: true, metro: false, clickGain: 0.3 };
const GP5 = /GP-5|Open FW|OpenGP5/i;
const OFFSET_KEY = 'frost.looper.offset';
const RING = 2 * Math.PI * 42;

export class LooperView {
  /** hooks: midiOut() -> MIDIOutput of the GP-5 or null, toast(text, kind), findController(), controllerReady() */
  constructor(root, hooks) {
    this.root = root; this.hooks = hooks; this.mode = 'effects';
    this.ctx = null; this.node = null; this.stream = null; this.state = null; this.ledSent = -1; this.lat = null;
    this.offset = Number(localStorage.getItem(OFFSET_KEY) || 0) || 0;
    try { this.tempo = { ...TEMPO_DEFAULT, ...JSON.parse(localStorage.getItem(TEMPO_KEY) || '{}') }; } catch { this.tempo = { ...TEMPO_DEFAULT }; }
    this.taps = [];
    this.build(); this.render();
    setInterval(() => this.keepLight(), 1000);
  }
  q(role) { return this.root.querySelector(`[data-role="${role}"]`); }
  build() {
    this.root.innerHTML = `
      <div class="lpbar">
        <button class="lpmode" type="button" data-role="mode" aria-live="polite"></button>
        <span class="lpstatus" data-role="status" role="status"></span>
        <span class="ctlgap"></span>
        <button class="btn ghost small" type="button" data-role="find">Find controller</button>
        <button class="btn primary small" type="button" data-role="audio">Start audio</button>
      </div>
      <div class="lpstage">
        <div class="lpmaster"><span data-role="length">—</span><span class="lpcount" data-role="count" aria-live="assertive"></span><div class="lpbeat"><div data-role="pos"></div></div></div>
        <div class="lptracks" data-role="tracks"></div>
        <div class="lpall">
          <button class="btn ghost small" type="button" data-cmd="playAll">Play all</button>
          <button class="btn ghost small" type="button" data-cmd="stopAll">Stop all</button>
          <button class="btn ghost small" type="button" data-cmd="clearAll">Clear all</button>
        </div>
      </div>
      <div class="lpside">
        <div class="lptabs" role="tablist" aria-label="Looper settings">
          <button type="button" role="tab" data-tab="tempo">Tempo</button><button type="button" role="tab" data-tab="audio">Audio</button><button type="button" role="tab" data-tab="feet">Footswitches</button>
        </div>
        <fieldset class="ctlpanel lptempo" data-panel="tempo"><legend>Tempo and count-in</legend>
          <div class="lptemporow">
            <label><span class="ctllabel">BPM</span><input type="number" min="40" max="240" step="1" data-role="bpm"></label>
            <button class="btn ghost small" type="button" data-role="tap">TAP</button>
            <label><span class="ctllabel">Time signature</span><select data-role="beats"><option value="4">4/4</option><option value="3">3/4</option><option value="6">6/8</option><option value="5">5/4</option><option value="7">7/8</option></select></label>
            <label><span class="ctllabel">Count-in</span><select data-role="countBars"><option value="0">Off</option><option value="1">1 bar</option><option value="2">2 bars</option></select></label>
          </div>
          <label class="lpcheck"><input type="checkbox" data-role="quantize"> Round the first loop to whole bars</label>
          <label class="lpcheck"><input type="checkbox" data-role="metro"> Metronome while recording and looping</label>
          <label><span class="ctllabel">Click volume</span><input type="range" min="0" max="1" step="0.05" data-role="clickGain"></label>
          <p class="ctlnote">The clicks are heard only in the GP-5 outputs: they are never recorded. Before the first loop, D taps the tempo.</p>
        </fieldset>
        <fieldset class="ctlpanel lpaudio" data-panel="audio"><legend>Audio</legend>
          <label><span class="ctllabel">GP-5 input (guitar)</span><select data-role="in"></select></label>
          <label><span class="ctllabel">GP-5 output (loops)</span><select data-role="out"></select></label>
          <label><span class="ctllabel">Timing correction</span><span class="lpoffset"><input type="range" min="-40" max="40" step="1" data-role="offset"><output data-role="offsetv"></output></span></label>
          <p class="ctlnote" data-role="latency"></p>
          <p class="ctlnote">Keep DIRECT MONITORING on (GLOBAL SETTINGS → AUDIO) so the guitar is heard while loops play. If overdubs land late, move the correction to the right.</p>
        </fieldset>
        <fieldset class="ctlpanel lpfeet" data-panel="feet"><legend>Footswitches in Loop mode</legend><div data-role="map"></div>
          <p class="ctlnote">B+C pressed together switch between Effects and Loop. In Effects mode the footswitches do what the Controller page set; loops keep playing.</p>
        </fieldset>
      </div>`;
    const tracks = this.q('tracks');
    for (let i = 0; i < TRACKS; i++) {
      const t = el('div', 'lptrack'); t.dataset.track = i;
      t.innerHTML = `<svg viewBox="0 0 100 100" class="lpring" aria-hidden="true"><circle cx="50" cy="50" r="42" class="lpringbg"/><circle cx="50" cy="50" r="42" class="lpringfg" data-ring/><text x="50" y="47" class="lpnum">${i + 1}</text><text x="50" y="64" class="lplayers" data-layers></text></svg>
        <div class="lptstate" data-tstate></div><div class="lpmeter"><div data-meter></div></div>
        <div class="lpbtns">
          <button class="btn small lprec" type="button" data-cmd="record">Rec / Dub</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="stop" title="Stop" aria-label="Stop">■</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="play" title="Play" aria-label="Play">▶</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="undo" title="Undo" aria-label="Undo">↶</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="redo" title="Redo" aria-label="Redo">↷</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="reverse" title="Reverse" aria-label="Reverse">⇄</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="mute" title="Mute" aria-label="Mute">🔇</button>
          <button class="btn ghost small lpicon" type="button" data-cmd="clear" title="Clear" aria-label="Clear">✕</button>
        </div>`;
      t.onclick = e => { const b = e.target.closest('[data-cmd]'); this.send(b ? { cmd: b.dataset.cmd, track: i } : { cmd: 'select', track: i }); if (b) this.send({ cmd: 'select', track: i }); };
      tracks.append(t);
    }
    this.root.querySelectorAll('.lpall [data-cmd]').forEach(b => { b.onclick = () => this.send({ cmd: b.dataset.cmd }); });
    const map = el('table', 'lpmap'), head = el('tr');
    for (const h of ['', 'Press', 'Double press', 'Hold 2 s']) head.append(el('th', '', h));
    map.append(head);
    FOOT_MAP.forEach((row, i) => { const tr = el('tr'); tr.append(el('th', '', 'ABCD'[i])); for (const c of row) tr.append(el('td', '', c)); map.append(tr); });
    this.q('map').append(map);
    this.q('mode').onclick = () => this.toggleMode();
    this.q('find').onclick = () => this.hooks.findController?.();
    this.q('audio').onclick = () => (this.ctx ? this.stopAudio() : this.startAudio());
    const off = this.q('offset'); off.value = this.offset;
    off.oninput = () => { this.offset = Number(off.value); localStorage.setItem(OFFSET_KEY, String(this.offset)); this.sendLatency(); this.render(); };
    this.q('in').onchange = this.q('out').onchange = () => { if (this.ctx) this.startAudio(); };
    const tempoField = (role, read) => { const f = this.q(role); f.onchange = () => { this.tempo[role] = read(f); this.saveTempo(); }; };
    tempoField('bpm', f => Math.max(40, Math.min(240, Math.round(Number(f.value) || 100))));
    tempoField('beats', f => Number(f.value)); tempoField('countBars', f => Number(f.value));
    tempoField('quantize', f => f.checked); tempoField('metro', f => f.checked); tempoField('clickGain', f => Number(f.value));
    this.q('clickGain').oninput = this.q('clickGain').onchange;
    this.q('tap').onclick = () => this.tapTempo();
    this.tab = localStorage.getItem('frost.looper.tab') || 'tempo';
    this.root.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { this.tab = b.dataset.tab; try { localStorage.setItem('frost.looper.tab', this.tab); } catch { /* private */ } this.showTab(); }; });
    this.showTab();
    this.showTempo();
  }

  /** The side panel shows one of its three parts at a time, so the page fits the window. */
  showTab() {
    this.root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === this.tab)));
    this.root.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('lpshown', p.dataset.panel === this.tab));
  }
  // ---- tempo: kept in this browser and sent to the engine
  showTempo() {
    const t = this.tempo;
    this.q('bpm').value = t.bpm; this.q('beats').value = String(t.beats); this.q('countBars').value = String(t.countBars);
    this.q('quantize').checked = t.quantize; this.q('metro').checked = t.metro; this.q('clickGain').value = t.clickGain;
  }
  saveTempo() { try { localStorage.setItem(TEMPO_KEY, JSON.stringify(this.tempo)); } catch { /* private mode */ } this.showTempo(); this.send({ cmd: 'tempo', ...this.tempo }); }
  tapTempo() {
    const now = performance.now(); if (this.taps.length && now - this.taps[this.taps.length - 1] > 2000) this.taps = [];
    this.taps.push(now); if (this.taps.length > 5) this.taps.shift();
    if (this.taps.length > 1) { this.tempo.bpm = Math.max(40, Math.min(240, Math.round(60000 * (this.taps.length - 1) / (now - this.taps[0])))); this.saveTempo(); }
  }

  // ---- modes: Effects (the GP-5 gets the presses) and Loop (the looper gets them)
  toggleMode() { this.setMode(this.mode === 'loop' ? 'effects' : 'loop'); }
  setMode(m) {
    this.mode = m; this.render(); this.keepLight(true);
    this.hooks.toast?.(m === 'loop' ? 'Loop mode: the footswitches play the looper.' : 'Effects mode: the footswitches go to the GP-5. Loops keep playing.');
  }
  press(sw) { if (!this.node) { this.hooks.toast?.('Start the audio on the Looper page first.', 'bad'); return; } this.send({ cmd: 'press', sw }); }
  release(sw) { this.send({ cmd: 'release', sw }); }

  // ---- audio: the GP-5 USB input in, the GP-5 USB output out, nothing monitored here (the pedal already plays the guitar)
  async devices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    const fill = (sel, kind) => {
      const list = all.filter(d => d.kind === kind), keep = sel.value;
      sel.replaceChildren(...list.map(d => new Option(d.label || d.deviceId, d.deviceId)));
      sel.value = keep && list.some(d => d.deviceId === keep) ? keep : (list.find(d => GP5.test(d.label))?.deviceId || list[0]?.deviceId || '');
    };
    fill(this.q('in'), 'audioinput'); fill(this.q('out'), 'audiooutput');
  }
  async startAudio() {
    try {
      await this.stopAudio(true);
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('This browser cannot run the looper. Use Chrome or Edge on a computer.');
      const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 };
      if (!this.q('in').value) { const s = await navigator.mediaDevices.getUserMedia({ audio: raw }); s.getTracks().forEach(t => t.stop()); await this.devices(); }
      const inId = this.q('in').value, outId = this.q('out').value;
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { ...raw, deviceId: inId ? { exact: inId } : undefined } });
      let ctx;
      try { ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 44100, sinkId: outId || '' }); }
      catch { ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 44100 }); if (outId && ctx.setSinkId) await ctx.setSinkId(outId); }
      await ctx.audioWorklet.addModule(new URL('./looper_worklet.js?v=1.9.1', import.meta.url));
      const node = new AudioWorkletNode(ctx, 'frost-looper', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
      node.port.onmessage = ({ data }) => {
        if (data.state) {
          this.state = data.state;
          if (data.state.bpm && data.state.bpm !== this.tempo.bpm) { this.tempo.bpm = data.state.bpm; try { localStorage.setItem(TEMPO_KEY, JSON.stringify(this.tempo)); } catch { /* private */ } this.showTempo(); }
          this.render(); this.keepLight();
        }
        if (data.event === 'tuner') this.pedal([3, 86, 0, 0]);
      };
      ctx.createMediaStreamSource(this.stream).connect(node); node.connect(ctx.destination);
      await ctx.resume();
      this.ctx = ctx; this.node = node;
      const inLabel = this.q('in').selectedOptions[0]?.textContent || '', outLabel = this.q('out').selectedOptions[0]?.textContent || '';
      this.warn = GP5.test(inLabel) && GP5.test(outLabel) ? '' : 'Choose the GP-5 for both input and output.';
      this.send({ cmd: 'tempo', ...this.tempo });
      this.sendLatency(); setTimeout(() => this.sendLatency(), 1000);   // Chrome reports the output latency once it runs
      this.render();
    } catch (e) { await this.stopAudio(true); this.hooks.toast?.(e.message || String(e), 'bad'); this.render(); }
  }
  async stopAudio(quiet) {
    const ctx = this.ctx; this.ctx = null; this.node = null; this.state = null;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    if (ctx) try { await ctx.close(); } catch { /* closed */ }
    if (!quiet) { this.keepLight(true); this.render(); }
  }
  sendLatency() {
    if (!this.ctx || !this.node) return;
    const rate = this.ctx.sampleRate, setting = this.stream?.getAudioTracks()[0]?.getSettings?.().latency;
    const outS = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
    const inS = (typeof setting === 'number' ? setting : 0.01) + (this.ctx.baseLatency || 0) + this.offset / 1000;
    this.lat = { in: inS * 1000, out: outS * 1000 };
    this.send({ cmd: 'latency', in: inS * rate, out: outS * rate }); this.render();
  }
  send(m) { this.node?.port.postMessage(m); }

  // ---- the GP-5: its light shows the looper in Loop mode; a footswitch action can be run on it (the tuner)
  keepLight(force) {
    const out = this.hooks.midiOut?.(); if (!out) return;
    let v = 0;
    if (this.mode === 'loop') {
      const has = st => this.state?.tracks.some(k => k.state === st);
      v = has('count') ? LED_STATE.count : has('rec') ? LED_STATE.rec : has('dub') ? LED_STATE.dub : has('play') ? LED_STATE.play : 1;
    }
    if (v === 0 && this.ledSent === 0 && !force) return;            // Effects mode: said once, the pedal shows its own light
    try { out.send([0xbf, 42, v]); this.ledSent = v; } catch { /* the pedal went away */ }
  }
  /** Run one action on the GP-5 as a footswitch the pedal does not have (n = 15) would: kind, a, b, c as on channel 16. */
  pedal(action) {
    const out = this.hooks.midiOut?.(); if (!out) return;
    const def = [...action, 0, 0, 0, 0, 0, 0, 0, 0];
    try { def.forEach((v, i) => out.send([0xbf, 16 + i, v])); out.send([0xbf, 28, 15]); out.send([0xbf, 29, 15]); } catch { /* gone */ }
  }

  // ---- drawing
  render() {
    const s = this.state, loop = this.mode === 'loop';
    const m = this.q('mode'); m.textContent = loop ? 'LOOP' : 'EFFECTS'; m.dataset.mode = this.mode;
    m.setAttribute('aria-label', loop ? 'Loop mode: switch to Effects' : 'Effects mode: switch to Loop');
    this.root.classList.toggle('lploop', loop);
    this.q('audio').textContent = this.ctx ? 'Stop audio' : 'Start audio';
    this.q('audio').className = 'btn small ' + (this.ctx ? 'ghost' : 'primary');
    const ready = this.hooks.controllerReady?.();
    this.q('find').hidden = !!ready;
    this.q('status').textContent = !this.ctx ? 'Audio off. Plug the GP-5 in by USB and choose Start audio.'
      : this.warn || (ready ? 'Ready. Press B+C together on the controller for Loop mode.' : 'Ready. Find the controller to play the looper with your feet, or use the buttons.');
    this.q('offsetv').textContent = `${this.offset > 0 ? '+' : ''}${this.offset} ms`;
    this.q('latency').textContent = this.lat ? `Measured delay: in ${this.lat.in.toFixed(1)} ms, out ${this.lat.out.toFixed(1)} ms.` : '';
    this.q('length').textContent = s?.count ? 'Count-in' : s?.len ? `Loop ${s.len.toFixed(2)} s` : s?.recording ? `Recording ${s.recording.toFixed(1)} s` : 'No loop yet';
    const c = this.q('count'); c.textContent = s?.count ? String(s.count.of - s.count.beat + 1) : ''; c.hidden = !s?.count;
    this.q('pos').style.width = `${((s?.pos || 0) * 100).toFixed(1)}%`;
    this.root.querySelectorAll('.lptrack').forEach((t, i) => {
      const k = s?.tracks[i] || { state: 'empty', layers: 0, redo: 0, muted: false, reversed: false, peak: 0 };
      t.dataset.state = k.state; t.classList.toggle('sel', (s?.sel ?? 0) === i); t.classList.toggle('muted', k.muted); t.classList.toggle('rev', k.reversed);
      const ring = t.querySelector('[data-ring]'), on = k.state !== 'empty' && s?.len;
      ring.style.strokeDasharray = `${RING}`; ring.style.strokeDashoffset = `${on ? RING * (1 - (s.pos || 0)) : RING}`;
      t.querySelector('[data-layers]').textContent = k.layers ? `${k.layers} ${k.layers === 1 ? 'layer' : 'layers'}` : '';
      t.querySelector('[data-tstate]').textContent = STATE_LABEL[k.state] + (k.muted ? ' · muted' : '') + (k.reversed ? ' · reverse' : '');
      t.querySelector('[data-meter]').style.width = `${Math.min(100, k.peak * 100).toFixed(0)}%`;
      t.querySelectorAll('[data-cmd]').forEach(b => { b.disabled = !this.ctx; });
    });
    this.root.querySelectorAll('.lpall [data-cmd]').forEach(b => { b.disabled = !this.ctx; });
  }
}
