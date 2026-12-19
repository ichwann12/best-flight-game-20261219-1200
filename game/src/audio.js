// audio.js — procedural WebAudio: twin-engine drone that follows throttle,
// wind rush with airspeed, ring chimes, touchdown thump and warning beeps.
// Everything is synthesised; no audio files ship with the game.
export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }
  // Must be called from a user gesture at least once.
  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, plus prop beat tremolo.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    this.engineOsc = [];
    for (const detune of [-7, 5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = 62; osc.detune.value = detune;
      osc.connect(engineFilter); osc.start();
      this.engineOsc.push(osc);
    }
    const sub = ctx.createOscillator();
    sub.type = 'triangle'; sub.frequency.value = 31;
    sub.connect(engineFilter); sub.start();
    this.subOsc = sub;
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineFilter = engineFilter;

    // Wind: looped filtered noise, gain follows airspeed.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    noise.start();
  }
  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.8;
  }
  // Continuous update from flight state.
  update(throttle, speedKnots, airborne) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 58 + throttle * 74;
    for (const osc of this.engineOsc) osc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(340 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.015 + throttle * 0.075, t, 0.1);
    const wind = airborne ? Math.min(0.16, speedKnots / 1400) : Math.min(0.05, speedKnots / 3000);
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + speedKnots * 4.2, t, 0.15);
  }
  tone(freq, when, dur, type = 'sine', gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime + when);
    g.gain.linearRampToValueAtTime(gain, ctx.currentTime + when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + when + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + dur + 0.05);
  }
  ringChime(index) {
    const base = 660 + index * 55;
    this.tone(base, 0, 0.5, 'sine', 0.18);
    this.tone(base * 1.5, 0.07, 0.55, 'sine', 0.14);
    this.tone(base * 2, 0.14, 0.7, 'triangle', 0.1);
  }
  touchdownThump(quality) {
    this.tone(58, 0, 0.32, 'sine', 0.32);
    this.tone(92, 0.02, 0.2, 'triangle', 0.16);
    if (quality > 0.75) { this.tone(880, 0.12, 0.4); this.tone(1320, 0.22, 0.5); }
  }
  crashBoom() {
    this.tone(42, 0, 0.9, 'sawtooth', 0.3);
    this.tone(30, 0.05, 1.1, 'sine', 0.36);
  }
  stallBeep() { this.tone(1180, 0, 0.11, 'square', 0.05); }
  gearClunk() { this.tone(140, 0, 0.14, 'triangle', 0.14); this.tone(96, 0.09, 0.16, 'triangle', 0.12); }
  uiClick() { this.tone(740, 0, 0.08, 'triangle', 0.08); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.13, 0.55, 'triangle', 0.15));
  }
}
