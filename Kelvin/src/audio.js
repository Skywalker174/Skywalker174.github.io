// audio.js - tiny synth, no sound files
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.music = null;
  }

  // browsers only allow audio after a click / key
  unlock() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.5;
      this.out.connect(this.ctx.destination);
      this._ambience();
    } catch (e) { this.ctx = null; }
  }

  setMuted(m) {
    this.muted = m;
    if (this.out) this.out.gain.value = m ? 0 : 0.5;
  }

  _tone(type, f0, f1, dur, vol = 0.2, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noise(dur, vol = 0.2, freq = 800, q = 1, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(this.out);
    s.start(t);
  }

  // low drone + slow wind, very quiet
  _ambience() {
    const c = this.ctx;
    const g = c.createGain(); g.gain.value = 0.05; g.connect(this.out);
    for (const f of [55, 82.4, 110.2]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.08;
      const lg = c.createGain(); lg.gain.value = 0.4;
      const og = c.createGain(); og.gain.value = 0.5;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(g);
      o.start(); lfo.start();
    }
  }

  play(e, elem) {
    if (!this.ctx || this.muted) return;
    switch (e) {
      case 'jump': elem === 0 ? this._tone('triangle', 260, 520, 0.12, 0.12) : this._tone('sine', 420, 760, 0.12, 0.12); break;
      case 'land': this._noise(0.08, 0.12, 300, 0.8); break;
      case 'spark': this._tone('sine', 880, 880, 0.18, 0.15); this._tone('sine', 1320, 1320, 0.3, 0.12, 0.07); break;
      case 'power': elem === 0 ? this._noise(0.35, 0.25, 260, 0.7) : this._noise(0.35, 0.18, 4200, 2); break;
      case 'splash': this._noise(0.25, 0.2, 900, 0.8); break;
      case 'plate': this._tone('square', 180, 120, 0.08, 0.06); break;
      case 'lever': this._noise(0.06, 0.2, 1500, 4); this._tone('square', 140, 90, 0.1, 0.05); break;
      case 'death': this._noise(0.6, 0.35, 600, 0.6); this._tone('sawtooth', 300, 40, 0.7, 0.12); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this._tone('triangle', f, f, 0.35, 0.12, i * 0.11)); break;
      case 'click': this._tone('sine', 600, 500, 0.05, 0.06); break;
    }
  }
}
