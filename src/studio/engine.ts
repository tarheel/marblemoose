/**
 * The studio engine: plays songs written as tracks of notes (see compose.ts and songs/) through a small
 * mixing desk, the way a record is mixed. Each track has an instrument, a fader, a pan, optional inserts
 * (amp drive and cabinet, filter, chorus, tremolo, auto-wah) and sends to a shared reverb and a tempo
 * delay; everything meets on a master bus with a compressor (and, for lo-fi, a tape filter, wow and
 * record crackle).
 *
 * Instruments are of two kinds. Buffer instruments (instruments.ts: guitars, basses, pianos, mallets,
 * drums) are made once per pitch zone and played back, one cheap node a note. Synth instruments (leads,
 * pads, strings, organ, synth basses, distorted guitar) are oscillators with filter envelopes, because
 * they need to sustain, glide and bend.
 */
import { REC, READY, isRec, loadRec, nearest, recName, type RecInst, type RecName } from './samples';
import { BUF_SPEC, DRUM_GAIN, layerOf, makeDrum, makeNote, rng, zoneOf, hz, type BufInst, type DrumName, type Kit, type Made } from './instruments';

/* ---------- Songs ---------- */

export type SynthInst =
  | 'saw' | 'square' | 'whistle' | 'sine' | 'sub' | 'pad' | 'strings' | 'brass' | 'organ' | 'flute' | 'choir' | 'gtr' | 'lead';
export type Inst = BufInst | SynthInst | RecInst | 'drums';

/** One note: start and length in sixteenths from the start of the loop, MIDI pitch (or a drum), loudness 0..1. */
export interface Ev {
  t: number; d: number; m: number; v: number;
  /** A drum, for drum tracks (m is ignored). */
  dr?: DrumName;
  /** Starts this many semitones off and slides onto the note (a bend or scoop), over `bt` sixteenths (default 1). */
  bend?: number; bt?: number;
}

export interface Track {
  name: string; inst: Inst; vol: number;
  /** -1 (left) to 1 (right). */
  pan?: number;
  /** Send levels to the reverb and the delay, 0..1. */
  rev?: number; dly?: number;
  /** Drum tracks: which kit. */
  kit?: Kit;
  /** Synth tracks: glide time between notes (seconds), vibrato (cents) and how bright the filter opens (0..1, default 0.5). */
  glide?: number; vib?: number; bright?: number;
  /** Inserts, in this order: drive (amp and cabinet), lp (a low-pass, Hz), wah (auto-wah rate in 16ths), chorus (0..1), trem (tremolo rate Hz). */
  drive?: number; lp?: number; wah?: number; chorus?: number; trem?: number;
  /** Recorded instruments: seconds a note takes to die away after its written end (default: the instrument's own), and to swell in (default: at once). */
  rel?: number; att?: number;
  notes: Ev[];
}

export interface StudioSong {
  id: string; name: string;
  /** The style, as the settings list shows it. */
  style: string;
  bpm: number;
  /** Sixteenths in the loop. */
  steps: number;
  /** Swing: how far every other `swingUnit` (2 = sixteenths, 4 = eighths) is pushed late, 0..0.5 of that unit. */
  swing?: number; swingUnit?: number;
  /** The room: reverb decay (seconds) and brightness 0..1; delay length in sixteenths and feedback. */
  reverb?: { secs: number; bright?: number }; delay?: { steps: number; fb: number };
  /** Lo-fi master: a low-pass (Hz), tape wow (cents), and record crackle (level). */
  tape?: { lp?: number; wow?: number; crackle?: number };
  /** Loudness trim, measured (tools/dev/studio.mjs) so every song sits at the game's music loudness. */
  level: number;
  tracks: Track[];
}

export const stepSecs = (s: StudioSong) => 60 / s.bpm / 4;
export const studioSeconds = (s: StudioSong) => s.steps * stepSecs(s);

/* ---------- The desk ---------- */

/** A reverb impulse: stereo noise that dies away over `secs`, losing its treble as it goes. */
function impulse(ctx: BaseAudioContext, secs: number, bright = 0.5) {
  const sr = ctx.sampleRate, n = Math.round(secs * sr), b = ctx.createBuffer(2, n, sr), r = rng(7);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, a = 0.15 + 0.8 * bright * (1 - t) ** 2;      // the low-pass closes as the tail goes
      lp += (r() * 2 - 1 - lp) * a;
      d[i] = lp * Math.exp(-6.9 * t) * (i < sr * 0.01 ? i / (sr * 0.01) : 1) * (i < sr * 0.012 ? 0.3 : 1);
    }
  }
  return b;
}

function curve(k: number) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}

/** A shared slow sine (tremolo, chorus, wah, tape wow), as a node to connect to params through a gain. */
function lfo(ctx: BaseAudioContext, f: number, t0: number, phase = 0, keep?: AudioScheduledSourceNode[]) {
  const o = ctx.createOscillator(); o.frequency.value = f; keep?.push(o);
  if (phase) { const real = new Float32Array([0, Math.sin(phase)]), imag = new Float32Array([0, Math.cos(phase)]); o.setPeriodicWave(ctx.createPeriodicWave(real, imag)); }
  o.start(t0); return o;
}

interface Strip { input: GainNode; last: number; lastAt: number }

/** The desk for one song: track strips, reverb, delay and master, ending at `out`. */
class Desk {
  strips: Strip[] = [];
  wow: GainNode | null = null;       // tape wow in cents, for every note to connect to its detune
  nodes: AudioNode[] = [];
  /** Sources that run for the song's life (slow sines, crackle), stopped by `close`. */
  running: AudioScheduledSourceNode[] = [];
  close() { for (const n of this.running) try { n.stop(); } catch { /* already stopped */ } this.running = []; }
  constructor(readonly ctx: BaseAudioContext, readonly song: StudioSong, out: AudioNode, t0: number) {
    const c = ctx, s = song, sp = stepSecs(s);
    const master = c.createGain(); master.gain.value = 1;
    let tip: AudioNode = master;
    if (s.tape?.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = s.tape.lp; f.Q.value = 0.5; tip.connect(f); tip = f; }
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
    tip.connect(comp);
    const trim = c.createGain(); trim.gain.value = s.level; comp.connect(trim); trim.connect(out);
    this.nodes.push(master, comp, trim);
    if (s.tape?.wow) { const w = lfo(c, 0.55, t0, 0, this.running), g = c.createGain(); g.gain.value = s.tape.wow; w.connect(g); this.wow = g; }
    if (s.tape?.crackle) {
      const m = makeDrum('lofi', 'crackle', c.sampleRate), b = c.createBuffer(1, m.data.length, m.sr); b.getChannelData(0).set(m.data);
      const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = true; g.gain.value = s.tape.crackle;
      src.connect(g).connect(comp); src.start(t0); this.running.push(src);
    }
    let rev: AudioNode | null = null, dly: AudioNode | null = null;
    if (s.reverb) {
      const cv = c.createConvolver(); cv.buffer = impulse(c, s.reverb.secs, s.reverb.bright ?? 0.5);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
      hp.channelCount = 1; hp.channelCountMode = 'explicit';     // a mono send: half the convolution work, the stereo impulse still spreads it
      hp.connect(cv); cv.connect(master); rev = hp;
    }
    if (s.delay) {
      // Ping-pong: left echoes, then right, each a little darker.
      const inp = c.createGain(), l = c.createDelay(2), r = c.createDelay(2), fb = c.createGain(), dark = c.createBiquadFilter();
      const pl = c.createStereoPanner(), pr = c.createStereoPanner(); pl.pan.value = -0.7; pr.pan.value = 0.7;
      l.delayTime.value = r.delayTime.value = s.delay.steps * sp; fb.gain.value = s.delay.fb; dark.type = 'lowpass'; dark.frequency.value = 2800;
      inp.connect(dark).connect(l); l.connect(r); r.connect(fb).connect(dark);
      l.connect(pl).connect(master); r.connect(pr).connect(master);
      if (rev) { const rs = c.createGain(); rs.gain.value = 0.3; l.connect(rs).connect(rev); }
      dly = inp;
    }
    for (const tr of s.tracks) {
      const input = c.createGain(); input.gain.value = tr.vol;
      let node: AudioNode = input;
      const add = (n: AudioNode) => { node.connect(n); node = n; };
      if (tr.drive) {
        const pre = c.createGain(), sh = c.createWaveShaper(), hp = c.createBiquadFilter(), mid = c.createBiquadFilter(), cab = c.createBiquadFilter(), cab2 = c.createBiquadFilter(), post = c.createGain();
        pre.gain.value = 1 + tr.drive * 6; sh.curve = curve(1 + tr.drive * 5); sh.oversample = '2x';
        hp.type = 'highpass'; hp.frequency.value = 90; mid.type = 'peaking'; mid.frequency.value = 1600; mid.gain.value = 3; mid.Q.value = 0.8;
        cab.type = 'lowpass'; cab.frequency.value = 4200; cab.Q.value = 0.9; cab2.type = 'lowpass'; cab2.frequency.value = 6500;
        post.gain.value = 0.5;
        add(pre); add(sh); add(hp); add(mid); add(cab); add(cab2); add(post);
      }
      if (tr.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = tr.lp; add(f); }
      if (tr.wah) {
        const f = c.createBiquadFilter(), o = lfo(c, 1 / (tr.wah * sp), t0, 0, this.running), g = c.createGain();
        f.type = 'bandpass'; f.Q.value = 3; f.frequency.value = 1100; g.gain.value = 700; o.connect(g).connect(f.frequency);
        const makeup = c.createGain(); makeup.gain.value = 2.2; add(f); add(makeup);
      }
      if (tr.trem) {
        const g = c.createGain(), o = lfo(c, tr.trem, t0, 0, this.running), d = c.createGain(); g.gain.value = 0.75; d.gain.value = 0.25; o.connect(d).connect(g.gain); add(g);
      }
      if (tr.chorus) {
        // Two short delays swaying in opposite phase, one each side, under the dry sound.
        const out2 = c.createGain(), dry = c.createGain(); dry.gain.value = 1;
        node.connect(dry).connect(out2);
        for (const [side, ph] of [[-0.8, 0], [0.8, Math.PI]] as const) {
          const dl = c.createDelay(0.05), o = lfo(c, 0.6 + (side > 0 ? 0.13 : 0), t0, ph, this.running), dep = c.createGain(), wet = c.createGain(), p = c.createStereoPanner();
          dl.delayTime.value = 0.012; dep.gain.value = 0.004; wet.gain.value = tr.chorus * 0.7; p.pan.value = side;
          o.connect(dep).connect(dl.delayTime); node.connect(dl); dl.connect(wet).connect(p).connect(out2);
        }
        node = out2;
      }
      const pan = c.createStereoPanner(); pan.pan.value = tr.pan ?? 0; add(pan);
      node.connect(master);
      if (rev && tr.rev) { const g = c.createGain(); g.gain.value = tr.rev; node.connect(g).connect(rev); }
      if (dly && tr.dly) { const g = c.createGain(); g.gain.value = tr.dly; node.connect(g).connect(dly); }
      this.strips.push({ input, last: 0, lastAt: -1 });
    }
  }
}

/* ---------- Buffers ---------- */

/** Made buffers, kept for the page's life (they are the same every time). */
const BUFS = new Map<string, AudioBuffer>();
function toBuffer(ctx: BaseAudioContext, m: Made) { const b = ctx.createBuffer(1, m.data.length, m.sr); b.getChannelData(0).set(m.data); return b; }
const keyOf = (inst: BufInst, zone: number, layer: number, sr: number) => `${inst}:${zone}:${layer}:${sr}`;
const drumKey = (kit: Kit, d: DrumName, sr: number) => `kit:${kit}:${d}:${sr}`;

function bufNote(ctx: BaseAudioContext, inst: BufInst, midi: number, vel: number) {
  const zone = zoneOf(midi), layer = layerOf(inst, vel), k = keyOf(inst, zone, layer, ctx.sampleRate);
  let b = BUFS.get(k), f0 = hz(zone);
  if (!b) { const m = makeNote(inst, zone, layer, ctx.sampleRate); b = toBuffer(ctx, m); (b as AudioBuffer & { f0?: number }).f0 = m.f0; BUFS.set(k, b); }
  f0 = (b as AudioBuffer & { f0?: number }).f0 ?? f0;
  return { b, rate: hz(midi) / f0 };
}
function drumBuf(ctx: BaseAudioContext, kit: Kit, d: DrumName) {
  const k = drumKey(kit, d, ctx.sampleRate);
  let b = BUFS.get(k);
  if (!b) { b = toBuffer(ctx, makeDrum(kit, d, ctx.sampleRate)); BUFS.set(k, b); }
  return b;
}

/** Every buffer a song needs, as jobs to run a few at a time (so the game does not stall while a song gets ready). */
export function bufferJobs(ctx: BaseAudioContext, song: StudioSong): (() => void)[] {
  const jobs = new Map<string, () => void>();
  for (const tr of song.tracks) for (const e of tr.notes) {
    if (tr.inst === 'drums') { const kit = tr.kit ?? 'acoustic', d = e.dr!; jobs.set(drumKey(kit, d, ctx.sampleRate), () => drumBuf(ctx, kit, d)); }
    else if (tr.inst in BUF_SPEC) { const i = tr.inst as BufInst; jobs.set(keyOf(i, zoneOf(e.m), layerOf(i, e.v), ctx.sampleRate), () => bufNote(ctx, i, e.m, e.v)); }
  }
  return [...jobs.values()];
}

/** The recorded instruments a song uses, loading (or loaded). */
export function recLoads(ctx: BaseAudioContext, song: StudioSong): Promise<unknown> {
  const names = new Set<RecName>();
  for (const tr of song.tracks) if (isRec(tr.inst) && tr.notes.length) names.add(recName(tr.inst));
  return Promise.all([...names].map(n => loadRec(ctx, n)));
}

/* ---------- Synth voices ---------- */

/** The organ's drawbars (16', 5 1/3', 8', 4', 2 2/3', 2'), as harmonics of an oscillator an octave down. */
let organWave: PeriodicWave | null = null, organCtx: BaseAudioContext | null = null;
function organ(ctx: BaseAudioContext) {
  if (organCtx !== ctx) {
    const real = new Float32Array(17), imag = new Float32Array(17);
    const bars: [number, number][] = [[1, 0.6], [2, 1], [3, 0.7], [4, 0.6], [6, 0.35], [8, 0.3], [16, 0.12]];
    for (const [h, a] of bars) imag[h] = a;
    organWave = ctx.createPeriodicWave(real, imag); organCtx = ctx;
  }
  return organWave!;
}

interface SynthPatch {
  osc: [OscillatorType | 'organ', number, number, number][];      // type, pitch ratio, detune (cents), level
  a: number; dec: number; sus: number; rel: number;
  /** Filter: base cutoff as a multiple of the note's pitch (or Hz if `hzCut`), how far the envelope opens it, its time, Q. */
  cut: number; envAmt: number; envT: number; q: number; hzCut?: boolean;
  /** Breath noise (flute) or a key click. */
  breath?: number;
}
const P: Record<SynthInst, SynthPatch> = {
  saw:     { osc: [['sawtooth', 1, -7, 0.5], ['sawtooth', 1, 7, 0.5]], a: 0.01, dec: 0.3, sus: 0.8, rel: 0.15, cut: 3, envAmt: 6, envT: 0.25, q: 1.5 },
  lead:    { osc: [['sawtooth', 1, -5, 0.45], ['square', 1, 5, 0.35], ['sine', 0.5, 0, 0.25]], a: 0.015, dec: 0.4, sus: 0.85, rel: 0.12, cut: 4, envAmt: 5, envT: 0.3, q: 2 },
  square:  { osc: [['square', 1, 0, 0.6], ['square', 1, 9, 0.3]], a: 0.005, dec: 0.2, sus: 0.7, rel: 0.08, cut: 5, envAmt: 4, envT: 0.15, q: 1 },
  whistle: { osc: [['sine', 1, 0, 0.8], ['triangle', 1, 0, 0.25]], a: 0.03, dec: 0.1, sus: 1, rel: 0.12, cut: 12, envAmt: 0, envT: 0.1, q: 0.5 },
  sine:    { osc: [['sine', 1, 0, 1]], a: 0.01, dec: 0.2, sus: 0.9, rel: 0.2, cut: 20, envAmt: 0, envT: 0.1, q: 0.5 },
  sub:     { osc: [['sine', 1, 0, 1], ['triangle', 1, 0, 0.15]], a: 0.005, dec: 0.5, sus: 0.85, rel: 0.12, cut: 10, envAmt: 0, envT: 0.1, q: 0.5 },
  pad:     { osc: [['sawtooth', 1, -10, 0.5], ['sawtooth', 1, 10, 0.5]], a: 0.6, dec: 1, sus: 0.85, rel: 1.2, cut: 2, envAmt: 2, envT: 1.2, q: 0.8 },
  strings: { osc: [['sawtooth', 1, -9, 0.4], ['sawtooth', 1, 9, 0.4], ['sawtooth', 1, 0, 0.25]], a: 0.25, dec: 0.5, sus: 0.9, rel: 0.5, cut: 3.5, envAmt: 1.5, envT: 0.5, q: 0.6 },
  brass:   { osc: [['sawtooth', 1, -6, 0.5], ['sawtooth', 1, 6, 0.5]], a: 0.04, dec: 0.25, sus: 0.7, rel: 0.12, cut: 1.5, envAmt: 7, envT: 0.15, q: 1.2 },
  organ:   { osc: [['organ', 0.5, 0, 0.9]], a: 0.006, dec: 0.1, sus: 1, rel: 0.05, cut: 30, envAmt: 0, envT: 0.1, q: 0.5, breath: 0.15 },
  flute:   { osc: [['sine', 1, 0, 0.8], ['triangle', 1, 0, 0.2], ['sine', 2, 0, 0.08]], a: 0.06, dec: 0.2, sus: 0.9, rel: 0.15, cut: 8, envAmt: 0, envT: 0.1, q: 0.5, breath: 0.08 },
  choir:   { osc: [['sawtooth', 1, -8, 0.35], ['sawtooth', 1, 8, 0.35], ['triangle', 1, 0, 0.4]], a: 0.4, dec: 0.6, sus: 0.9, rel: 0.8, cut: 900, hzCut: true, envAmt: 0.3, envT: 0.6, q: 4 },
  gtr:     { osc: [['sawtooth', 1, -6, 0.5], ['sawtooth', 1, 6, 0.5], ['square', 0.5, 0, 0.25]], a: 0.003, dec: 1.2, sus: 0.6, rel: 0.08, cut: 6, envAmt: 4, envT: 0.08, q: 1 },
};

/* ---------- Playing notes ---------- */

/** What one note costs, for the cap. Buffer notes are one node; synth notes one per oscillator, plus the filter. */
const CAP = 96;
interface Rig { ctx: BaseAudioContext; desk: Desk; busy: number[]; dropped: number; most: number; noise: AudioBuffer }

function play(rig: Rig, ti: number, tr: Track, e: Ev, t: number, sp: number) {
  const ctx = rig.ctx, strip = rig.desk.strips[ti], len = Math.max(0.02, e.d * sp);
  if (tr.inst === 'drums') {
    if (!room(rig, t, 1, t + 2)) return;
    const b = drumBuf(ctx, tr.kit ?? 'acoustic', e.dr!), src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; g.gain.value = e.v * DRUM_GAIN[e.dr!];
    src.connect(g).connect(strip.input); src.start(t); rig.busy.push(t + b.duration);
    return;
  }
  if (isRec(tr.inst)) {
    const name = recName(tr.inst), set = READY.get(name);
    if (!set) return;
    const z = nearest(set, e.m), rate = hz(e.m) / hz(z.midi), rel = tr.rel ?? REC[name].rel;
    const end = z.loop ? t + len + rel : Math.min(t + z.buffer.duration / rate, t + len + rel);
    if (!room(rig, t, 1, end)) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = z.buffer; src.playbackRate.value = rate;
    if (z.loop) { src.loop = true; src.loopStart = z.loop[0]; src.loopEnd = z.loop[1]; }
    const from = tr.glide && strip.lastAt >= 0 && t - strip.lastAt < 0.05 + tr.glide ? strip.last : 0;
    if (from) { src.playbackRate.setValueAtTime(rate * from / hz(e.m), t); src.playbackRate.exponentialRampToValueAtTime(rate, t + tr.glide!); }
    else if (e.bend) { src.playbackRate.setValueAtTime(rate * 2 ** (e.bend / 12), t); src.playbackRate.linearRampToValueAtTime(rate, t + (e.bt ?? 1) * sp); }
    strip.last = hz(e.m); strip.lastAt = t + len;
    if (rig.desk.wow) rig.desk.wow.connect(src.detune);
    if (tr.vib && len > 0.3) {     // vibrato that comes in as a long note is held (a singer's, or a guitarist's finger)
      const o = ctx.createOscillator(), dg = ctx.createGain(); o.frequency.value = 5.2;
      dg.gain.setValueAtTime(0, t); dg.gain.linearRampToValueAtTime(0, t + 0.25); dg.gain.linearRampToValueAtTime(tr.vib, t + Math.min(0.8, len));
      o.connect(dg).connect(src.detune); o.start(t); o.stop(end + 0.05);
    }
    const v = e.v * e.v * 0.9 + 0.1 * e.v;      // recorded at one loudness: shape the gain so soft notes are soft
    const att = Math.min(tr.att ?? 0.004, len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + att);
    g.gain.setValueAtTime(v, Math.max(t + att, end - rel)); g.gain.linearRampToValueAtTime(0.0001, end);
    src.connect(g).connect(strip.input); src.start(t); src.stop(end + 0.02);
    return;
  }
  if (tr.inst in BUF_SPEC) {
    const inst = tr.inst as BufInst, spec = BUF_SPEC[inst], { b, rate } = bufNote(ctx, inst, e.m, e.v);
    const end = Math.min(t + b.duration / rate, t + len + spec.rel);
    if (!room(rig, t, 1, end)) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.playbackRate.value = rate;
    const from = tr.glide && strip.lastAt >= 0 && t - strip.lastAt < 0.05 + tr.glide ? strip.last : 0;
    if (from) { src.playbackRate.setValueAtTime(rate * from / hz(e.m), t); src.playbackRate.exponentialRampToValueAtTime(rate, t + tr.glide!); }
    else if (e.bend) { src.playbackRate.setValueAtTime(rate * 2 ** (e.bend / 12), t); src.playbackRate.linearRampToValueAtTime(rate, t + (e.bt ?? 1) * sp); }
    strip.last = hz(e.m); strip.lastAt = t + len;
    if (rig.desk.wow) rig.desk.wow.connect(src.detune);
    const v = e.v * (spec.layers > 1 ? 1 : 0.6 + 0.4 * e.v);
    g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, Math.max(t, end - spec.rel)); g.gain.linearRampToValueAtTime(0.0001, end);
    src.connect(g).connect(strip.input); src.start(t); src.stop(end + 0.02);
    return;
  }
  const p = P[tr.inst as SynthInst], f = hz(e.m), need = p.osc.length + 1 + (tr.vib ? 1 : 0), end = t + len + p.rel;
  if (!room(rig, t, need, end)) return;
  const g = ctx.createGain(), flt = ctx.createBiquadFilter(), v = e.v;
  flt.type = 'lowpass'; flt.Q.value = p.q;
  const bright = tr.bright ?? 0.5, base = p.hzCut ? p.cut : Math.min(16000, f * p.cut * (0.5 + bright)), peak = Math.min(18000, base * (1 + p.envAmt * (0.4 + 0.6 * v) * (0.4 + bright)));
  // The filter's envelope: up fast, then down to rest on a ramp that ends (a filter whose cutoff keeps moving costs much more).
  if (peak > base * 1.05) { const top = t + Math.min(0.01, p.a); flt.frequency.setValueAtTime(base, t); flt.frequency.linearRampToValueAtTime(peak, top); flt.frequency.exponentialRampToValueAtTime(base, top + p.envT); }
  else flt.frequency.value = base;
  const hold = t + len, sus = v * p.sus;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + p.a);
  g.gain.setTargetAtTime(sus, t + p.a, p.dec / 3);
  g.gain.setTargetAtTime(0.0001, Math.max(hold, t + p.a + 0.005), p.rel / 4);
  // Glide from the last note of this track if it is still near.
  const from = tr.glide && strip.lastAt >= 0 && t - strip.lastAt < 0.25 ? strip.last : 0;
  let vib: OscillatorNode | null = null, vibG: GainNode | null = null;
  if (tr.vib) {
    vib = ctx.createOscillator(); vib.frequency.value = 5.3; vibG = ctx.createGain();
    vibG.gain.setValueAtTime(0, t); vibG.gain.linearRampToValueAtTime(0, t + Math.min(0.25, len * 0.4)); vibG.gain.linearRampToValueAtTime(tr.vib, t + Math.min(0.6, len * 0.8));
    vib.connect(vibG); vib.start(t); vib.stop(end + 0.05);
  }
  for (const [type, ratio, det, lvl] of p.osc) {
    const o = ctx.createOscillator();
    if (type === 'organ') o.setPeriodicWave(organ(ctx)); else o.type = type;
    const target = f * ratio;
    if (from) { o.frequency.setValueAtTime(from * ratio, t); o.frequency.exponentialRampToValueAtTime(target, t + tr.glide!); }
    else if (e.bend) { o.frequency.setValueAtTime(target * 2 ** (e.bend / 12), t); o.frequency.exponentialRampToValueAtTime(target, t + (e.bt ?? 1) * sp); }
    else o.frequency.value = target;
    o.detune.value = det;
    if (vibG) vibG.connect(o.detune);
    if (rig.desk.wow) rig.desk.wow.connect(o.detune);
    const og = ctx.createGain(); og.gain.value = lvl;
    o.connect(og).connect(flt); o.start(t); o.stop(end + 0.05);
  }
  if (p.breath) {
    const src = ctx.createBufferSource(), bg = ctx.createGain(), bf = ctx.createBiquadFilter();
    src.buffer = rig.noise; bf.type = 'bandpass'; bf.frequency.value = Math.min(9000, f * 3); bf.Q.value = 1.5;
    const organClick = tr.inst === 'organ';
    bg.gain.setValueAtTime(p.breath * v, t);
    if (organClick) bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.015);
    else { bg.gain.setTargetAtTime(p.breath * v * 0.3, t + 0.05, 0.1); bg.gain.setTargetAtTime(0.0001, hold, 0.05); }
    src.connect(bf).connect(bg).connect(g); src.start(t, (t * 0.37) % 1.5); src.stop(organClick ? t + 0.03 : end + 0.05);
  }
  flt.connect(g).connect(strip.input);
  strip.last = f; strip.lastAt = hold;
}

function room(rig: Rig, t: number, need: number, end: number) {
  rig.busy = rig.busy.filter(x => x > t);
  if (rig.busy.length + need > CAP) { rig.dropped++; return false; }
  for (let i = 0; i < need; i++) rig.busy.push(end);
  rig.most = Math.max(rig.most, rig.busy.length);
  return true;
}

/* ---------- Timing ---------- */

/** A song's notes in start order, each with its track and its swung, slightly human start (in sixteenths). */
interface Due { at: number; ti: number; e: Ev }
export function schedule(song: StudioSong): Due[] {
  const r = rng(song.id.length * 131 + song.bpm), u = song.swingUnit ?? 2, sw = song.swing ?? 0, out: Due[] = [];
  song.tracks.forEach((tr, ti) => {
    for (const e of tr.notes) {
      let at = e.t;
      if (sw && Math.abs((e.t % (2 * u)) - u) < 1e-6) at += sw * u;
      // A touch of human timing: drums a little, played parts a little more, never the bass on the one.
      at += (r() - 0.5) * (tr.inst === 'drums' ? 0.04 : 0.07);
      out.push({ at: Math.max(0, at), ti, e });
    }
  });
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- Players ---------- */

function noiseBuf(ctx: BaseAudioContext) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0), r = rng(3);
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  return b;
}

/**
 * Plays a studio song in the game, round and round, with its own fader (same shape as the tune player
 * in audio.ts: `update` every frame, `quiet` seconds since last wanted, `stop`). Notes are lined up a
 * little ahead. Before the first note, the song's buffers are made a few at a time over several frames.
 */
export class StudioPlayer {
  /**
   * Notes are handed to the audio clock this many seconds ahead, so a slow frame (a heavy scene, a page busy building)
   * does not leave a hole in the tune; it was 0.25 s, which a frame stall of a quarter second dropped notes through
   * (heard as hiccups on Jupiter, 2026-12-24). A note found up to LATE seconds late still plays, just late.
   */
  static LEAD = 0.8;
  static LATE = 0.12;
  readonly gain: GainNode;
  quiet = 0;
  /** Play the song once through instead of round and round (for a playlist); `ended` then says when it is over. */
  once = false;
  private rig: Rig; private due: Due[]; private jobs: (() => void)[];
  private i = 0; private loop = 0; private start = 0; private on = false; private aim = -1; private wanted = 0;
  constructor(readonly song: StudioSong, ctx: BaseAudioContext, dest: AudioNode) {
    this.gain = ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(dest);
    this.rig = { ctx, desk: new Desk(ctx, song, this.gain, ctx.currentTime), busy: [], dropped: 0, most: 0, noise: noiseBuf(ctx) };
    this.due = schedule(song); this.jobs = bufferJobs(ctx, song);
    recLoads(ctx, song).then(() => { this.loaded = true; }, () => { this.loaded = true; });   // without them, those parts are silent
  }
  private loaded = false;
  get ready() { return this.jobs.length === 0 && this.loaded; }
  update(level: number, fade: number) {
    const ctx = this.rig.ctx, now = ctx.currentTime;
    // Make buffers for at most ~8 ms a frame until all are ready.
    if (this.jobs.length) { const t0 = performance.now(); while (this.jobs.length && performance.now() - t0 < 8) this.jobs.pop()!(); if (this.jobs.length) return; }
    if (!this.loaded) return;
    if (level > 0) this.wanted = now;
    this.quiet = now - this.wanted;
    if (level !== this.aim) { this.aim = level; this.gain.gain.setTargetAtTime(level, now, fade); }
    const sp = stepSecs(this.song), L = this.song.steps * sp;
    if (level > 0 && !this.on) { this.on = true; this.seek(now, this.paused); }
    if (level === 0 && this.on && this.quiet > fade * 5) { this.on = false; this.paused = this.posAt(now); }
    if (!this.on) return;
    const next = () => this.start + this.loop * L + this.due[this.i].at * sp;
    if (this.once && this.loop >= 1) return;                      // played through once: let it ring out
    if (next() < now - 1) this.seek(now, this.posAt(now));         // the page was asleep: pick up from now
    for (;;) {
      if (this.once && this.loop >= 1) break;
      const t = next();
      if (t > now + StudioPlayer.LEAD) break;
      const d = this.due[this.i];
      if (t >= now - StudioPlayer.LATE) play(this.rig, d.ti, this.song.tracks[d.ti], d.e, Math.max(t, now), sp);
      if (++this.i >= this.due.length) { this.i = 0; this.loop++; }
    }
  }
  private paused = 0;
  /** A song played `once` has finished, and its last notes have rung on for a couple of seconds. */
  get ended() { return this.once && this.on && this.loop >= 1 && this.rig.ctx.currentTime > this.start + studioSeconds(this.song) + 2; }
  /** Carries on from `pos` seconds into the loop, a moment from now. */
  private seek(now: number, pos: number) {
    const sp = stepSecs(this.song);
    this.start = now + 0.1 - pos; this.loop = 0;
    this.i = this.due.findIndex(d => d.at * sp >= pos - 1e-6);
    if (this.i < 0) { this.i = 0; this.loop = 1; }
  }
  private posAt(now: number) { const L = studioSeconds(this.song); return (((now - this.start) % L) + L) % L; }
  stop() { this.gain.disconnect(); this.rig.desk.close(); }
}

/** Renders `loops` times round into an OfflineAudioContext (stereo), for measuring and for listening outside the game. */
export async function renderStudio(ctx: OfflineAudioContext, song: StudioSong, loops = 1, level = song.level) {
  const out = ctx.createGain(); out.connect(ctx.destination);
  const s = { ...song, level }, rig: Rig = { ctx, desk: new Desk(ctx, s, out, 0), busy: [], dropped: 0, most: 0, noise: noiseBuf(ctx) };
  for (const j of bufferJobs(ctx, s)) j();
  await recLoads(ctx, s);
  const due = schedule(s), sp = stepSecs(s), L = s.steps * sp, CH = 2;
  let k = 0, loop = 0;
  const ahead = (until: number) => {
    while (loop < loops) {
      const d = due[k], t = loop * L + d.at * sp;
      if (t >= until) return;
      play(rig, d.ti, s.tracks[d.ti], d.e, t, sp);
      if (++k >= due.length) { k = 0; loop++; }
    }
  };
  ahead(2 * CH);
  for (let c = 1; c * CH < ctx.length / ctx.sampleRate; c++) ctx.suspend(c * CH).then(() => { ahead((c + 2) * CH); ctx.resume(); });
  const buffer = await ctx.startRendering();
  return { buffer, dropped: rig.dropped, most: rig.most };
}
