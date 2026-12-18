/**
 * Instruments made by synthesis into sample buffers, in plain JavaScript (no sound files, no Web Audio
 * needed, so they can be checked under Node). A note is made once per pitch zone and played back with
 * a small change of speed, so each sounding note costs one buffer player instead of a bank of oscillators.
 *
 * Plucked strings use Karplus-Strong (a burst of noise round a delay line with a gentle low-pass in the
 * loop): nylon and steel guitar, a funk "chicken-scratch" mute, pizzicato strings, harp, upright and
 * finger bass, clavinet. Keys use additive synthesis (piano: stretched, beating partials that die at
 * different speeds, and a hammer knock) or FM (the electric piano's tine and bark). Mallets use their
 * bars' real overtone ratios. Drums are their own little recipes (see `drum`).
 */

/** Seeded random numbers, so every buffer (and every render) comes out the same each time. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** A made sound: mono samples at `sr`, recorded at pitch `f0` (Hz; 0 for unpitched). */
export interface Made { data: Float32Array; sr: number; f0: number }

/* ---------- Small filters for working on arrays ---------- */

/** A biquad (RBJ cookbook) run over `x` in place. */
export function biquad(x: Float32Array, sr: number, type: 'lp' | 'hp' | 'bp' | 'peak', f: number, q = 0.707, gainDb = 0) {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gainDb / 40);
  let b0 = 0, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i], y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0; x[i] = y0;
  }
  return x;
}

/** Scales `x` so its loudest sample is `to`. */
function norm(x: Float32Array, to = 0.9) {
  let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  if (p > 0) for (let i = 0; i < x.length; i++) x[i] *= to / p;
  return x;
}

/** Fades the last `secs` of `x` to silence, so a buffer never ends in a click. */
function tail(x: Float32Array, sr: number, secs = 0.05) {
  const n = Math.min(x.length, Math.round(secs * sr));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  return x;
}

/* ---------- Plucked strings ---------- */

interface Pluck {
  /** Seconds for the note to die by 60 dB at 110 Hz; higher notes die faster (see `fall`). */
  t60: number; fall?: number;
  /** 0..1: how bright the pluck is (the noise burst's low-pass). */
  bright: number;
  /** Where along the string it is plucked, 0..0.5 (nearer the bridge is thinner). */
  pos?: number;
  /** 0..1 in the loop: lower keeps more treble as the note rings. */
  damp?: number;
  dur: number;
  /** Mixes in a sine at the note's pitch (for the body of a bass). */
  sine?: number;
  /** Pulse instead of noise (a clavinet's hammer on the string). */
  pulse?: boolean;
}

/** Karplus-Strong. The loop has a whole number of samples; the pitch it gives is returned as `f0`, and playback speed fixes the rest. */
function pluck(f: number, sr: number, o: Pluck, seed: number): Made {
  const r = rng(seed), damp = o.damp ?? 0.5, N = Math.max(2, Math.round(sr / f - damp)), f0 = sr / (N + damp);
  const len = Math.round(o.dur * sr), out = new Float32Array(len), buf = new Float32Array(N);
  // The burst: noise (or a pulse), smoothed by how bright, with the pluck position's comb.
  const a = Math.min(0.98, Math.max(0.02, 1 - o.bright));
  let lp = 0;
  for (let i = 0; i < N; i++) {
    const raw = o.pulse ? (i < N * 0.3 ? 1 : -0.43) + (r() - 0.5) * 0.2 : r() * 2 - 1;
    lp = lp * a + raw * (1 - a); buf[i] = lp;
  }
  const P = Math.round((o.pos ?? 0.2) * N);
  if (P > 0) { const c = buf.slice(); for (let i = 0; i < N; i++) buf[i] = c[i] - 0.9 * c[(i - P + N) % N]; }
  let mean = 0; for (let i = 0; i < N; i++) mean += buf[i] / N;
  for (let i = 0; i < N; i++) buf[i] -= mean;
  const t60 = o.t60 * (110 / f0) ** (o.fall ?? 0.45), g = 0.001 ** (1 / (t60 * f0));
  let k = 0, prev = buf[N - 1];
  for (let i = 0; i < len; i++) {
    const cur = buf[k], y = g * ((1 - damp) * cur + damp * prev);
    out[i] = cur; prev = cur; buf[k] = y; k = (k + 1) % N;
  }
  if (o.sine) {
    const w = (2 * Math.PI * f0) / sr, d = 0.001 ** (1 / (t60 * 0.8 * sr));
    let e = o.sine;
    for (let i = 0; i < len; i++) { out[i] += e * Math.sin(w * i) * Math.min(1, i / (0.004 * sr)); e *= d; }
  }
  return { data: tail(out, sr), sr, f0 };
}

/* ---------- Additive and FM ---------- */

/** Sums sine partials `[ratio, amp, t60]` (each with its own decay) at `f`, plus a soft attack. */
function partials(f: number, sr: number, dur: number, ps: [number, number, number][], attack = 0.002) {
  const len = Math.round(dur * sr), out = new Float32Array(len);
  for (const [ratio, amp, t60] of ps) {
    const fr = f * ratio; if (fr > sr * 0.45 || amp <= 0) continue;
    const w = (2 * Math.PI * fr) / sr, cw = Math.cos(w), sw = Math.sin(w), d = 0.001 ** (1 / (t60 * sr));
    let re = 1, im = 0, e = amp;
    for (let i = 0; i < len; i++) { out[i] += im * e; const nr = re * cw - im * sw; im = re * sw + im * cw; re = nr; e *= d; }
  }
  const na = Math.max(1, Math.round(attack * sr));
  for (let i = 0; i < na && i < len; i++) out[i] *= i / na;
  return out;
}

/** Piano: stretched partials (inharmonicity), two slightly detuned strings on the low ones, a two-speed decay, a hammer knock. */
function piano(f: number, sr: number, vel: number, seed: number): Made {
  const r = rng(seed), B = 0.00012 * (f / 130) ** 1.3 + 0.00004, base = 9 * (130 / f) ** 0.55;
  const dur = Math.min(4, Math.max(1.2, base * 0.45)), K = Math.min(18, Math.floor((sr * 0.42) / f)), hard = 0.55 + vel * 0.9;
  const ps: [number, number, number][] = [];
  for (let k = 1; k <= K; k++) {
    const ratio = k * Math.sqrt(1 + B * k * k), amp = (1 / k ** 0.9) * Math.exp(-(k - 1) / (2.2 * hard)) * (k === 1 ? 0.8 : 1);
    const t60 = base / (1 + 0.35 * (k - 1));
    ps.push([ratio, amp * 0.65, t60], [ratio * (1 + 0.0006 * (r() - 0.3)), amp * 0.35, t60 * 0.5]);
  }
  const x = partials(f, sr, dur, ps, 0.0015);
  // The quick first drop, then the long ring (the "two-stage" piano decay).
  const q = 0.001 ** (1 / (0.6 * sr));
  for (let i = 0, e = 1; i < x.length; i++) { x[i] *= 0.55 + 0.45 * e; e *= q; }
  const knock = Math.round(0.012 * sr);
  for (let i = 0; i < knock; i++) x[i] += (r() * 2 - 1) * 0.08 * vel * (1 - i / knock);
  return { data: tail(norm(biquad(x, sr, 'lp', Math.min(12000, f * 14 * hard)), 0.8 * (0.5 + vel * 0.5)), sr), sr, f0: f };
}

/** A two-operator FM tone: a sine carrier at `f` whose phase is pushed by a modulator at `f * ratio`; the push (`index`) dies at `idxT`. */
function fm(f: number, sr: number, dur: number, ratio: number, index: number, idxT: number, t60: number, idxFloor = 0) {
  const len = Math.round(dur * sr), out = new Float32Array(len), wc = (2 * Math.PI * f) / sr, wm = wc * ratio;
  const dI = Math.exp(-1 / (idxT * sr)), dA = 0.001 ** (1 / (t60 * sr));
  let I = index, A = 1;
  for (let i = 0; i < len; i++) { out[i] = A * Math.sin(wc * i + (I + idxFloor) * Math.sin(wm * i)); I *= dI; A *= dA; }
  return out;
}

/** Electric piano with tines (the 70s kind): FM body whose bark grows with velocity, a bell-like tine ping, and a slow decay. */
function rhodes(f: number, sr: number, vel: number): Made {
  const t60 = 5.5 * (110 / f) ** 0.4, dur = Math.min(3.5, t60 * 0.6);
  const x = fm(f, sr, dur, 1, 0.6 + vel * 2.4, 0.35, t60, 0.15);
  const tine = fm(f, sr, dur, 13.9, 0.5 + vel, 0.04, 0.5);
  const sub = partials(f, sr, dur, [[2, 0.12, t60 * 0.6]]);
  for (let i = 0; i < x.length; i++) x[i] += tine[i] * (0.08 + 0.1 * vel) + sub[i];
  const att = Math.round(0.003 * sr); for (let i = 0; i < att; i++) x[i] *= i / att;
  return { data: tail(norm(x, 0.75 * (0.55 + vel * 0.45)), sr), sr, f0: f };
}

/** The bright 80s FM electric piano: more tine, quicker. */
function dxPiano(f: number, sr: number, vel: number): Made {
  const t60 = 3.5 * (110 / f) ** 0.4, dur = Math.min(3, t60 * 0.6);
  const x = fm(f, sr, dur, 1, 1 + vel * 1.5, 0.25, t60, 0.2), tine = fm(f, sr, dur, 14, 2.2, 0.08, 0.9);
  for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.7 + tine[i] * 0.35 * (0.5 + vel);
  return { data: tail(norm(x, 0.7), sr), sr, f0: f };
}

/** Mallets and bells, from their bars' overtone ratios. */
const MALLET: Record<string, { ps: (f: number) => [number, number, number][]; dur: number }> = {
  vibes: { ps: f => [[1, 1, 3.2 * (220 / f) ** 0.3], [3.98, 0.25, 0.6], [9.2, 0.05, 0.12]], dur: 2.6 },
  marimba: { ps: f => [[1, 1, 0.9 * (220 / f) ** 0.4], [3.93, 0.3, 0.18], [9.7, 0.08, 0.05]], dur: 1 },
  glock: { ps: () => [[1, 1, 1.6], [2.76, 0.4, 0.5], [5.4, 0.25, 0.2], [8.93, 0.1, 0.08]], dur: 1.6 },
  celesta: { ps: () => [[1, 1, 1.1], [2, 0.3, 0.5], [3, 0.12, 0.25], [4.1, 0.05, 0.1]], dur: 1.2 },
  kalimba: { ps: () => [[1, 1, 1.2], [5.6, 0.18, 0.12], [11.2, 0.05, 0.05]], dur: 1.3 },
  // A music box's steel tine rings like a little cantilever: its overtones sit at 6.27 and 17.55 times the note.
  musicbox: { ps: f => [[1, 1, 1.9 * (440 / f) ** 0.3], [2, 0.06, 0.5], [6.27, 0.32, 0.3], [17.55, 0.1, 0.06]], dur: 2.2 },
  tubular: { ps: () => [[1, 0.5, 4], [2.76, 1, 3.5], [5.4, 0.6, 2.5], [8.93, 0.3, 1.5], [13.3, 0.15, 0.8]], dur: 4 },
};

/* ---------- Analog-style synth notes, made ahead ----------
 * Short synth notes (bass, arpeggio, plucks) are made here instead of live: a filter whose cutoff sweeps
 * on every note costs the browser a lot per sample, and these come many a second.
 */

interface Analog {
  osc: ['saw' | 'square', number, number, number][];   // shape, pitch ratio, detune (cents), level
  /** Cutoff as a multiple of the pitch at rest, how many times higher the envelope takes it, how fast it falls (s), resonance 0..1. */
  cut: number; env: number; fall: number; res: number;
  /** Amp: decay time constant (s) to `sus`. */
  dec: number; sus: number; dur: number;
}
/** One band-limited (polyBLEP) saw or square sample at phase `ph` (0..1) with step `dt`. */
function blep(ph: number, dt: number) {
  if (ph < dt) { const t = ph / dt; return t + t - t * t - 1; }
  if (ph > 1 - dt) { const t = (ph - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
function analog(f: number, sr: number, a: Analog): Float32Array {
  const n = Math.round(a.dur * sr), out = new Float32Array(n);
  const ph = a.osc.map((_, i) => (i * 0.37) % 1), dts = a.osc.map(([, r, c]) => (f * r * 2 ** (c / 1200)) / sr);
  // A two-pole state-variable filter (TPT form), cutoff updated every 16 samples.
  let ic1 = 0, ic2 = 0, g = 0, k = 2 - 2 * a.res * 0.95, amp = 1;
  const ad = Math.exp(-1 / (a.dec * sr));
  for (let i = 0; i < n; i++) {
    if (i % 16 === 0) {
      const t = i / sr, fc = Math.min(sr * 0.45, f * a.cut * (1 + a.env * Math.exp(-t / a.fall)));
      g = Math.tan((Math.PI * fc) / sr);
    }
    let x = 0;
    for (let o = 0; o < a.osc.length; o++) {
      const [shape, , , lvl] = a.osc[o], dt = dts[o];
      let p = ph[o] + dt; if (p >= 1) p -= 1; ph[o] = p;
      let v = 2 * p - 1 - blep(p, dt);
      if (shape === 'square') { let q = p + 0.5; if (q >= 1) q -= 1; v = v - (2 * q - 1 - blep(q, dt)); }
      x += v * lvl;
    }
    const v3 = x - ic2, v1 = (g * v3 + ic1) / (1 + g * (g + k)) * 1, v2 = ic2 + g * v1;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    amp = a.sus + (amp - a.sus) * ad;
    out[i] = v2 * amp * Math.min(1, i / (0.002 * sr));
  }
  return out;
}
const ANALOG: Record<'synbass' | 'moog' | 'arp' | 'pluck', Analog> = {
  synbass: { osc: [['saw', 1, 0, 0.6], ['square', 0.5, 0, 0.5]], cut: 1.6, env: 7, fall: 0.09, res: 0.55, dec: 0.25, sus: 0.55, dur: 1.4 },
  moog: { osc: [['saw', 1, -5, 0.5], ['saw', 1, 5, 0.5], ['square', 0.5, 0, 0.45]], cut: 2.2, env: 4, fall: 0.15, res: 0.45, dec: 0.5, sus: 0.7, dur: 1.8 },
  arp: { osc: [['saw', 1, 0, 0.6], ['square', 2, 4, 0.2]], cut: 2, env: 7, fall: 0.06, res: 0.7, dec: 0.12, sus: 0.15, dur: 0.5 },
  pluck: { osc: [['saw', 1, -6, 0.5], ['square', 1, 6, 0.35]], cut: 1.5, env: 9, fall: 0.08, res: 0.4, dec: 0.18, sus: 0, dur: 0.8 },
};

/* ---------- Pitched instruments ---------- */

export type BufInst =
  | 'nylon' | 'steel' | 'mute' | 'pizz' | 'harp' | 'upright' | 'fingerbass' | 'clav'
  | 'piano' | 'rhodes' | 'dxpiano' | 'vibes' | 'marimba' | 'glock' | 'celesta' | 'kalimba' | 'tubular' | 'musicbox'
  | 'synbass' | 'moog' | 'arp' | 'pluck';
export const BUF_INSTS: BufInst[] = ['nylon', 'steel', 'mute', 'pizz', 'harp', 'upright', 'fingerbass', 'clav', 'piano', 'rhodes', 'dxpiano', 'vibes', 'marimba', 'glock', 'celesta', 'kalimba', 'tubular', 'musicbox', 'synbass', 'moog', 'arp', 'pluck'];

/** Each instrument's range (MIDI notes), release (seconds, after the written length), and how many velocity layers it has. */
export const BUF_SPEC: Record<BufInst, { range: [number, number]; rel: number; layers: number }> = {
  nylon: { range: [40, 84], rel: 0.12, layers: 1 }, steel: { range: [40, 88], rel: 0.1, layers: 1 },
  mute: { range: [40, 84], rel: 0.03, layers: 1 }, pizz: { range: [36, 96], rel: 0.05, layers: 1 },
  harp: { range: [24, 103], rel: 0.4, layers: 1 }, upright: { range: [24, 60], rel: 0.08, layers: 1 },
  fingerbass: { range: [24, 67], rel: 0.05, layers: 1 }, clav: { range: [36, 96], rel: 0.02, layers: 1 },
  piano: { range: [21, 108], rel: 0.18, layers: 2 }, rhodes: { range: [28, 100], rel: 0.15, layers: 2 },
  dxpiano: { range: [28, 100], rel: 0.15, layers: 1 }, vibes: { range: [53, 89], rel: 0.6, layers: 1 },
  marimba: { range: [45, 96], rel: 0.2, layers: 1 }, glock: { range: [67, 108], rel: 0.4, layers: 1 },
  celesta: { range: [60, 108], rel: 0.3, layers: 1 }, kalimba: { range: [55, 91], rel: 0.3, layers: 1 },
  tubular: { range: [55, 84], rel: 1, layers: 1 }, musicbox: { range: [55, 103], rel: 0.8, layers: 1 },
  synbass: { range: [24, 60], rel: 0.04, layers: 1 }, moog: { range: [24, 64], rel: 0.06, layers: 1 },
  arp: { range: [36, 96], rel: 0.05, layers: 1 }, pluck: { range: [40, 96], rel: 0.08, layers: 1 },
};

/** Pitch zones: one made note every 3 semitones; a note plays its nearest zone at most a semitone and a half off. */
export const ZONE = 3;
export const zoneOf = (midi: number) => Math.round(midi / ZONE) * ZONE;
export const layerOf = (inst: BufInst, vel: number) => (BUF_SPEC[inst].layers > 1 && vel >= 0.62 ? 1 : 0);

/** Makes one zone of a pitched instrument. `layer` 0 is soft, 1 hard. */
export function makeNote(inst: BufInst, zone: number, layer: number, sr: number): Made {
  const f = hz(zone), seed = zone * 7 + layer * 1000 + inst.length * 31;
  switch (inst) {
    case 'nylon': {
      const m = pluck(f, sr, { t60: 3.2, bright: 0.42, pos: 0.18, damp: 0.5, dur: 2.6 }, seed);
      biquad(m.data, sr, 'peak', 110, 1.2, 4); biquad(m.data, sr, 'peak', 2600, 1, -3); biquad(m.data, sr, 'lp', 6000);
      norm(m.data, 0.8); return m;
    }
    case 'steel': { const m = pluck(f, sr, { t60: 4, bright: 0.7, pos: 0.13, damp: 0.35, dur: 2.6 }, seed); biquad(m.data, sr, 'peak', 180, 1, 3); norm(m.data, 0.8); return m; }
    case 'mute': {
      const m = pluck(f, sr, { t60: 0.18, fall: 0.1, bright: 0.75, pos: 0.1, damp: 0.6, dur: 0.35 }, seed);
      biquad(m.data, sr, 'hp', 300); biquad(m.data, sr, 'peak', 1800, 1.5, 6); norm(m.data, 0.8); return m;
    }
    case 'pizz': { const m = pluck(f, sr, { t60: 0.7, fall: 0.3, bright: 0.45, pos: 0.25, damp: 0.5, dur: 0.9 }, seed); biquad(m.data, sr, 'peak', 500, 1, 3); norm(m.data, 0.8); return m; }
    case 'harp': { const m = pluck(f, sr, { t60: 5, bright: 0.5, pos: 0.3, damp: 0.45, dur: 3 }, seed); norm(m.data, 0.8); return m; }
    case 'upright': {
      const m = pluck(f, sr, { t60: 1.6, fall: 0.2, bright: 0.3, pos: 0.22, damp: 0.6, dur: 1.8, sine: 0.25 }, seed);
      biquad(m.data, sr, 'lp', 1400); biquad(m.data, sr, 'peak', 90, 1, 3); norm(m.data, 0.85); return m;
    }
    case 'fingerbass': {
      const m = pluck(f, sr, { t60: 2.4, fall: 0.15, bright: 0.45, pos: 0.18, damp: 0.5, dur: 2.2, sine: 0.35 }, seed);
      biquad(m.data, sr, 'lp', 2600); norm(m.data, 0.85); return m;
    }
    case 'clav': {
      const m = pluck(f, sr, { t60: 0.9, fall: 0.2, bright: 0.9, pos: 0.08, damp: 0.25, dur: 1, pulse: true }, seed);
      biquad(m.data, sr, 'hp', 160); biquad(m.data, sr, 'peak', 1400, 2, 5); norm(m.data, 0.75); return m;
    }
    case 'piano': return piano(f, sr, layer ? 0.85 : 0.45, seed);
    case 'rhodes': return rhodes(f, sr, layer ? 0.85 : 0.4);
    case 'dxpiano': return dxPiano(f, sr, 0.7);
    case 'synbass': case 'moog': case 'arp': case 'pluck': return { data: tail(norm(analog(f, sr, ANALOG[inst]), 0.8), sr), sr, f0: f };
    default: {
      const m = MALLET[inst], x = partials(f, sr, m.dur, m.ps(f), 0.001);
      return { data: tail(norm(x, 0.8), sr), sr, f0: f };
    }
  }
}

/* ---------- Drums ---------- */

/** The drum sounds. Kits choose their own recipe for some (see KITS). */
export type DrumName =
  | 'kick' | 'snare' | 'ghost' | 'rim' | 'clap' | 'snap' | 'hat' | 'hatOpen' | 'hatPedal' | 'ride' | 'bell' | 'crash'
  | 'shaker' | 'tamb' | 'cowbell' | 'congaHi' | 'congaLo' | 'bongo' | 'tomHi' | 'tomMid' | 'tomLo' | 'brush' | 'clave' | 'crackle' | 'jingle';
export type Kit = 'acoustic' | 'rock' | 'linn' | 'boom' | 'lofi' | 'brush' | 'disco';

/** Six square waves at the 808's cymbal ratios: the metallic core of hats, rides and cowbells. */
function metal(sr: number, len: number, base = 1, freqs = [205.3, 304.4, 369.6, 522.7, 540, 800]) {
  const x = new Float32Array(len);
  for (const f0 of freqs) { const p = sr / (f0 * base * 2); for (let i = 0; i < len; i++) x[i] += (Math.floor(i / p) % 2 ? 1 : -1) / freqs.length; }
  return x;
}
function noise(len: number, seed: number) { const r = rng(seed), x = new Float32Array(len); for (let i = 0; i < len; i++) x[i] = r() * 2 - 1; return x; }
/** Multiplies by an exponential decay (to -60 dB at `t60`), after an attack of `a` seconds. */
function env(x: Float32Array, sr: number, t60: number, a = 0.0005, from = 0) {
  const d = 0.001 ** (1 / (t60 * sr)), na = Math.max(1, Math.round(a * sr));
  let e = 1;
  for (let i = from; i < x.length; i++) { const k = i - from; x[i] *= (k < na ? k / na : 1) * e; if (k >= na) e *= d; }
  return x;
}
/** A sine that sweeps from `f1` down to `f2` (exponentially, time constant `tc`), dying at `t60`. */
function sweep(sr: number, len: number, f1: number, f2: number, tc: number, t60: number) {
  const x = new Float32Array(len), d = 0.001 ** (1 / (t60 * sr));
  let ph = 0, e = 1;
  for (let i = 0; i < len; i++) { const f = f2 + (f1 - f2) * Math.exp(-i / (tc * sr)); ph += (2 * Math.PI * f) / sr; x[i] = Math.sin(ph) * e; e *= d; }
  return x;
}
const mix = (len: number, ...parts: [Float32Array, number][]) => { const x = new Float32Array(len); for (const [p, g] of parts) for (let i = 0; i < len && i < p.length; i++) x[i] += p[i] * g; return x; };
const shape = (x: Float32Array, k: number) => { const n = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(k * x[i]) / n; return x; };

/** Makes one drum sound for a kit. */
export function makeDrum(kit: Kit, d: DrumName, sr: number): Made {
  const S = (secs: number) => Math.round(secs * sr), seed = d.length * 97 + kit.length * 13 + d.charCodeAt(0);
  let x: Float32Array;
  switch (d) {
    case 'kick': {
      if (kit === 'boom') {        // a long, deep hip-hop kick that leans into an 808 boom
        const n = S(0.9); x = mix(n, [sweep(sr, n, 160, 45, 0.03, 0.9), 1], [env(biquad(noise(n, seed), sr, 'lp', 3000), sr, 0.02), 0.3]); shape(x, 1.8);
      } else if (kit === 'linn') {
        const n = S(0.45); x = mix(n, [sweep(sr, n, 150, 52, 0.025, 0.35), 1], [env(biquad(noise(n, seed), sr, 'hp', 2500), sr, 0.012), 0.35]); shape(x, 1.4);
      } else if (kit === 'brush' || kit === 'lofi') {
        const n = S(0.4); x = mix(n, [sweep(sr, n, 110, 55, 0.03, 0.3), 1], [env(biquad(noise(n, seed), sr, 'lp', 900), sr, 0.03), 0.25]); biquad(x, sr, 'lp', kit === 'lofi' ? 900 : 2000);
      } else {                      // acoustic, rock, disco: a beater click on a round body
        const n = S(0.5); x = mix(n, [sweep(sr, n, 170, 54, 0.02, kit === 'rock' ? 0.45 : 0.35), 1], [env(biquad(noise(n, seed), sr, 'bp', 3500, 0.8), sr, 0.01), 0.5], [env(biquad(noise(n, seed + 1), sr, 'lp', 250), sr, 0.12), 0.25]);
        shape(x, kit === 'rock' ? 2 : 1.4);
      }
      break;
    }
    case 'snare': case 'ghost': {
      const gated = kit === 'linn', n = S(gated ? 0.36 : kit === 'brush' ? 0.3 : 0.32);
      if (kit === 'brush') { x = env(biquad(biquad(noise(n, seed), sr, 'hp', 1500), sr, 'lp', 7000), sr, 0.22, 0.004); break; }
      const body = mix(n, [sweep(sr, n, 240, 185, 0.02, 0.14), 0.8], [sweep(sr, n, 400, 330, 0.02, 0.08), 0.35]);
      const wires = biquad(biquad(noise(n, seed), sr, 'hp', kit === 'lofi' ? 1200 : 1800), sr, 'peak', 5000, 1, 3);
      if (gated) {     // the 80s gated snare: a burst of room that holds, then shuts
        const room = biquad(noise(n, seed + 3), sr, 'bp', 1800, 0.5);
        for (let i = 0; i < n; i++) { const t = i / sr; room[i] *= (t < 0.005 ? t / 0.005 : 1) * (t < 0.26 ? 1 - t * 1.2 : Math.max(0, (0.32 - t) / 0.06) * 0.69); }
        x = mix(n, [body, 1], [env(wires, sr, 0.2), 0.8], [room, 0.7]); shape(x, 1.5);
      } else {
        x = mix(n, [body, 1], [env(wires, sr, kit === 'rock' ? 0.3 : kit === 'boom' ? 0.2 : 0.24), kit === 'boom' ? 1 : 0.85]); shape(x, kit === 'rock' ? 1.8 : 1.2);
      }
      if (kit === 'lofi') biquad(x, sr, 'lp', 4000);
      if (d === 'ghost') { biquad(x, sr, 'hp', 400); for (let i = 0; i < n; i++) x[i] *= 0.35; return { data: tail(x, sr, 0.03), sr, f0: 0 }; }
      break;
    }
    case 'rim': { const n = S(0.08); x = mix(n, [env(partials(1, sr, 0.08, [[1700, 1, 0.04], [820, 0.6, 0.05]]), sr, 0.06), 1], [env(biquad(noise(n, seed), sr, 'bp', 3000, 1), sr, 0.02), 0.4]); break; }
    case 'clap': {
      const n = S(0.3), nz = biquad(biquad(noise(n, seed), sr, 'bp', 1200, 0.9), sr, 'hp', 600);
      for (let i = 0; i < n; i++) { const t = i / sr, burst = [0, 0.011, 0.022, 0.031].reduce((a, s) => a + (t >= s && t < s + 0.01 ? Math.exp(-(t - s) / 0.003) : 0), 0); nz[i] *= burst + (t > 0.031 ? Math.exp(-(t - 0.031) / 0.06) * 0.8 : 0); }
      x = nz; break;
    }
    case 'snap': { const n = S(0.1); x = env(biquad(noise(n, seed), sr, 'bp', 2200, 1.4), sr, 0.06); break; }
    case 'hat': case 'hatOpen': case 'hatPedal': {
      const t60 = d === 'hat' ? (kit === 'disco' ? 0.09 : 0.06) : d === 'hatOpen' ? 0.55 : 0.05, n = S(t60 + 0.05);
      const m = metal(sr, n, kit === 'linn' ? 1.1 : 1), nz = noise(n, seed);
      x = mix(n, [m, 0.7], [nz, 0.35]); biquad(x, sr, 'hp', kit === 'lofi' ? 6000 : 7000); biquad(x, sr, 'peak', 10000, 1, 4);
      env(x, sr, t60, d === 'hatPedal' ? 0.004 : 0.0005);
      if (kit === 'lofi' || kit === 'brush') biquad(x, sr, 'lp', 9000);
      break;
    }
    case 'ride': case 'bell': {
      const n = S(d === 'ride' ? 1.6 : 1.2), m = metal(sr, n, 1.7), ping = partials(1, sr, n / sr, d === 'bell' ? [[1340, 1, 1], [2010, 0.5, 0.7], [3500, 0.3, 0.4]] : [[3200, 0.2, 0.5], [4400, 0.15, 0.4]]);
      x = mix(n, [biquad(m, sr, 'hp', 5000), 0.6], [biquad(noise(n, seed), sr, 'hp', 7000), 0.25], [ping, d === 'bell' ? 0.6 : 0.3]);
      env(x, sr, d === 'ride' ? 1.4 : 1.1); break;
    }
    case 'crash': {
      const n = S(2.4), m = biquad(metal(sr, n, 2.3), sr, 'hp', 4000);
      x = mix(n, [m, 0.5], [biquad(noise(n, seed), sr, 'hp', 3500), 0.6]); env(x, sr, 2.2, 0.001);
      for (let i = 0; i < S(0.03); i++) x[i] *= 1 + 1.5 * (1 - i / S(0.03));
      break;
    }
    case 'shaker': { const n = S(0.12); x = biquad(biquad(noise(n, seed), sr, 'bp', 6500, 1.2), sr, 'hp', 4000); env(x, sr, 0.07, 0.012); break; }
    case 'jingle': {
      // Sleigh bells: a cluster of small bells, shaken in a few quick jolts that ring on.
      const n = S(0.45), bells = biquad(mix(n, [metal(sr, n, 10.5), 0.5], [metal(sr, n, 13.2), 0.5]), sr, 'hp', 6000), hiss = biquad(noise(n, seed), sr, 'hp', 9000);
      x = new Float32Array(n);
      const hits = [0, 0.018, 0.041, 0.07];
      for (let i = 0; i < n; i++) {
        const t = i / sr; let e = 0;
        for (const [k, h] of hits.entries()) if (t >= h) e += Math.exp(-(t - h) / (k === 0 ? 0.12 : 0.06)) * (k === 0 ? 1 : 0.55);
        x[i] = (bells[i] * 0.8 + hiss[i] * 0.3) * e * Math.min(1, t * sr / 30);
      }
      break;
    }
    case 'tamb': { const n = S(0.25); x = mix(n, [biquad(metal(sr, n, 7.5), sr, 'hp', 7000), 0.6], [biquad(noise(n, seed), sr, 'hp', 8000), 0.4]); env(x, sr, 0.2, 0.002); break; }
    case 'cowbell': { const n = S(0.35); x = biquad(metal(sr, n, 1, [587, 845]), sr, 'bp', 800, 1.5); env(x, sr, 0.3); break; }
    case 'congaHi': case 'congaLo': case 'bongo': {
      const f = d === 'congaHi' ? 330 : d === 'congaLo' ? 220 : 480, n = S(0.35);
      x = mix(n, [sweep(sr, n, f * 1.15, f, 0.01, d === 'bongo' ? 0.18 : 0.3), 1], [env(biquad(noise(n, seed), sr, 'bp', 2200, 1), sr, 0.02), 0.3]); break;
    }
    case 'tomHi': case 'tomMid': case 'tomLo': {
      const f = d === 'tomHi' ? 200 : d === 'tomMid' ? 145 : 100, n = S(0.6);
      x = mix(n, [sweep(sr, n, f * 1.5, f, 0.04, 0.5), 1], [env(biquad(noise(n, seed), sr, 'lp', 3000), sr, 0.05), 0.25]); shape(x, 1.5); break;
    }
    case 'brush': { const n = S(0.45); x = biquad(biquad(noise(n, seed), sr, 'hp', 2500), sr, 'lp', 8000); for (let i = 0; i < n; i++) { const t = i / sr; x[i] *= Math.sin(Math.PI * Math.min(1, t / 0.4)) ** 2; } break; }
    case 'clave': { x = env(partials(1, sr, 0.12, [[2500, 1, 0.08]]), sr, 0.08); break; }
    case 'crackle': {
      // Four seconds of record: a low hiss and dust pops, looped under a lo-fi song.
      const n = S(4), r = rng(seed); x = biquad(noise(n, seed), sr, 'bp', 3000, 0.5); for (let i = 0; i < n; i++) x[i] *= 0.05;
      for (let k = 0; k < 90; k++) { const at = Math.floor(r() * (n - 200)), a = (r() ** 3) * (r() < 0.5 ? -1 : 1); for (let i = 0; i < 40; i++) x[at + i] += a * Math.exp(-i / 6); }
      biquad(x, sr, 'hp', 300); return { data: x, sr, f0: 0 };
    }
  }
  return { data: tail(norm(x!, 0.9), sr, 0.02), sr, f0: 0 };
}

/** Rough loudness of each drum relative to a kick, so patterns can be written at "x" for all. */
export const DRUM_GAIN: Record<DrumName, number> = {
  kick: 1, snare: 0.8, ghost: 0.9, rim: 0.45, clap: 0.7, snap: 0.45, hat: 0.32, hatOpen: 0.3, hatPedal: 0.25, ride: 0.28, bell: 0.3, crash: 0.38,
  shaker: 0.28, tamb: 0.3, cowbell: 0.35, congaHi: 0.5, congaLo: 0.5, bongo: 0.45, tomHi: 0.7, tomMid: 0.7, tomLo: 0.75, brush: 0.5, clave: 0.4, crackle: 0.5, jingle: 0.3,
};
