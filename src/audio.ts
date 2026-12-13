/**
 * All sound is made on the spot with Web Audio: no sound files.
 * Browsers only let a page make sound after a touch, so nothing plays until unlock() has run.
 */

/**
 * A tune, written the way the white-elephant game writes its songs: each part is a string of
 * notes, "pitch/length", where length counts sixteenth notes; "r" is a rest; "+" joins notes
 * played together; an optional "@" gives loudness 0..1. So "E4/4 G4+C5/8 r/4".
 */
interface Song { bpm: number; parts: { voice: 'pipe' | 'chord' | 'bass'; vol: number; ev: string }[] }

/*
 * The Ferris wheel's tune: an original carousel waltz in C, three beats to the bar (twelve
 * sixteenths), twenty-four bars, written for this game. Oom in the bass, pah-pah in the chords.
 */
const bars = (...b: string[]) => b.join(' ');
const oom = (...roots: string[]) => roots.map(r => `${r}/4 r/8`).join(' ');
const pah = (...chords: string[]) => chords.map(c => `r/4 ${c}/3 r/1 ${c}/3 r/1`).join(' ');
const C = 'E4+G4', G7 = 'D4+F4', F = 'F4+A4', D7 = 'F#4+A4', G = 'D4+G4';
export const WALTZ: Song = {
  bpm: 168,
  parts: [
    { voice: 'pipe', vol: 0.5, ev: bars(
      'E5/4 G5/4 C6/4', 'C6/2 B5/2 A5/2 G5/2 E5/4', 'D5/4 F5/4 B5/4', 'B5/2 A5/2 G5/2 F5/2 D5/4',
      'F5/4 A5/4 G5/4', 'F5/2 E5/2 D5/2 B4/2 D5/4', 'E5/8 G5/4', 'C6/8 r/4',
      'A5/4 C6/4 F6/4', 'F6/2 E6/2 D6/2 C6/2 A5/4', 'G5/4 C6/4 E6/4', 'E6/2 D6/2 C6/2 G5/2 E5/4',
      'F#5/4 A5/4 D6/4', 'D6/2 C6/2 A5/2 F#5/2 A5/4', 'G5/8 B5/4', 'D6/4 B5/4 G5/4',
      'E5/4 G5/4 C6/4', 'C6/2 B5/2 A5/2 G5/2 E5/4', 'F5/4 A5/4 C6/4', 'D6/2 C6/2 A5/2 F5/2 A5/4',
      'G5/4 E6/4 C6/4', 'B5/2 D6/2 F6/2 D6/2 B5/4', 'C6/4 G5/4 E5/4', 'C6/8 r/4') },
    { voice: 'chord', vol: 0.22, ev: pah(C, C, G7, G7, G7, G7, C, C, F, F, C, C, D7, D7, G, G7, C, C, F, F, C, G7, C, C) },
    { voice: 'bass', vol: 0.5, ev: oom('C3', 'G2', 'G2', 'D3', 'G2', 'D3', 'C3', 'G2', 'F2', 'C3', 'C3', 'G2', 'D3', 'A2', 'G2', 'D3', 'C3', 'G2', 'F2', 'C3', 'C3', 'G2', 'C3', 'C3') },
  ],
};

interface Note { at: number; len: number; freqs: number[]; vel: number }

/** Turns a part's note string into notes with start times, counted in sixteenths. */
export function readPart(ev: string): { notes: Note[]; steps: number } {
  const SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, notes: Note[] = [];
  let at = 0;
  for (const word of ev.trim().split(/\s+/)) {
    const [what, rest = '4'] = word.split('/'), [len, vel = '1'] = rest.split('@');
    if (what !== 'r') {
      const freqs = what.split('+').map(name => {
        const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
        if (!m) throw new Error('Bad note: ' + name);
        const midi = 12 * (+m[3] + 1) + SEMIS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
        return 440 * 2 ** ((midi - 69) / 12);
      });
      notes.push({ at, len: +len, freqs, vel: +vel });
    }
    at += +len;
  }
  return { notes, steps: at };
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollTone: BiquadFilterNode | null = null;
  muted = false;
  private musicGain: GainNode | null = null;
  private tune = WALTZ.parts.map(p => ({ ...p, ...readPart(p.ev) }));
  private musicOn = false;
  private quietFor = 0;        // seconds since the music was last wanted
  private nextStep = 0;        // which sixteenth to schedule next
  private nextTime = 0;        // when it is due, on the audio clock
  private pace = 1;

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

  /** The drum kit, in the order a marble plays it: floor tom, snare, three toms going up, cymbal. `strength` 0..1 is how hard the hit was. */
  drum(which: number, strength = 1) {
    const s = 0.35 + 0.65 * Math.max(0, Math.min(1, strength));
    if (which === 0) { this.tone('sine', 150, 62, 0.9 * s, 0.32); this.burst('lowpass', 500, 0.3 * s, 0.06); }
    else if (which === 1) { this.burst('highpass', 1400, 0.55 * s, 0.17); this.tone('triangle', 230, 170, 0.4 * s, 0.1); }
    else if (which < 5) { const f = 150 + 45 * which; this.tone('sine', f, f / 2, 0.8 * s, 0.24); this.burst('lowpass', 900, 0.25 * s, 0.05); }
    else { this.burst('highpass', 6500, 0.4 * s, 0.9); this.burst('bandpass', 9000, 0.25 * s, 0.5, 3); this.tone('square', 5200, 5100, 0.03 * s, 0.4); }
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

  /** A marble dropping into a bucket. */
  ding() { this.tone('triangle', 880, 875, 0.2, 0.3); }

  /** The feeder's drum turning a notch. */
  tick() { this.burst('bandpass', 1800, 0.18, 0.03, 4); this.tone('square', 300, 180, 0.05, 0.04); }

  /**
   * Call every frame. While `on`, the fairground tune plays; when it stops being wanted the tune
   * fades out and, a little later, stops, so the next ride starts it from the top.
   * `pace` speeds it up or slows it down (the wheel turns faster on heavier worlds).
   */
  music(on: boolean, dt: number, pace = 1) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    if (!this.musicGain) { this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0; this.musicGain.connect(this.master); }
    this.quietFor = on ? 0 : this.quietFor + dt;
    this.pace = Math.max(0.75, Math.min(1.3, pace));
    if (on && !this.musicOn) { this.musicOn = true; this.nextStep = 0; this.nextTime = ctx.currentTime + 0.08; }
    if (!on && this.musicOn && this.quietFor > 2.5) this.musicOn = false;
    this.musicGain.gain.setTargetAtTime(on ? 0.5 : 0, ctx.currentTime, on ? 0.15 : 0.5);
    if (!this.musicOn) return;
    // Line up the notes a little ahead of time, so the beat does not depend on the frame rate.
    const step = 60 / (WALTZ.bpm * this.pace) / 4, total = this.tune[0].steps;
    if (this.nextTime < ctx.currentTime - 0.3) this.nextTime = ctx.currentTime + 0.05;       // the page was asleep: pick up from now
    while (this.nextTime < ctx.currentTime + 0.25) {
      const at = this.nextStep % total;
      for (const part of this.tune) for (const n of part.notes) if (n.at === at) for (const f of n.freqs) this.pipe(part.voice, f, this.nextTime, n.len * step, part.vol * n.vel);
      this.nextStep++; this.nextTime += step;
    }
  }

  /** One note of the fairground organ. */
  private pipe(voice: 'pipe' | 'chord' | 'bass', freq: number, t: number, len: number, vol: number) {
    const ctx = this.ctx; if (!ctx || !this.musicGain) return;
    const g = ctx.createGain(), hold = Math.max(0.05, len - 0.03);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + hold); g.gain.linearRampToValueAtTime(0.0001, t + hold + 0.04);
    g.connect(this.musicGain);
    // A pipe is mostly its own note with a little of the octave above; the tune's pipes are brighter and wobble slightly.
    const mix: [OscillatorType, number, number][] = voice === 'pipe' ? [['square', 1, 0.22], ['triangle', 2, 0.3], ['sine', 1, 0.5]] : voice === 'chord' ? [['triangle', 1, 0.8], ['sine', 2, 0.2]] : [['triangle', 1, 0.7], ['sine', 0.5, 0.5]];
    for (const [type, times, level] of mix) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = freq * times; og.gain.value = level;
      if (voice === 'pipe') { const wob = ctx.createOscillator(), depth = ctx.createGain(); wob.frequency.value = 5.5; depth.gain.value = freq * times * 0.004; wob.connect(depth).connect(o.frequency); wob.start(t); wob.stop(t + hold + 0.06); }
      o.connect(og).connect(g);
      o.start(t); o.stop(t + hold + 0.06);
    }
  }
}
