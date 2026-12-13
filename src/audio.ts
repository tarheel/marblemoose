/**
 * All sound is made on the spot with Web Audio: no sound files.
 * Browsers only let a page make sound after a touch, so nothing plays until unlock() has run.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollTone: BiquadFilterNode | null = null;
  muted = false;

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const Ctx: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.6; this.master.connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // A rumble that runs all the time and is turned up and down with how fast marbles are rolling.
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      this.rollTone = ctx.createBiquadFilter(); this.rollTone.type = 'lowpass'; this.rollTone.frequency.value = 300;
      this.rollGain = ctx.createGain(); this.rollGain.gain.value = 0;
      src.connect(this.rollTone).connect(this.rollGain).connect(this.master);
      src.start();
    } catch { this.ctx = null; }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  /** level 0..1: how much rolling is going on. */
  roll(level: number) {
    if (!this.ctx || !this.rollGain || !this.rollTone) return;
    const t = this.ctx.currentTime, l = Math.max(0, Math.min(1, level));
    this.rollGain.gain.setTargetAtTime(0.1 * l, t, 0.08);
    this.rollTone.frequency.setTargetAtTime(220 + 700 * l, t, 0.08);
  }

  private burst(type: BiquadFilterType, freq: number, peak: number, decay: number, q = 1) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(), t = ctx.currentTime;
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + decay + 0.02);
  }

  private tone(type: OscillatorType, from: number, to: number, peak: number, decay: number, delay = 0) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + decay);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + decay + 0.02);
  }

  /** A marble hitting something. strength 0..1. */
  clack(strength: number) {
    const s = Math.max(0.05, Math.min(1, strength));
    this.burst('bandpass', 2600 + Math.random() * 1400, 0.35 * s, 0.035, 2);
    this.tone('sine', 1900 + Math.random() * 500, 1500, 0.12 * s, 0.03);
  }

  /** 0 floor tom, 1 snare, 2 high tom, 3 cymbal. */
  drum(which: number) {
    if (which === 0) { this.tone('sine', 150, 62, 0.9, 0.32); this.burst('lowpass', 500, 0.3, 0.06); }
    else if (which === 1) { this.burst('highpass', 1400, 0.55, 0.17); this.tone('triangle', 230, 170, 0.4, 0.1); }
    else if (which === 2) { this.tone('sine', 240, 120, 0.8, 0.24); this.burst('lowpass', 900, 0.25, 0.05); }
    else { this.burst('highpass', 6500, 0.4, 0.9); this.burst('bandpass', 9000, 0.25, 0.5, 3); this.tone('square', 5200, 5100, 0.03, 0.4); }
  }

  plop() { this.tone('sine', 520, 170, 0.35, 0.11); }

  flush() {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(180, t + 1.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 2);
    this.tone('sine', 95, 55, 0.35, 0.9, 0.9);                 // the gurgle at the end
    this.tone('sine', 130, 70, 0.25, 0.5, 1.4);
  }

  /** A bucket taking a marble (low note) or setting one down (high note). */
  ding(up: boolean) { this.tone('triangle', up ? 1320 : 880, up ? 1310 : 875, 0.25, 0.3); }
}
