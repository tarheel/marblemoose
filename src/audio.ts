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

  /**
   * Call from every kind of touch, click and key press. Safari only lets sound start from some of
   * them (touchend and click, not pointerdown), and can pause it again ("interrupted"), so each one tries.
   */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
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
      // Older iPads only wake the sound once something has actually played inside the touch.
      const blip = ctx.createBufferSource(); blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); blip.connect(ctx.destination); blip.start(0);
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { this.ctx = null; }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  /** level 0..1: how much rolling is going on. */
  private windGain: GainNode | null = null;
  private windTone: BiquadFilterNode | null = null;
  /** A tornado's roar, 0..1: a low howl of wind that rises and swirls in pitch. Call every frame. */
  wind(level: number) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    if (!this.windGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      this.windTone = ctx.createBiquadFilter(); this.windTone.type = 'bandpass'; this.windTone.Q.value = 2.2; this.windTone.frequency.value = 300;
      const howl = ctx.createOscillator(), depth = ctx.createGain(); howl.frequency.value = 0.35; depth.gain.value = 140; howl.connect(depth).connect(this.windTone.frequency); howl.start();
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      src.connect(this.windTone).connect(this.windGain).connect(this.master); src.start();
    }
    const t = ctx.currentTime, l = Math.max(0, Math.min(1, level));
    this.windGain.gain.setTargetAtTime(0.5 * l, t, 0.3);
    this.windTone!.frequency.setTargetAtTime(240 + 260 * l, t, 0.3);
  }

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

  /** A trampoline: a springy boing that bends up in pitch, then wobbles. Each mat a little higher than the one before. */
  boing(which = 0, strength = 1) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, base = 150 * Math.pow(1.19, which), s = 0.25 + 0.5 * Math.max(0, Math.min(1, strength));
    const o = ctx.createOscillator(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 2.3, t + 0.12); o.frequency.exponentialRampToValueAtTime(base * 1.6, t + 0.5);
    wob.frequency.value = 11; depth.gain.setValueAtTime(base * 0.25, t); depth.gain.exponentialRampToValueAtTime(1, t + 0.5);
    wob.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.6); wob.start(t); wob.stop(t + 0.6);
    this.tone('sine', 90, 50, 0.3 * s, 0.1);
  }

  /** A bullfrog's croak: a low, buzzy sawtooth pulsed fast, falling a little. `which` varies the pitch hop to hop. */
  croak(which = 0) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, base = [92, 84, 100][which % 3], o = ctx.createOscillator(), g = ctx.createGain(), am = ctx.createOscillator(), amp = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 1.15, t); o.frequency.exponentialRampToValueAtTime(base * 0.85, t + 0.32);
    f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 6;
    am.frequency.value = 32; amp.gain.value = 0.5;                // the rattle in the throat
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.03); g.gain.setValueAtTime(0.5, t + 0.22); g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    am.connect(amp).connect(g.gain);
    o.connect(f).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.4); am.start(t); am.stop(t + 0.4);
  }

  /** A volcano rumbling: low filtered noise swelling for `secs`. */
  rumble(secs = 1.4) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.value = 120; f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + secs); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.3);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.35);
  }

  /** A volcano blowing: a deep boom and a hiss of steam. */
  erupt() {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sine', 110, 35, 0.9, 0.9);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'highpass'; f.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 1.25);
  }

  /** A pinball bumper: a bright two-note electric ding, pitched by which bumper it was. */
  bumper(which = 0) {
    const f = [880, 988, 1175, 1319, 1047, 1568][which % 6];
    this.tone('square', f, f, 0.08, 0.12); this.tone('sine', f * 1.5, f * 1.5, 0.12, 0.25, 0.05);
  }

  /** A domino knocked over: a short wooden click, rising along the row (`along` is 0 at the first, 1 at the last). */
  domino(along = 0) {
    const f = 520 * Math.pow(2, along * 1.5);
    this.tone('triangle', f * 1.5, f, 0.2, 0.05); this.burst('bandpass', f * 4, 0.12, 0.03, 2);
  }

  /** A holding gate dropping open: a heavy clunk, then two rising notes. */
  release() {
    this.tone('sine', 150, 60, 0.6, 0.16); this.burst('lowpass', 900, 0.35, 0.08);
    this.tone('triangle', 784, 784, 0.2, 0.14, 0.08); this.tone('triangle', 1175, 1175, 0.22, 0.35, 0.2);
  }

  /** The frog spitting: a wet burst of noise and a pop. */
  spit() {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.25); f.Q.value = 1.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 0.32);
    this.tone('sine', 420, 160, 0.35, 0.12);
  }

  /** A coin going into a slot: a bright clink, then a rattle down inside. */
  coin() {
    this.tone('sine', 3800, 3600, 0.18, 0.25); this.tone('sine', 5200, 5000, 0.1, 0.18);
    for (let k = 0; k < 3; k++) this.tone('triangle', 2400 - k * 300, 2000 - k * 300, 0.08, 0.06, 0.12 + k * 0.07);
  }

  /** The dial of a gumball machine turning: a run of ratchet clicks and a clunk at the end. */
  crank(seconds = 0.66) {
    for (let k = 0; k < 8; k++) { this.tone('square', 1100, 800, 0.06, 0.025, (k * seconds) / 8); this.tone('triangle', 2600, 2200, 0.05, 0.02, (k * seconds) / 8); }
    this.tone('sine', 160, 90, 0.35, 0.12, seconds);
  }

  /** A hamster: two quick high chirps. */
  squeak() { this.tone('sine', 2600, 3400, 0.12, 0.07); this.tone('sine', 2900, 3600, 0.1, 0.06, 0.1); }

  /** The start light: a beep for each red, a higher, longer one for green. */
  beep(go: boolean) { this.tone('square', go ? 1320 : 880, go ? 1320 : 880, 0.16, go ? 0.6 : 0.18); }

  /** The winner: a quick rising fanfare. */
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => { this.tone('triangle', f, f, 0.3, i === 3 ? 0.7 : 0.16, i * 0.13); this.tone('square', f * 2, f * 2, 0.05, i === 3 ? 0.6 : 0.12, i * 0.13); });
  }

  private chuffs = 0;
  /**
   * One beat of a steam engine: a soft whoosh of exhaust steam with a low thump under it. `speed`
   * 0..1 makes it louder; every other beat is a little stronger, as on a real engine.
   */
  chuff(speed: number) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const accent = this.chuffs++ % 2 === 0 ? 1.15 : 0.9, s = (0.3 + 0.4 * Math.max(0, Math.min(1, speed))) * accent;
    const t = ctx.currentTime, src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.32);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + 0.36);
    this.tone('sine', 110, 60, 0.22 * s, 0.14);
  }

  /**
   * A steam whistle: three pipes sounding a chord, with breath in it. Usually two blasts, sometimes
   * one or three, of differing lengths, so it never sounds quite the same twice. `voice` shifts the
   * pitch a little, so each engine has its own whistle.
   */
  whistle(voice = 0) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const r = Math.random(), blasts = r < 0.15 ? 1 : r < 0.85 ? 2 : 3, lengths = [0.3, 0.55, 0.9], shift = [1, 0.89, 1.12, 0.94][voice % 4];
    let t = ctx.currentTime;
    for (let b = 0; b < blasts; b++) {
      const len = lengths[Math.floor(Math.random() * lengths.length)];
      this.blast(t, len, shift);
      t += len + 0.16;
    }
  }

  private blast(t: number, len: number, shift: number) {
    const ctx = this.ctx!, out = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2400;
    out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.2, t + 0.06); out.gain.setValueAtTime(0.2, t + Math.max(0.07, len - 0.12)); out.gain.exponentialRampToValueAtTime(0.0005, t + len);
    lp.connect(out).connect(this.master!);
    for (const f of [523, 659, 784]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * shift * 0.95, t); o.frequency.exponentialRampToValueAtTime(f * shift, t + 0.08);
      const g = ctx.createGain(); g.gain.value = 0.33; o.connect(g).connect(lp); o.start(t); o.stop(t + len + 0.05);
    }
    const src = ctx.createBufferSource(); src.buffer = this.noise!; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900 * shift; bp.Q.value = 1.5;
    const ng = ctx.createGain(); ng.gain.value = 0.3; src.connect(bp).connect(ng).connect(out); src.start(t); src.stop(t + len + 0.05);
  }

  /** A marble hitting something. strength 0..1. */
  clack(strength: number) {
    const s = Math.max(0.05, Math.min(1, strength));
    this.burst('bandpass', 2600 + Math.random() * 1400, 0.35 * s, 0.035, 2);
    this.tone('sine', 1900 + Math.random() * 500, 1500, 0.12 * s, 0.03);
  }

  /** The drum kit, in the order a marble plays it: floor tom, snare, high tom, mid tom, hi-hat, crash. `strength` 0..1 is how hard the hit was. */
  drum(which: number, strength = 1) {
    const s = 0.35 + 0.65 * Math.max(0, Math.min(1, strength));
    switch (which) {
      case 0: this.tone('sine', 120, 55, 0.95 * s, 0.45); this.tone('triangle', 240, 110, 0.2 * s, 0.12); this.burst('lowpass', 400, 0.3 * s, 0.07); break;     // floor tom: deep and long
      case 1: this.burst('highpass', 1800, 0.6 * s, 0.2); this.burst('bandpass', 4500, 0.3 * s, 0.12, 1.5); this.tone('triangle', 260, 190, 0.45 * s, 0.08); break;   // snare: crack and rattle
      case 2: this.tone('sine', 280, 170, 0.8 * s, 0.2); this.tone('triangle', 560, 300, 0.12 * s, 0.06); this.burst('lowpass', 1200, 0.22 * s, 0.04); break;      // high tom
      case 3: this.tone('sine', 200, 115, 0.85 * s, 0.28); this.tone('triangle', 400, 220, 0.12 * s, 0.07); this.burst('lowpass', 1000, 0.24 * s, 0.05); break;     // mid tom
      case 4: this.burst('highpass', 8000, 0.5 * s, 0.06); this.burst('bandpass', 11000, 0.3 * s, 0.04, 2); this.tone('square', 6100, 6000, 0.03 * s, 0.04); break;   // hi-hat, closed: a short chick
      default: this.burst('highpass', 6500, 0.4 * s, 1.1); this.burst('bandpass', 9000, 0.25 * s, 0.6, 3); this.tone('square', 5200, 5100, 0.03 * s, 0.5);              // crash
    }
  }

  plop() { this.tone('sine', 520, 170, 0.35, 0.11); }

  /** The flush: water rushing round the bowl, then a gurgle as the drain opens (Toilet.SWIRL and DRAIN, on Earth). */
  flush(slow = 1) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, swirl = 2.4 * slow, all = (2.4 + 1.8) * slow, src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(1300, t); f.frequency.linearRampToValueAtTime(800, t + swirl); f.frequency.exponentialRampToValueAtTime(170, t + all);
    // A slow wobble in the rush, like water going round.
    const wob = ctx.createOscillator(), depth = ctx.createGain(); wob.frequency.value = 2.2; depth.gain.value = 250; wob.connect(depth).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.35); g.gain.setValueAtTime(0.6, t + swirl); g.gain.exponentialRampToValueAtTime(0.001, t + all + 0.2);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + all + 0.3); wob.start(t); wob.stop(t + all + 0.3);
    this.tone('sine', 95, 55, 0.35, 0.9, swirl + 0.1);          // the gurgle as the drain opens
    this.tone('sine', 130, 70, 0.25, 0.6, swirl + 0.8);
    this.tone('sine', 85, 50, 0.3, 0.7, all - 0.5);
  }

  /** A marble dropping into a bucket. */
  ding() { this.tone('triangle', 880, 875, 0.2, 0.3); }

  /** The feeder's drum turning a notch. */
  tick() { this.burst('bandpass', 1800, 0.18, 0.03, 4); this.tone('square', 300, 180, 0.05, 0.04); }

  /**
   * Call every frame. While `on`, the fairground tune plays; when it stops being wanted the tune
   * fades out and, a little later, stops. The next ride picks the tune up where it stopped.
   * `pace` speeds it up or slows it down (the wheel turns faster on heavier worlds).
   */
  music(on: boolean, dt: number, pace = 1) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    if (!this.musicGain) { this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0; this.musicGain.connect(this.master); }
    this.quietFor = on ? 0 : this.quietFor + dt;
    this.pace = Math.max(0.75, Math.min(1.3, pace));
    if (on && !this.musicOn) { this.musicOn = true; this.nextTime = ctx.currentTime + 0.08; }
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
