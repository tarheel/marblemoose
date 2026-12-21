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

  /** Band-passed noise for `secs` (a made-up stand-in until a recording loads). */
  private noiseBurst(secs: number, freq: number, vol: number, delay = 0) {
    const fx = this.fx; if (!fx || !fx.noise) return;
    const t = fx.ctx.currentTime + delay, src = fx.ctx.createBufferSource(), f = fx.ctx.createBiquadFilter(), g = fx.ctx.createGain();
    src.buffer = fx.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.setValueAtTime(vol, t + secs * 0.7); g.gain.exponentialRampToValueAtTime(0.0005, t + secs);
    src.connect(f).connect(g).connect(fx.out); src.start(t); src.stop(t + secs + 0.05);
  }
}
