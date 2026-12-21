import type { Sound } from './audio';

/**
 * The sounds of the toys' secrets (src/secrets3d.ts). Recordings named `secret-*` are made by tools/sfx/secrets.py; the
 * rest reuse the game's recordings at other pitches (the duck's song is its own quack) or are short made-up tones. Every
 * sound goes through the effects fader, so the sound settings apply.
 */
export class SecretSounds {
  constructor(private sound: Sound) {}

  private get fx() { return this.sound.fx(); }

  /** Notes from a recording: `notes` are [semitones from its own pitch, beat]; one beat is `beat` seconds. */
  private melody(name: string, notes: [number, number][], beat: number, vol = 1, wave: OscillatorType = 'triangle', base = 440) {
    const fx = this.fx; if (!fx) return;
    const t0 = fx.ctx.currentTime + 0.05;
    for (const [st, b] of notes) {
      const rate = Math.pow(2, st / 12);
      if (!fx.rec(name, { at: t0 + b * beat, rate, exact: true, vol })) fx.tone(wave, base * rate, base * rate * 0.97, 0.12 * vol, beat * 0.9, 0.05 + b * beat);
    }
  }

  /** The duck's song: the first two lines of "Row, Row, Row Your Boat", sung in quacks. */
  duckSong() {
    this.melody('quack', [[0, 0], [0, 1], [0, 2], [2, 2.67], [4, 3], [4, 4], [2, 4.67], [4, 5], [5, 5.67], [7, 6]], 0.3, 0.8, 'sawtooth', 330);
  }

  /** A cow, far up in the wind. */
  moo() { const fx = this.fx; if (!fx) return; if (!fx.rec('secret-moo', { vol: 0.9 })) { fx.tone('sawtooth', 150, 120, 0.12, 1.1); fx.tone('sawtooth', 300, 240, 0.04, 1.1); } }

  /** A small crowd clapping and cheering. */
  applause() { const fx = this.fx; if (!fx) return; if (!fx.rec('secret-applause')) this.noiseBurst(1.6, 2500, 0.08); }

  /** A camera's flash and shutter. */
  shutter() { const fx = this.fx; if (!fx) return; if (!fx.rec('secret-shutter')) { this.noiseBurst(0.05, 4000, 0.2); this.noiseBurst(0.05, 3000, 0.15, 0.09); } }

  /** The troll's little "heh". */
  troll() { const fx = this.fx; if (!fx) return; if (!fx.rec('secret-troll', { rate: 0.85 })) { fx.tone('sawtooth', 120, 90, 0.12, 0.18); fx.tone('sawtooth', 110, 80, 0.1, 0.2, 0.22); } }

  /** A fly buzzing about for `secs`. */
  buzz(secs = 2) { const fx = this.fx; if (!fx) return; if (!fx.rec('secret-buzz', { rate: 1.6, dur: secs, fadeIn: 0.2, fadeOut: 0.3, loop: true })) fx.tone('sawtooth', 220, 240, 0.02, secs); }

  /** The frog's tongue: a quick wet flick, and a gulp. */
  tongue() {
    const fx = this.fx; if (!fx) return;
    fx.tone('sine', 300, 1400, 0.12, 0.08);
    if (!fx.rec('plop', { at: fx.ctx.currentTime + 0.18, rate: 0.7 })) fx.tone('sine', 400, 150, 0.15, 0.15, 0.18);
  }

  /** The claw's lucky grab: a prize bell and a happy run of notes. */
  lucky() {
    const fx = this.fx; if (!fx) return;
    fx.rec('ding') || fx.tone('sine', 1568, 1560, 0.2, 0.8);
    [784, 988, 1175, 1568].forEach((f, i) => fx.tone('square', f, f, 0.05, 0.12, 0.15 + i * 0.08));
  }

  /** Pinball's EXTRA BALL: the knocker's bang and a rising run of bleeps. */
  extraBall() {
    const fx = this.fx; if (!fx) return;
    fx.rec('clunk', { vol: 1.4 }) || fx.tone('square', 90, 60, 0.3, 0.15);
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => fx.tone('square', f, f, 0.07, 0.09, 0.12 + i * 0.07));
  }

  /** A new high score on the pinball table. */
  highScore() { const fx = this.fx; if (!fx) return; [1047, 1319, 1568, 2093].forEach((f, i) => fx.tone('triangle', f, f, 0.1, 0.18, i * 0.1)); }

  /** The dominoes' word: a little ta-da. */
  tada() { const fx = this.fx; if (!fx) return; fx.tone('triangle', 784, 784, 0.12, 0.14); fx.tone('triangle', 1047, 1047, 0.16, 0.6, 0.16); fx.tone('sine', 1568, 1568, 0.05, 0.6, 0.16); }

  /** The judges popping up. */
  popUp() { const fx = this.fx; if (!fx) return; fx.tone('sine', 500, 900, 0.08, 0.08); fx.tone('sine', 600, 1000, 0.08, 0.08, 0.1); fx.tone('sine', 700, 1100, 0.08, 0.08, 0.2); }

  /** A different head out of the jack-in-the-box: Marblebot's laugh, a weasel's squeak, or a creature's grumble. */
  surprise(kind: 'bot' | 'weasel' | 'creature') {
    const fx = this.fx; if (!fx) return;
    if (kind === 'bot') [1180, 1320, 1180, 1480].forEach((f, i) => fx.tone('sine', f, f, 0.07, 0.07, i * 0.085));
    else if (kind === 'weasel') { if (!fx.rec('squeak', { rate: 1.4 })) fx.tone('triangle', 1400, 2200, 0.1, 0.2); }
    else { fx.tone('sawtooth', 110, 70, 0.14, 0.5); fx.tone('sawtooth', 165, 100, 0.05, 0.5); }
  }

  /** The ghost train's whistle: two soft notes sliding down, wavering. */
  ghostWhistle() {
    const fx = this.fx; if (!fx) return;
    const t = fx.ctx.currentTime;
    for (const [f, d] of [[880, 0], [698, 0.9]] as const) {
      const o = fx.ctx.createOscillator(), lfo = fx.ctx.createOscillator(), depth = fx.ctx.createGain(), g = fx.ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + d + 1.2);
      lfo.frequency.value = 5; depth.gain.value = f * 0.02; lfo.connect(depth).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.07, t + d + 0.25); g.gain.exponentialRampToValueAtTime(0.0005, t + d + 1.3);
      o.connect(g).connect(fx.out); o.start(t + d); lfo.start(t + d); o.stop(t + d + 1.35); lfo.stop(t + d + 1.35);
    }
  }

  // ---- Batch 2: the rest of the toys.
  private r(name: string, o: Parameters<NonNullable<ReturnType<Sound['fx']>>['rec']>[1] = {}) { return this.fx?.rec(name, o) ?? false; }
  private later(secs: number) { return (this.fx?.ctx.currentTime ?? 0) + secs; }
  /** A sad trombone: wah, wah, wah, waaah. */
  soClose() { const fx = this.fx; if (!fx) return; [[392, 0], [370, 0.32], [349, 0.64]].forEach(([f, d]) => fx.tone('sawtooth', f, f * 0.98, 0.06, 0.3, d)); fx.tone('sawtooth', 330, 300, 0.07, 1.0, 0.96); }
  /** An arcade machine taking a coin: the coin, then a bright little tune. */
  coinJingle() { const fx = this.fx; if (!fx) return; this.r('coin') || fx.tone('square', 1300, 1300, 0.06, 0.1); [659, 784, 1047, 784, 1047, 1319].forEach((f, i) => fx.tone('square', f, f, 0.045, 0.1, 0.18 + i * 0.09)); }
  clunk() { this.r('clunk', { rate: 1.3 }) || this.fx?.tone('square', 120, 70, 0.2, 0.12); }
  pop() { this.r('pop') || this.fx?.tone('sine', 900, 200, 0.15, 0.08); }
  fanfare() { const fx = this.fx; if (!fx) return; if (!this.r('secret-fanfare')) [523, 659, 784, 1047].forEach((f, i) => fx.tone('square', f, f, 0.06, i === 3 ? 0.6 : 0.14, i * 0.15)); }
  plunger(times = 3) { for (let k = 0; k < times; k++) this.r('secret-plunger', { at: this.later(k * 0.45), rate: 1 + 0.05 * k }) || this.fx?.tone('sine', 200, 90, 0.15, 0.15, k * 0.45); }
  creak() { this.r('squeak', { rate: 0.55, vol: 0.6 }) || this.fx?.tone('sawtooth', 300, 200, 0.04, 0.4); }
  /** A quick fill round the kit and a crash. */
  drumSolo() {
    const fx = this.fx; if (!fx) return;
    const hits = ['drum-snare', 'drum-snare', 'drum-high', 'drum-high', 'drum-snare', 'drum-floor', 'drum-floor', 'drum-snare'];
    hits.forEach((h, i) => this.r(h, { at: this.later(i * 0.09), vol: 0.8 + 0.03 * i }) || fx.tone('triangle', 200 - i * 10, 80, 0.15, 0.08, i * 0.09));
    this.r('drum-crash', { at: this.later(hits.length * 0.09) }) || this.noiseBurst(0.8, 6000, 0.1, hits.length * 0.09);
  }
  rimshot() { if (!this.r('secret-rimshot')) { this.r('drum-snare'); this.r('drum-snare', { at: this.later(0.18) }); this.r('drum-crash', { at: this.later(0.45), vol: 0.7 }); } }
  /** Frogs out in the grass answering. */
  frogChorus() { [[0.8, 0.5], [1.2, 0.9], [0.95, 1.3], [1.35, 1.6]].forEach(([rate, d]) => this.r('croak', { at: this.later(d), rate, vol: 0.3 }) || this.fx?.tone('square', 150 * rate, 110 * rate, 0.03, 0.2, d)); }
  burp() { this.r('secret-burp') || this.fx?.tone('sawtooth', 90, 60, 0.2, 0.6); }
  /** A boing at a sixth of the gravity: low and slow. */
  moonBoing() { this.r('boing', { rate: 0.45, vol: 0.9 }) || this.fx?.tone('sine', 140, 90, 0.2, 1.2); }
  boom() { this.r('boom', { vol: 1.2 }) || this.noiseBurst(1.2, 120, 0.3); }
  sprinkles() { const fx = this.fx; if (!fx) return; for (let k = 0; k < 8; k++) fx.tone('sine', 1800 + 400 * ((k * 7) % 5), 2400, 0.03, 0.12, k * 0.06); }
  smokeRing() { this.r('whoosh', { rate: 0.7, vol: 0.5 }) || this.noiseBurst(0.6, 500, 0.05); }
  /** "Hello", down a well: one ping and its echoes, fainter and darker each time. */
  echo() { const fx = this.fx; if (!fx) return; for (let k = 0; k < 5; k++) fx.tone('sine', 880 - k * 25, 860 - k * 25, 0.14 * Math.pow(0.55, k), 0.35, k * 0.32); this.r('plop', { rate: 0.6, at: this.later(0.05), vol: 0.5 }); }
  /** A marble stretched like spaghetti, and snapping back. */
  stretch() { const fx = this.fx; if (!fx) return; fx.tone('sine', 200, 1400, 0.1, 0.35); this.r('pop', { at: this.later(0.4) }) || fx.tone('sine', 900, 200, 0.15, 0.08, 0.4); }
  slurp() { this.r('warp', { rate: 1.4, vol: 0.7 }) || this.fx?.tone('sine', 900, 80, 0.12, 0.6); }
  shimmer() { const fx = this.fx; if (!fx) return; [1319, 1568, 1976, 2637].forEach((f, i) => fx.tone('sine', f, f * 1.01, 0.025, 0.8, i * 0.12)); }
  dinnerBell() { this.r('secret-bell') || [0, 0.25, 0.5].forEach(d => this.fx?.tone('sine', 1760, 1750, 0.12, 0.4, d)); }
  honk(times = 2) { for (let k = 0; k < times; k++) this.r('secret-honk', { at: this.later(k * 0.4), rate: k % 2 ? 0.92 : 1 }) || this.fx?.tone('square', 420, 410, 0.06, 0.25, k * 0.4); }
  /** A crossing guard's whistle: two short blasts. */
  guardWhistle() { const fx = this.fx; if (!fx) return; [0, 0.3].forEach(d => { fx.tone('square', 2900, 2950, 0.04, 0.18, d); fx.tone('sine', 2800, 2850, 0.05, 0.18, d); }); }
  /** Pinball TILT: a flat buzzer. */
  tilt() { const fx = this.fx; if (!fx) return; fx.tone('square', 110, 108, 0.12, 0.9); fx.tone('sawtooth', 55, 54, 0.08, 0.9); }
  giggle() { this.r('secret-giggle', { vol: 0.8 }) || [0, 0.1, 0.2].forEach(d => this.fx?.tone('sine', 900, 1200, 0.05, 0.08, d)); }
  rainbow() { const fx = this.fx; if (!fx) return; [523, 587, 659, 698, 784, 880, 988, 1047].forEach((f, i) => fx.tone('triangle', f, f, 0.05, 0.25, i * 0.08)); }
  musicBox() { this.r('secret-musicbox') || this.melody('ding', [[0, 0], [4, 1], [7, 2], [12, 3], [7, 4], [4, 5], [0, 6]], 0.45, 0.4, 'sine', 1047); }
  alien() { const fx = this.fx; if (!fx) return; [0, 0.15, 0.3].forEach((d, i) => fx.tone('sine', 600 + i * 300, 1400 - i * 200, 0.05, 0.14, d)); }
  huzzah() { this.r('secret-cheer') || this.noiseBurst(1.5, 1500, 0.08); }
  splat() { this.r('slap', { rate: 0.7 }) || this.fx?.tone('sine', 200, 60, 0.2, 0.15); }
  cymbal() { this.r('drum-crash', { vol: 1.2 }) || this.noiseBurst(1.2, 7000, 0.12); }
  yodel() { this.r('secret-yodel', { vol: 0.8 }) || this.melody('quack', [[0, 0], [7, 0.5], [0, 1], [7, 1.5], [12, 2]], 0.25, 0.5, 'triangle', 440); }
  nibble() { for (let k = 0; k < 5; k++) this.r('tick', { at: this.later(k * 0.12), rate: 1.6, vol: 0.5 }) || this.fx?.tone('square', 3000, 2800, 0.02, 0.03, k * 0.12); }
  squeak() { this.r('squeak', { rate: 1.5, vol: 0.7 }) || this.fx?.tone('triangle', 1400, 2200, 0.08, 0.15); }
  /** The Ferris wheel's waltz up (or back down to) `semis` semitones. */
  waltzLift(semis: number) { this.sound.waltzLift(semis); }
  zzz() { const fx = this.fx; if (!fx) return; fx.tone('sine', 180, 150, 0.03, 1.2); }

  // ---- Batches 3 to 5: track, thrills, coaster, two pieces together, the clock.
  bugle() { this.r('secret-bugle', { vol: 0.8 }) || this.melody('ding', [[0, 0], [5, 1], [9, 2], [12, 3], [9, 4.5], [12, 5]], 0.18, 0.5, 'square', 392); }
  sizzle() { this.noiseBurst(1.2, 5000, 0.05); this.r('hiss', { vol: 0.5 }); }
  dizzy() { const fx = this.fx; if (!fx) return; [0, 0.18, 0.36].forEach((d, i) => fx.tone('sine', 1400 - i * 150, 900 - i * 150, 0.05, 0.16, d)); }
  tap() { this.r('tick', { rate: 0.8, vol: 0.7 }) || this.fx?.tone('square', 1800, 1500, 0.05, 0.04); }
  wheee() { this.r('scream', { rate: 1.25, vol: 0.6 }) || this.fx?.tone('sine', 600, 1400, 0.06, 0.8); }
  ooh() { this.r('ooh', { vol: 0.7 }) || this.fx?.tone('sine', 300, 260, 0.05, 0.9); }
  highFive() { this.r('slap', { rate: 1.3 }) || this.noiseBurst(0.08, 2000, 0.2); }
  slideWhistle() { this.r('secret-slide', { vol: 0.8 }) || this.fx?.tone('sine', 1800, 300, 0.06, 1.4); }
  hiccup() { this.r('secret-hiccup') || this.fx?.tone('sine', 500, 900, 0.1, 0.1); }
  whoosh() { this.r('whoosh', { rate: 1.2, vol: 0.6 }) || this.noiseBurst(0.5, 1200, 0.05); }
  howl() { this.r('secret-howl', { vol: 0.6 }) || this.fx?.tone('sine', 400, 600, 0.04, 2.5); }
  nervousQuack() { for (let k = 0; k < 3; k++) this.r('quack', { at: this.later(k * 0.12), rate: 1.4, vol: 0.7 }) || this.fx?.tone('sawtooth', 500, 450, 0.05, 0.08, k * 0.12); }
  noonBell() { for (let k = 0; k < 12; k++) this.r('bell', { at: this.later(k * 0.9), vol: 0.7 }) || this.fx?.tone('sine', 660, 655, 0.12, 0.8, k * 0.9); }
  cheer() { this.r('secret-cheer') || this.noiseBurst(1.5, 1500, 0.08); }
  chirp() { this.r('secret-chirp') || [0, 0.12].forEach(d => this.fx?.tone('sine', 3000, 4200, 0.04, 0.08, d)); }
  steam() { this.r('secret-steam', { vol: 0.7 }) || this.noiseBurst(1.2, 3000, 0.05); }
  iceCream() { this.r('secret-icecream', { vol: 0.7 }) || this.melody('ding', [[0, 0], [2, 1], [4, 2], [0, 3], [4, 4], [7, 5]], 0.22, 0.4, 'triangle', 784); }
  carHonk() { this.honk(2); }
  moo2() { this.r('secret-moo', { rate: 1.15, vol: 0.6 }); }

  /** Band-passed noise for `secs` (a made-up stand-in until a recording loads). */
  private noiseBurst(secs: number, freq: number, vol: number, delay = 0) {
    const fx = this.fx; if (!fx || !fx.noise) return;
    const t = fx.ctx.currentTime + delay, src = fx.ctx.createBufferSource(), f = fx.ctx.createBiquadFilter(), g = fx.ctx.createGain();
    src.buffer = fx.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + secs * 0.7); g.gain.exponentialRampToValueAtTime(0.0005, t + secs);
    src.connect(f).connect(g).connect(fx.out); src.start(t); src.stop(t + secs + 0.05);
  }
}
