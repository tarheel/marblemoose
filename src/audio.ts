/**
 * All sound is made on the spot with Web Audio: no sound files.
 * Browsers only let a page make sound after a touch, so nothing plays until unlock() has run.
 */

import { WALTZ, SONGS, DRUM_SOUNDS, isInstPart, readPart, type Song, type Voice, type Inst, type DrumSound, type Note } from './music';
export { WALTZ, readPart } from './music';
import { STUDIO_SONGS, LAND_SONG, CAROUSELS, jackSong, landPlaylist, landStyle, raceThemes } from './studio/songs';
import { StudioPlayer, bufferJobs, recLoads } from './studio/engine';
import { NightAnimals } from './nightSounds';
import { SfxBank, type PlayOpts, type Playing } from './sfx';
import { MARBLE_KINDS, type MarbleKind } from './core/constants';

/** Each marble material's knock recording (public/sfx); the made-up fallback goes by MARBLE_KINDS' `sound`. */
const CLACKS: Record<MarbleKind, string> = {
  glass: 'clack-glass', diamond: 'clack-glass', steel: 'clack-steel', bubble: 'clack-bubble', wood: 'clack-wood', cheese: 'clack-wood',
  stone: 'clack-stone', ice: 'clack-ice', slime: 'clack-slime', mud: 'clack-slime',
};

/** How loud a tune plays, before the player's music volume: the ambient tunes sit under the sound effects; the Ferris wheel's waltz is a feature. */
const AMBIENT_LEVEL = 0.6, WALTZ_LEVEL = 1, OLD_WALTZ_LEVEL = 0.35;
/** Studio music while building sits well under the race theme (about 9.5 dB), and both sit under the sound effects. */
const BUILD_LEVEL = 0.3, RACE_LEVEL = 0.9;
/** At most this many oscillators sounding music at once. A note that would go over is skipped; each step's notes are started loudest first, so the quietest go. */
const MUSIC_CAP = 36;

/** What the music voices need from the page's (or an offline) audio graph. */
interface Rig { ctx: BaseAudioContext; noise: AudioBuffer; vib: GainNode | null; busy: number[]; dropped: number; most: number }

/** One note of music, in any voice, sent to `out`. `len` is the written length in seconds. */
function note(rig: Rig, out: AudioNode, voice: Voice, freq: number, t: number, len: number, vol: number) {
  const ctx = rig.ctx;
  rig.busy = rig.busy.filter(end => end > t);
  const need = voice === 'pipe' ? 6 : voice === 'tick' ? 1 : 2;
  if (rig.busy.length + need > MUSIC_CAP) { rig.dropped++; return; }
  rig.most = Math.max(rig.most, rig.busy.length + need);
  const osc = (type: OscillatorType, f: number, stop: number) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(t); o.stop(stop); rig.busy.push(stop); return o;
  };
  const g = ctx.createGain(); g.connect(out);
  if (voice === 'pipe' || voice === 'chord' || voice === 'bass') {
    // The fairground organ. A pipe is mostly its own note with a little of the octave above; the tune's pipes are brighter and wobble slightly.
    const hold = Math.max(0.05, len - 0.03), stop = t + hold + 0.06;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.setValueAtTime(vol, t + hold); g.gain.linearRampToValueAtTime(0.0001, t + hold + 0.04);
    const mix: [OscillatorType, number, number][] = voice === 'pipe' ? [['square', 1, 0.22], ['triangle', 2, 0.3], ['sine', 1, 0.5]] : voice === 'chord' ? [['triangle', 1, 0.8], ['sine', 2, 0.2]] : [['triangle', 1, 0.7], ['sine', 0.5, 0.5]];
    for (const [type, times, level] of mix) {
      const o = osc(type, freq * times, stop), og = ctx.createGain(); og.gain.value = level;
      if (voice === 'pipe') { const wob = osc('sine', 5.5, stop), depth = ctx.createGain(); depth.gain.value = freq * times * 0.004; wob.connect(depth).connect(o.frequency); }
      o.connect(og).connect(g);
    }
  } else if (voice === 'flute') {
    // A soft flute: a sine with a little triangle for breath, a gentle swell in and out, and the shared vibrato.
    const hold = Math.max(0.08, len - 0.05), stop = t + hold + 0.3;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.07);
    g.gain.setValueAtTime(vol, t + hold); g.gain.linearRampToValueAtTime(0.0001, t + hold + 0.25);
    const a = osc('sine', freq, stop), b = osc('triangle', freq, stop), bg = ctx.createGain(); bg.gain.value = 0.25;
    if (!rig.vib) { const lfo = ctx.createOscillator(); lfo.frequency.value = 4.8; rig.vib = ctx.createGain(); rig.vib.gain.value = 7; lfo.connect(rig.vib); lfo.start(); }
    rig.vib.connect(a.detune); rig.vib.connect(b.detune);
    a.connect(g); b.connect(bg).connect(g);
  } else if (voice === 'pad') {
    // A pad: two triangles a hair apart, so they shimmer slowly against each other; slow to come and slow to go.
    const rise = Math.min(0.5, len / 3), hold = Math.max(rise, len - 0.1), stop = t + hold + 0.9;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + rise);
    g.gain.setValueAtTime(vol, t + hold); g.gain.linearRampToValueAtTime(0.0001, t + hold + 0.8);
    osc('triangle', freq * 1.004, stop).connect(g); osc('triangle', freq / 1.004, stop).connect(g);
  } else if (voice === 'bell') {
    // A bell or glockenspiel bar: a pure tone that rings away, with a bright clangy overtone that dies fast.
    const ring = Math.min(1.3, Math.max(0.5, len * 1.5)), stop = t + ring + 0.02, clang = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + ring);
    clang.gain.setValueAtTime(0.0001, t); clang.gain.exponentialRampToValueAtTime(vol * 0.25, t + 0.003); clang.gain.exponentialRampToValueAtTime(0.0003, t + 0.25);
    clang.connect(out);
    osc('sine', freq, stop).connect(g); osc('sine', freq * 2.76, t + 0.27).connect(clang);
  } else if (voice === 'pluck') {
    // A plucked string: a triangle that dies away quickly, with an octave that dies quicker.
    const ring = Math.min(0.45, len + 0.15), stop = t + ring + 0.02, top = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + ring);
    top.gain.setValueAtTime(0.0001, t); top.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.003); top.gain.exponentialRampToValueAtTime(0.0003, t + 0.12);
    top.connect(out);
    osc('triangle', freq, stop).connect(g); osc('sine', freq * 2, t + 0.14).connect(top);
  } else {
    // A tick: a click of noise through a band filter; the note's pitch sets how bright it is.
    const dur = freq > 1500 ? 0.03 : 0.05, src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = rig.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 2.5;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(f).connect(g); src.start(t, Math.random()); src.stop(t + dur + 0.01); rig.busy.push(t + dur + 0.01);
  }
}

/* ---------- The white-elephant game's instruments, ported ----------
 * Songs made from MIDI files (tools/midi2song.py) use the instruments of the white-elephant game's
 * player: its `tone` and `noise` helpers, its ten instruments and six drums, ported line for line so
 * a song sounds the same in both. Left out: that game's "high" effects (pitch sag, wobble, echo),
 * which only one of its rooms uses, and its "laptop builds" (plainer arrangements).
 */

interface ToneOpts { a?: number; r?: number; decay?: number; lp?: number; q?: number; det?: number; to?: number; vib?: number; vibd?: number }
/** Its `tone`: one oscillator through an optional low-pass, a short attack, then a hold and release or, with `decay`, a ring that dies away. */
function weTone(rig: Rig, out: AudioNode, type: OscillatorType, f: number, t: number, d: number, v: number, o: ToneOpts = {}) {
  const c = rig.ctx, osc = c.createOscillator(), gn = c.createGain(), a = o.a || 0.006, r = o.r || 0.04;
  osc.type = type; osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d);
  if (o.det) osc.detune.value = o.det;
  let node: AudioNode = osc;
  if (o.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = o.lp; fl.Q.value = o.q || 0.7; osc.connect(fl); node = fl; }
  const end = o.decay ? t + Math.max(d, o.decay) : t + d + r;
  gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + a);
  if (o.decay) gn.gain.exponentialRampToValueAtTime(0.0001, end);
  else { gn.gain.setValueAtTime(v, Math.max(t + a, t + d)); gn.gain.linearRampToValueAtTime(0.0001, end); }
  node.connect(gn); gn.connect(out);
  if (o.vib) {
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib;
    lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(o.vibd || 10, t + Math.min(d, 0.3));
    l.connect(lg); lg.connect(osc.detune); l.start(t); l.stop(end + 0.05); rig.busy.push(end + 0.05);
  }
  osc.start(t); osc.stop(end + 0.05); rig.busy.push(end + 0.05);
}
/** Its `noise`: a burst of noise through a band-pass (or, with `hp`, a high-pass) that dies away over `d`. */
function weNoise(rig: Rig, out: AudioNode, t: number, d: number, v: number, o: { bp?: number; hp?: number; q?: number }) {
  const c = rig.ctx, src = c.createBufferSource(), gn = c.createGain(), fl = c.createBiquadFilter();
  src.buffer = rig.noise; src.loop = true;
  fl.type = o.hp ? 'highpass' : 'bandpass'; fl.frequency.value = o.hp || o.bp || 1000; fl.Q.value = o.q || 0.8;
  gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
  src.connect(fl).connect(gn).connect(out); src.start(t); src.stop(t + d + 0.02); rig.busy.push(t + d + 0.02);
}

/** Oscillators (and noise sources) each instrument and drum uses, for the cap. */
const INST_OSC: Record<Inst, number> = { sax: 3, bell: 2, ep: 2, organ: 4, harp: 2, marimba: 2, sq: 1, bass: 2, pad: 2, sitar: 2 };
const DRUM_OSC: Record<DrumSound, number> = { k: 1, s: 2, c: 1, h: 1, r: 1, p: 1 };
/** How loud each drum is for its `v`, so the cap drops the quietest sounds first. */
const DRUM_LOUD: Record<DrumSound, number> = { k: 1, s: 0.7, c: 0.3, h: 0.35, r: 0.22, p: 0.6 };

/** Whether `need` more oscillators fit under the cap at time `t` (counts the drop if not). */
function room(rig: Rig, t: number, need: number) {
  rig.busy = rig.busy.filter(end => end > t);
  if (rig.busy.length + need > MUSIC_CAP) { rig.dropped++; return false; }
  rig.most = Math.max(rig.most, rig.busy.length + need);
  return true;
}

/** One note on a white-elephant instrument. `d` is the written length in seconds, `v` the loudness. */
function instNote(rig: Rig, out: AudioNode, inst: Inst, f: number, t: number, d: number, v: number) {
  if (!(v > 0) || !room(rig, t, INST_OSC[inst])) return;
  const T = (type: OscillatorType, ff: number, dd: number, vv: number, o?: ToneOpts) => weTone(rig, out, type, ff, t, dd, vv, o);
  switch (inst) {
    case 'sax': T('sawtooth', f, d * 0.94, v, { lp: 1500, q: 3, a: 0.05, r: 0.13, vib: 5.4, vibd: 15 }); T('square', f, d * 0.94, v * 0.22, { lp: 900, a: 0.06, r: 0.1 }); break;
    case 'bell': T('sine', f, d, v, { decay: 1.1 }); T('sine', f * 3, d, v * 0.16, { decay: 0.3 }); break;
    case 'ep': T('triangle', f, d, v, { decay: 0.9 }); T('sine', f * 2, d, v * 0.2, { decay: 0.25 }); break;
    case 'organ': T('sine', f, d, v, { a: 0.02, r: 0.08, vib: 6, vibd: 9 }); T('sine', f * 2, d, v * 0.35, { a: 0.02, r: 0.08 }); T('triangle', f * 3, d, v * 0.08, { a: 0.02, r: 0.06 }); break;
    case 'harp': T('sawtooth', f, d, v * 0.55, { decay: 0.5, lp: 3400 }); T('square', f * 2, d, v * 0.1, { decay: 0.18 }); break;
    case 'marimba': T('sine', f, d, v, { decay: 0.32 }); T('sine', f * 4, d, v * 0.14, { decay: 0.07 }); break;
    case 'sq': T('square', f, d * 0.9, v, { lp: 2800, r: 0.03 }); break;
    case 'bass': T('triangle', f, d * 0.9, v, { r: 0.05 }); T('sine', f, d * 0.9, v * 0.6, { r: 0.05 }); break;
    case 'pad': T('sawtooth', f, d, v * 0.5, { lp: 700, a: 0.5, r: 0.6, det: 8 }); T('sawtooth', f, d, v * 0.5, { lp: 700, a: 0.5, r: 0.6, det: -8 }); break;
    case 'sitar': T('sawtooth', f, d, v * 0.6, { decay: 1.4, lp: 2200, q: 9 }); T('sawtooth', f * 1.006, d, v * 0.4, { decay: 1.1, lp: 1500, q: 6 }); break;
  }
}

/** One drum hit: kick, snare, click, hi-hat, ride, pop. */
function drumHit(rig: Rig, out: AudioNode, k: DrumSound, t: number, v: number) {
  if (!(v > 0) || !room(rig, t, DRUM_OSC[k])) return;
  switch (k) {
    case 'k': weTone(rig, out, 'sine', 130, t, 0.13, v, { to: 42, decay: 0.16 }); break;
    case 's': weNoise(rig, out, t, 0.13, v * 0.7, { bp: 1900 }); weTone(rig, out, 'triangle', 190, t, 0.06, v * 0.4, { to: 120 }); break;
    case 'h': weNoise(rig, out, t, 0.03, v * 0.35, { hp: 7000 }); break;
    case 'r': weNoise(rig, out, t, 0.22, v * 0.22, { hp: 8500 }); break;
    case 'c': weTone(rig, out, 'square', 820, t, 0.02, v * 0.3, { decay: 0.04, lp: 3000 }); break;
    case 'p': weNoise(rig, out, t, 0.1, v * 0.6, { bp: 1300, q: 1.5 }); break;
  }
}

/* ---------- Playing a tune ---------- */

/** One part, ready to play: its notes by the step they start on, and, for white-elephant parts, the instrument and volume curve. */
interface Track {
  steps: number; at: Map<number, Note[]>; vol: number; voice?: Voice; inst?: Inst;
  /** Volume-curve points by the step they fall in: [fraction of the step, level]. */
  cc?: Map<number, [number, number][]>;
  /** The curve's level at the start of each step. */
  ccStep?: Float32Array;
}
interface Tune { song: Song; steps: number; tracks: Track[]; drums: [DrumSound, string][]; drumVol: number }

function parse(song: Song): Tune {
  const tracks = song.parts.map((p): Track => {
    const { notes, steps } = readPart(p.ev), at = new Map<number, Note[]>();
    for (const n of notes) { const l = at.get(n.at); if (l) l.push(n); else at.set(n.at, [n]); }
    if (!isInstPart(p)) return { steps, at, vol: p.vol, voice: p.voice };
    const tr: Track = { steps, at, vol: p.vol, inst: p.inst };
    if (p.cc?.length) {
      // As the white-elephant player reads `cc`: each point lands in its step, round the loop; between points the level holds.
      const cc = [...p.cc].sort((x, y) => x[0] - y[0]); tr.cc = new Map(); tr.ccStep = new Float32Array(steps);
      for (const [s0, v] of cc) { const k = Math.floor(s0) % steps, l = tr.cc.get(k); if (l) l.push([s0 - Math.floor(s0), v]); else tr.cc.set(k, [[s0 - Math.floor(s0), v]]); }
      for (let i = 0; i < steps; i++) { let v = cc[0][1]; for (const [s0, val] of cc) { if (s0 <= i) v = val; else break; } tr.ccStep[i] = v; }
    }
    return tr;
  });
  const drums = song.drums ? DRUM_SOUNDS.filter(k => song.drums![k]).map(k => [k, song.drums![k]!] as [DrumSound, string]) : [];
  return { song, steps: tracks[0].steps, tracks, drums, drumVol: song.drums?.vol ?? 0 };
}

/** Where each part's notes go. Game tunes play straight into `out`; white-elephant songs go through the song's own volume (and low-pass), and each part with a volume curve through its own fader. */
interface Wires { parts: AudioNode[]; buses: (GainNode | null)[]; drums: AudioNode }
function wire(ctx: BaseAudioContext, out: AudioNode, tune: Tune, step = 0): Wires {
  const { song } = tune;
  if (!tune.tracks.some(tr => tr.inst) && !tune.drums.length) return { parts: tune.tracks.map(() => out), buses: tune.tracks.map(() => null), drums: out };
  let head: AudioNode = out;
  if (song.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = song.lp; f.connect(head); head = f; }
  const g = ctx.createGain(); g.gain.value = song.vol ?? 1; g.connect(head); head = g;
  const buses = tune.tracks.map(tr => {
    if (!tr.ccStep) return null;
    const b = ctx.createGain(); b.gain.value = tr.ccStep[step % tr.steps]; b.connect(head); return b;
  });
  return { parts: buses.map(b => b ?? head), buses, drums: head };
}

/**
 * Every note of a tune that starts on sixteenth `step` (counted from the start, round and round;
 * each part and drum row goes round on its own length, as in the white-elephant player). When the
 * oscillator cap is reached, the quietest of the step's notes are the ones dropped.
 */
function playStep(rig: Rig, w: Wires, tune: Tune, step: number, t: number, sixteenth: number) {
  const { song } = tune;
  if (song.swing && step % 4 === 2) t += sixteenth * 2 * song.swing;
  const due: [number, () => void][] = [];
  tune.tracks.forEach((tr, i) => {
    const at = step % tr.steps, bus = w.buses[i];
    if (bus && tr.cc) for (const [fr, val] of tr.cc.get(at) ?? []) bus.gain.setTargetAtTime(val, t + fr * sixteenth, 0.008);
    const notes = tr.at.get(at); if (!notes) return;
    const out = w.parts[i], cc = tr.ccStep ? tr.ccStep[at] : 1;
    for (const n of notes) for (const f of n.freqs) {
      const v = tr.vol * n.vel, len = n.len * sixteenth;
      due.push([v * cc, tr.inst ? () => instNote(rig, out, tr.inst!, f, t, len, v) : () => note(rig, out, tr.voice!, f, t, len, v)]);
    }
  });
  for (const [k, pat] of tune.drums) {
    const ch = pat[step % pat.length], lv = ch === 'x' ? 1 : ch >= '1' && ch <= '9' ? +ch / 10 : 0;
    if (lv) { const v = tune.drumVol * lv; due.push([v * DRUM_LOUD[k], () => drumHit(rig, w.drums, k, t, v)]); }
  }
  if (due.length > 1) due.sort((x, y) => y[0] - x[0]);
  for (const [, play] of due) play();
}

/**
 * Plays a whole tune `loops` times into `out`, starting at `t0`: for listening to it outside the game
 * (an OfflineAudioContext in a test page). Uses the same voices as the game.
 */
export function renderSong(ctx: BaseAudioContext, out: AudioNode, song: Song, t0 = 0, loops = 1, level = (song.id === WALTZ.id ? OLD_WALTZ_LEVEL : AMBIENT_LEVEL) * song.level, noise?: AudioBuffer) {
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const rig: Rig = { ctx, noise, vib: null, busy: [], dropped: 0, most: 0 }, tune = parse(song), sixteenth = 60 / song.bpm / 4, g = ctx.createGain();
  g.gain.value = level; g.connect(out);
  const w = wire(ctx, g, tune);
  for (let s = 0; s < tune.steps * loops; s++) playStep(rig, w, tune, s, t0 + s * sixteenth, sixteenth);
  return { dropped: rig.dropped, most: rig.most };     // notes skipped for the oscillator cap, and the most oscillators at once
}

/**
 * The same, for long songs: renders `loops` times round in an OfflineAudioContext, lining notes up a
 * few seconds ahead as the render goes (as the game does), instead of all at once. Scheduling a whole
 * long song up front leaves the render tens of thousands of waiting nodes to step through and makes it
 * crawl. Returns the rendered audio with the cap's counts.
 */
export async function renderSongOffline(ctx: OfflineAudioContext, out: AudioNode, song: Song, loops = 1, level = (song.id === WALTZ.id ? OLD_WALTZ_LEVEL : AMBIENT_LEVEL) * song.level) {
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const rig: Rig = { ctx, noise, vib: null, busy: [], dropped: 0, most: 0 }, tune = parse(song), sixteenth = 60 / song.bpm / 4, g = ctx.createGain();
  g.gain.value = level; g.connect(out);
  const w = wire(ctx, g, tune), total = tune.steps * loops, CHUNK = 2;
  let s = 0;
  const ahead = (until: number) => { while (s < total && s * sixteenth < until) { playStep(rig, w, tune, s, s * sixteenth, sixteenth); s++; } };
  ahead(2 * CHUNK);
  for (let k = 1; k * CHUNK < ctx.length / ctx.sampleRate; k++) ctx.suspend(k * CHUNK).then(() => { ahead((k + 2) * CHUNK); ctx.resume(); });
  const buffer = await ctx.startRendering();
  return { buffer, dropped: rig.dropped, most: rig.most };
}

/**
 * One tune being played: its own fader, and where it has got to. It lines notes up a little ahead
 * of time, so the beat does not depend on the frame rate. When it is not wanted it fades out and,
 * a little later, stops; wanted again, it picks up where it stopped.
 */
class Player {
  readonly tune: Tune;
  readonly gain: GainNode;
  private wires: Wires;
  private step = 0; private time = 0; private on = false; private aim = -1;
  private wanted = 0;     // when it was last wanted, on the audio clock
  quiet = 0;              // seconds since then
  constructor(readonly song: Song, private rig: Rig, dest: AudioNode) {
    this.tune = parse(song);
    this.gain = rig.ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(dest);
    this.wires = wire(rig.ctx, this.gain, this.tune);
  }
  /** Call every frame. `level` 0 fades it out; `fade` is the time constant of the fade, in seconds. */
  update(level: number, fade: number, pace = 1) {
    const ctx = this.rig.ctx, now = ctx.currentTime;
    if (level > 0) this.wanted = now;
    this.quiet = now - this.wanted;
    if (level !== this.aim) { this.aim = level; this.gain.gain.setTargetAtTime(level, now, fade); }
    if (level > 0 && !this.on) { this.on = true; this.time = now + 0.08; }
    if (level === 0 && this.on && this.quiet > fade * 5) this.on = false;
    if (!this.on) return;
    const sixteenth = 60 / (this.song.bpm * pace) / 4;
    if (this.time < now - 0.3) this.time = now + 0.05;        // the page was asleep: pick up from now
    while (this.time < now + 0.25) { playStep(this.rig, this.wires, this.tune, this.step, this.time, sixteenth); this.step++; this.time += sixteenth; }
  }
  stop() { this.gain.disconnect(); }
}

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private out: GainNode | null = null;       // everything; silent when muted
  /** The sound effects' fader (every effect plays into this). */
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;  // the music's fader
  /** Marblebot's voice (src/voice.ts), into the main output so Sound off silences it too. */
  private voiceBus: GainNode | null = null;
  private askBus: GainNode | null = null;
  /** The music's share while Marblebot talks (1 when quiet). */
  private duckF = 1;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollTone: BiquadFilterNode | null = null;
  muted = false;
  /** Recorded sound effects (src/sfx.ts), loaded on the first touch; until then, and for any that fail, the made-up sounds play. */
  private bank = new SfxBank();
  /** False to always use the made-up sounds (tools/sfx/loudness.html measures them). */
  recorded = true;
  /** Plays a recorded sound effect through the effects fader; false if it is not loaded, so the caller makes its own. */
  private rec(name: string, o: PlayOpts = {}) {
    return this.recorded && !!this.ctx && !!this.master && !!this.bank.play(this.ctx, this.master, name, o);
  }
  /** Recorded loops that run all the time and are turned up and down (rolling marbles, the coaster's roar), by name. */
  private loops = new Map<string, Playing>();
  /**
   * Sets a running recorded loop to `level` (times its manifest gain) and playback `rate`, starting it the first time.
   * False if the recording has not loaded, so the caller drives its made-up sound instead.
   */
  private loopRec(name: string, level: number, rate: number, glide = 0.1) {
    if (!this.recorded || !this.ctx || !this.master || !this.bank.has(name)) return false;
    let p = this.loops.get(name);
    if (!p) { p = this.bank.play(this.ctx, this.master, name, { loop: true, exact: true, vol: 0 })!; this.loops.set(name, p); }
    const t = this.ctx.currentTime;
    p.gain.gain.setTargetAtTime(this.bank.gain(name) * level, t, glide);
    p.src.playbackRate.setTargetAtTime(rate, t, glide);
    return true;
  }
  /** Loudness of music and of sound effects, 0..1 (from the settings). */
  musicVol = 0.5; sfxVol = 1;
  /** The ambient tune chosen in the settings, by id, or 'off'. */
  songId = 'meadow';
  private rig: Rig | null = null;
  private ambient: Player | StudioPlayer | null = null;     // the chosen tune
  private leaving: (Player | StudioPlayer)[] = [];            // tunes fading out after a change of tune
  private waltz: StudioPlayer | null = null; // the Ferris wheel's tune
  private waltzPace = 1;
  private waltzKey = 0;       // semitones the waltz is lifted (the full Ferris wheel's secret, src/secrets3d.ts)
  private boxes: StudioPlayer[] = [];        // jack-in-the-box tunes playing

  /**
   * Call from every kind of touch, click and key press. Safari only lets sound start from some of
   * them (touchend and click, not pointerdown), and can pause it again ("interrupted"), so each one tries.
   */
  unlock() {
    if (this.ctx) { const c = this.ctx as AudioContext; if (c.state !== 'running' && c.resume) c.resume().catch(() => {}); this.bank.load(c); return; }
    try {
      const Ctx: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.attach(ctx);
      this.bank.load(ctx);
      // Older iPads only wake the sound once something has actually played inside the touch.
      const blip = ctx.createBufferSource(); blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); blip.connect(ctx.destination); blip.start(0);
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { this.ctx = null; }
  }

  /** Builds the sound graph on `ctx`. The game calls it from unlock(); an offline context can be passed to listen to sounds outside the game. */
  attach(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = this.muted ? 0 : 0.6; this.out.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = this.sfxVol; this.master.connect(this.out);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol; this.musicBus.connect(this.out);
    this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 1.3; this.voiceBus.connect(this.out);
    // "Read it to me" is asked for out loud, so it is heard even with the sound off: its own way out, round the mute.
    this.askBus = ctx.createGain(); this.askBus.gain.value = 1.3 * 0.6; this.askBus.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.rig = { ctx, noise: this.noise, vib: null, busy: [], dropped: 0, most: 0 };
    this.readyJack();
    // A rumble that runs all the time and is turned up and down with how fast marbles are rolling.
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    this.rollTone = ctx.createBiquadFilter(); this.rollTone.type = 'lowpass'; this.rollTone.frequency.value = 300;
    this.rollGain = ctx.createGain(); this.rollGain.gain.value = 0;
    src.connect(this.rollTone).connect(this.rollGain).connect(this.master);
    src.start();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.02);
  }

  /** Music and sound-effect loudness, 0..1 each. */
  setVolumes(music: number, sfx: number) {
    this.musicVol = Math.max(0, Math.min(1, music)); this.sfxVol = Math.max(0, Math.min(1, sfx));
    if (!this.ctx) return;
    this.musicBus!.gain.setTargetAtTime(this.musicVol * this.duckF, this.ctx.currentTime, 0.05);
    this.master!.gain.setTargetAtTime(this.sfxVol, this.ctx.currentTime, 0.05);
  }

  /**
   * For the toys' secrets (src/secretSounds.ts): the context, the effects fader, a recording by name (false if not loaded)
   * and a quick tone, all through the effects fader. Null before the first touch.
   */
  /** The Ferris wheel's waltz up `semis` semitones (0 puts it back): it starts again in the new key. */
  waltzLift(semis: number) {
    if (semis === this.waltzKey) return;
    this.waltzKey = semis;
    if (this.waltz) { this.leaving.push(this.waltz); this.waltz = null; }
  }
  fx(): { ctx: BaseAudioContext; out: AudioNode; noise: AudioBuffer | null; style: string; rec: (name: string, o?: PlayOpts) => boolean; tone: (type: OscillatorType, from: number, to: number, peak: number, decay: number, delay?: number) => void } | null {
    if (!this.ctx || !this.master) return null;
    return { ctx: this.ctx, out: this.master, noise: this.noise, style: this.style, rec: (n, o) => this.rec(n, o), tone: (...a) => this.tone(...a) };
  }

  /** Where Marblebot's voice plays (src/voice.ts): the context and its fader; null before the first touch. */
  voiceOut(asked = false): { ctx: BaseAudioContext; bus: AudioNode } | null {
    const bus = asked && this.muted ? this.askBus : this.voiceBus;
    return this.ctx && bus ? { ctx: this.ctx, bus } : null;
  }
  /** The music dips while Marblebot talks, and comes back after. */
  duck(on: boolean) {
    this.duckF = on ? 0.35 : 1;
    if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicVol * this.duckF, this.ctx.currentTime, on ? 0.05 : 0.4);
  }

  /** Chooses the ambient tune by id ('off' for none). The old one fades out as the new one fades in, from its start. */
  setSong(id: string) { this.songId = id === LAND_SONG || SONGS.some(s => s.id === id) || STUDIO_SONGS.some(s => s.id === id) ? id : 'off'; }

  /** The playlist for 'land' (LAND_SONG): songs that suit the scenery skin and map, played in turn. */
  private landList: string[] = [];
  private landKey = '';
  private landIx = Math.floor(Math.random() * 64);
  private raceList: string[] = [];
  private landSkin = 'meadow';
  private landMap = '';
  private isNight = false;                     // after dark the land plays its calmer night playlist
  private pendingList: string[] | null = null; // the other playlist, waiting for the song playing now to end
  private style = 'meadow';                    // the land's style: the Ferris wheel and the jack-in-the-box play in it
  private raceIx = 0;                         // races take the themes in turn
  private race: StudioPlayer | null = null;   // the race theme, while marbles race
  private calmFor = 99;                       // seconds since the last race
  /** Tells the music which land is showing (skin and map ids); a new playlist starts from its best song. */
  setLand(skin: string, map: string) {
    const key = skin + '/' + map; if (key === this.landKey) return;
    this.landKey = key; this.landSkin = skin; this.landMap = map; this.pendingList = null;
    this.landList = landPlaylist(skin, map, this.isNight); this.landIx = 0; this.raceList = raceThemes(skin, map);
    this.style = landStyle(skin, map); this.readyJack();
  }

  /**
   * Night sounds for each land style, after dark: crickets that come and go or a soft wind, and rarely a call: the owl,
   * or a few seconds of a longer recording (`chorus`: frogs) swelling and fading. Kept quiet. Space has no air, so none.
   */
  private static readonly NIGHT: Record<string, { loop: string; vol: number; calls?: { name: string; vol: number; chorus?: boolean }[] }> = {
    meadow: { loop: 'night-crickets', vol: 0.06, calls: [{ name: 'owl', vol: 0.22 }, { name: 'night-meadow', vol: 0.12, chorus: true }] },
    desert: { loop: 'night-crickets', vol: 0.05 },
    candy: { loop: 'night-crickets', vol: 0.04 },
    snow: { loop: 'night-snow', vol: 0.35, calls: [{ name: 'owl', vol: 0.2 }] },
    island: { loop: 'night-crickets', vol: 0.05, calls: [{ name: 'night-island', vol: 0.12, chorus: true }] },
  };
  private nightLoop: { name: string; p: Playing } | null = null;
  private animals = new NightAnimals();
  /**
   * How dark it is (0 day, 1 night; view.day.night). Night sounds fade in as it gets dark, and once it is properly
   * night the land's music turns to its night playlist (when the song playing now ends). Call every frame.
   */
  night(level: number, dt: number) {
    const was = this.isNight;
    if (!this.isNight && level > 0.65) this.isNight = true;
    else if (this.isNight && level < 0.35) this.isNight = false;
    if (was !== this.isNight && this.landKey) {
      const list = landPlaylist(this.landSkin, this.landMap, this.isNight);
      if (this.ambient) this.pendingList = list; else { this.landList = list; this.landIx = 0; }
    }
    const ctx = this.ctx; if (!ctx || !this.master || !this.recorded) return;
    const spec = Sound.NIGHT[this.style], k = Math.max(0, Math.min(1, (level - 0.3) / 0.6)), t = ctx.currentTime;
    const want = spec && k > 0 && this.bank.has(spec.loop) ? spec.loop : null;
    if (this.nightLoop && this.nightLoop.name !== want) {
      const old = this.nightLoop; old.p.gain.gain.setTargetAtTime(0, t, 0.6); old.p.src.stop(t + 4); this.nightLoop = null;
    }
    if (want && !this.nightLoop) this.nightLoop = { name: want, p: this.bank.play(ctx, this.master, want, { loop: true, exact: true, vol: 0 })! };
    const called = k > 0.8 && this.animals.step(dt);
    if (this.nightLoop && spec) {
      const singing = want === 'night-crickets' ? this.animals.crickets : 1;   // a spell swells and dies away over a few seconds
      this.nightLoop.p.gain.gain.setTargetAtTime(this.bank.gain(want!) * spec.vol * k * singing, t, 1.6);
    }
    if (called && spec?.calls) {
      const c = spec.calls[Math.floor(Math.random() * spec.calls.length)], vol = c.vol * (0.6 + 0.4 * Math.random());
      this.bank.play(ctx, this.master, c.name, c.chorus ? { vol, exact: true, offset: Math.random() * 3, dur: 6, fadeIn: 2, fadeOut: 2.5 } : { vol });
    }
  }

  /** level 0..1: how much rolling is going on. */
  private windGain: GainNode | null = null;
  private windTone: BiquadFilterNode | null = null;
  private windRec: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  /** A tornado's roar, 0..1: a low howl of wind that rises and swirls in pitch. Call every frame. */
  wind(level: number) {
    if (this.recorded && this.ctx && this.master && this.bank.has('wind')) {
      const t = this.ctx.currentTime, l = Math.max(0, Math.min(1, level));
      this.windRec ??= this.bank.play(this.ctx, this.master, 'wind', { loop: true, exact: true, vol: 0 });
      this.windRec!.gain.gain.setTargetAtTime(this.bank.gain('wind') * l, t, 0.3);
      this.windRec!.src.playbackRate.setTargetAtTime(0.85 + 0.3 * l, t, 0.3);
      this.windGain?.gain.setTargetAtTime(0, t, 0.3);
      return;
    }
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
    if (this.loopRec('roll', l, 0.85 + 0.35 * l, 0.08)) { this.rollGain.gain.setTargetAtTime(0, t, 0.08); return; }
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

  /** A marble landing in water: a short hiss of spray and a little falling plop. `strength` 0..1 is how fast it fell. */
  splash(strength = 1) {
    if (this.rec('splash', { vol: 0.3 + 0.7 * Math.max(0, Math.min(1, strength)) })) return;
    const s = 0.3 + 0.7 * Math.max(0, Math.min(1, strength));
    this.burst('bandpass', 1400 + 900 * Math.random(), 0.35 * s, 0.22 + 0.12 * s, 0.9);
    this.tone('sine', 520 + 120 * Math.random(), 170, 0.28 * s, 0.16);
    this.tone('sine', 900, 380, 0.08 * s, 0.08, 0.05);
  }

  /** The trampoline: a springy boing that bends up in pitch, then wobbles; each bounce a little higher than the one before. `which` 2 is the big throw: lower, longer, swooping higher. */
  boing(which = 0, strength = 1) {
    if (this.rec('boing', { rate: which >= 2 ? 0.75 : Math.pow(1.12, which), vol: (0.25 + 0.5 * Math.max(0, Math.min(1, strength))) / 0.75 })) return;
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const L = which >= 2 ? 1.8 : 1, t = ctx.currentTime, base = which >= 2 ? 110 : 150 * Math.pow(1.19, which), s = 0.25 + 0.5 * Math.max(0, Math.min(1, strength));
    const o = ctx.createOscillator(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(base, t); o.frequency.exponentialRampToValueAtTime(base * 2.3 * Math.sqrt(L), t + 0.12 * L); o.frequency.exponentialRampToValueAtTime(base * 1.6 * L, t + 0.5 * L);
    wob.frequency.value = 11; depth.gain.setValueAtTime(base * 0.25, t); depth.gain.exponentialRampToValueAtTime(1, t + 0.5 * L);
    wob.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.55 * L);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.6 * L); wob.start(t); wob.stop(t + 0.6 * L);
    this.tone('sine', 90, 50, 0.3 * s, 0.1);
  }

  /** A bullfrog's croak: a low, buzzy sawtooth pulsed fast, falling a little. `which` varies the pitch hop to hop. */
  croak(which = 0) {
    if (this.rec('croak', { rate: [1, 0.92, 1.08][which % 3] })) return;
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

  /** A rubber duck's quack: a nasal buzz, bent down in pitch, through a resonant band. */
  quack() {
    if (this.rec('quack')) return;
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(240, t + 0.18);
    f.type = 'bandpass'; f.frequency.setValueAtTime(1300, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.18); f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.02); g.gain.setValueAtTime(0.6, t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(f).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.25);
  }

  /** A squeeze toy's squeak, as the rubber duck wobbles over: a whistle that slides up and back down. */
  squeeze() {
    if (this.rec('squeeze')) return;
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(1500, t + 0.12); o.frequency.exponentialRampToValueAtTime(1100, t + 0.3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.03); g.gain.setValueAtTime(0.12, t + 0.22); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.36);
  }

  /** A cable car's cabin leaving the bottom station: a soft two-note chime. */
  chime() { if (this.rec('chime')) return; this.tone('sine', 1047, 1040, 0.08, 0.5); this.tone('sine', 784, 780, 0.07, 0.6, 0.18); }

  /** A volcano rumbling: low filtered noise swelling for `secs`. */
  rumble(secs = 1.4, fadeIn = secs, vol = 1) {
    if (this.rec('rumble', { loop: true, exact: true, dur: secs + 0.3, fadeIn, fadeOut: 0.3, vol })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.value = 120; f.Q.value = 3;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + secs); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.3);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.35);
  }

  /** A volcano blowing: a deep boom and a hiss of steam. */
  erupt() {
    if (this.rec('erupt')) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sine', 110, 35, 0.9, 0.9);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'highpass'; f.frequency.value = 1500;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 1.25);
  }

  /**
   * Disasters: a meteor coming in, a roaring whoosh that falls in pitch and swells over `secs` until it lands. Under it,
   * from the moment it appears, the roar of a burning rock tearing through the air (the fire and rumble recordings,
   * swelling), so the whole flight is heard and not only its end.
   */
  whoosh(secs = 1.4) {
    this.rec('fire', { loop: true, exact: true, rate: 0.7, dur: secs + 0.15, fadeIn: secs * 0.6, fadeOut: 0.15, vol: 2.2 });
    this.rec('rumble', { loop: true, exact: true, dur: secs + 0.15, fadeIn: secs * 0.8, fadeOut: 0.15, vol: 1.2 });
    const peak = this.bank.secs('whoosh') - 0.5;     // the recording ends half a second after its loudest moment, the landing
    if (this.ctx && this.rec('whoosh', { exact: true, at: this.ctx.currentTime + Math.max(0, secs - peak), offset: Math.max(0, peak - secs) })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(260, t + secs);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55, t + secs); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.08);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.1);
    this.tone('sawtooth', 700, 120, 0.05, secs);
  }

  /** Rebuild played backward: a whoosh rising over `secs` as the pieces fly back up, and a soft clunk as they click into place. */
  rewind(secs = 1.8) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(280, t); f.frequency.exponentialRampToValueAtTime(2600, t + secs);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + secs * 0.8); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.05);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + secs + 0.1);
    if (!this.rec('clunk', { at: t + secs - 0.05, vol: 0.7 })) this.tone('sine', 300, 180, 0.3, 0.12, secs);
  }

  /** Disasters: a big impact, a deep thud that drops away under a rumble of dirt. */
  boom() {
    if (this.rec('boom')) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sine', 95, 24, 1, 1.6); this.tone('triangle', 60, 30, 0.5, 1.1);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(90, t + 1.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.8, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 2.3);
  }

  /** Disasters: the warning siren or alarm now sounding (core/disasters.ts SIRENS), so a Rebuild can stop it. */
  private sirenOn: Playing | null = null;
  /** Disasters: sounds the warning `name` (a recording; there is no made-up one), fading in and out over its length. */
  siren(name: string) {
    this.stopSiren();
    if (!this.recorded || !this.ctx || !this.master || this.muted) return;
    const secs = this.bank.secs(name); if (!secs) return;
    this.sirenOn = this.bank.play(this.ctx, this.master, name, { exact: true, fadeIn: 0.3, fadeOut: 1.5, dur: secs });
  }
  stopSiren() {
    const p = this.sirenOn; this.sirenOn = null;
    if (!p || !this.ctx) return;
    const t = this.ctx.currentTime;
    p.gain.gain.cancelScheduledValues(t); p.gain.gain.setTargetAtTime(0, t, 0.15);
    try { p.src.stop(t + 0.6); } catch { /* already stopped */ }
  }

  /** Disasters: rain for `secs` (the lightning storm), easing in and out. */
  rain(secs: number) { this.rec('rain', { loop: true, exact: true, dur: secs, fadeIn: 1.5, fadeOut: 2 }); }

  /** Disasters: thunder far away, a soft low roll with no crack. */
  thunderFar(delay = 0) {
    if (this.rec('thunderFar', { vol: 2.5, at: (this.ctx?.currentTime ?? 0) + delay })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.value = 160; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.6); g.gain.exponentialRampToValueAtTime(0.2, t + 1.3);
    g.gain.exponentialRampToValueAtTime(0.3, t + 1.7); g.gain.exponentialRampToValueAtTime(0.001, t + 3);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 3.1);
  }

  /** Disasters: lightning right here: a tearing crackle, a deafening crack, then a heavy boom that rolls away. */
  thunder(delay = 0) {
    if (this.rec('thunder', { at: (this.ctx?.currentTime ?? 0) + delay })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    for (let i = 0; i < 7; i++) {
      const t0 = ctx.currentTime + i * 0.018 + Math.random() * 0.01, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 1800 + Math.random() * 3000;
      g.gain.setValueAtTime(0.9, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.04);
      src.connect(f).connect(g).connect(this.master); src.start(t0, Math.random()); src.stop(t0 + 0.05);
    }
    this.burst('highpass', 1200, 1.4, 0.35, 0.5);
    this.burst('bandpass', 500, 1.0, 0.7, 0.6);
    this.tone('sine', 70, 28, 1.2, 1.4, 0.05);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(70, t + 3);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.35, t + 1); g.gain.exponentialRampToValueAtTime(0.5, t + 1.5); g.gain.exponentialRampToValueAtTime(0.001, t + 3.4);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 3.5);
  }

  /** Disasters: a flood, a low rushing of water that swells, holds and fades over `secs`. */
  flood(secs = 10) {
    if (this.rec('flood', { loop: true, exact: true, dur: secs, fadeIn: Math.min(1, secs * 0.3), fadeOut: secs * 0.3, vol: 2.5 })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.value = 650; f.Q.value = 0.8;
    wob.frequency.value = 0.7; depth.gain.value = 250; wob.connect(depth).connect(f.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + secs * 0.3); g.gain.setValueAtTime(0.5, t + secs * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + secs);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.05); wob.start(t); wob.stop(t + secs + 0.05);
  }

  /** Disasters: a wildfire for `secs`: a soft low roar with crackles and pops scattered through it. */
  fire(secs = 12) {
    if (this.rec('fire', { loop: true, exact: true, dur: secs, fadeIn: 2, fadeOut: 2, vol: 2.5 })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.frequency.value = 500;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 2); g.gain.setValueAtTime(0.35, t + secs - 2); g.gain.exponentialRampToValueAtTime(0.001, t + secs);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.05);
    for (let k = 0; k < secs * 7; k++) this.tone('square', 900 + Math.random() * 1600, 300, 0.03 + Math.random() * 0.05, 0.02, 0.5 + Math.random() * (secs - 1));
  }

  /** Disasters: a hailstorm's roar of patter for `secs`: bright noise, flickering, that swells in and dies away. */
  hailStorm(secs = 12) {
    if (this.rec('hailStorm', { loop: true, exact: true, dur: secs, fadeIn: 1.5, fadeOut: 1.5 })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain(), flick = ctx.createOscillator(), depth = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'highpass'; f.frequency.value = 2200;
    flick.type = 'square'; flick.frequency.value = 23; depth.gain.value = 0.35; am.gain.value = 0.65; flick.connect(depth).connect(am.gain);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 1.5); g.gain.setValueAtTime(0.4, t + secs - 1.5); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.5);
    src.connect(f).connect(am).connect(g).connect(this.master); src.start(t); src.stop(t + secs + 0.6); flick.start(t); flick.stop(t + secs + 0.6);
  }

  /** Disasters: a hailstone landing, a hard icy tick. */
  hail(strength = 0.5) {
    if (this.rec('hail', { vol: (0.1 + 0.25 * Math.max(0, Math.min(1, strength))) / 0.225 })) return;
    const s = 0.1 + 0.25 * Math.max(0, Math.min(1, strength));
    this.burst('highpass', 3000 + Math.random() * 2000, s, 0.05, 1.5);
    this.tone('triangle', 1800 + Math.random() * 900, 900, s * 0.4, 0.05);
  }

  /** Disasters: a beaver's bite, a woody crunch: two quick knocks and a scrape. */
  chomp() {
    if (this.rec('chomp')) return;
    this.tone('square', 210 + Math.random() * 60, 120, 0.12, 0.05);
    this.tone('square', 260 + Math.random() * 60, 140, 0.1, 0.05, 0.07);
    this.burst('bandpass', 1400 + Math.random() * 600, 0.18, 0.12, 4);
  }

  /** Disasters: a beaver's tail slapping a marble up, a flat smack and a little boing. */
  slap() {
    if (this.rec('slap')) return;
    this.burst('lowpass', 1200, 0.3, 0.06, 0.7);
    this.tone('sine', 300, 700, 0.12, 0.18, 0.04);
  }

  /** The giant creatures (core/creatures): what `kind` just did, `k` how big (0 to 1). Recordings only; a thud stands in until they load. */
  creature(kind: string, what: string, k: number) {
    const icy = kind === 'icecrab', soft = kind === 'cat', wet = kind === 'crater' || kind === 'jelly', r = (n: string, vol = 1, rate = 1, o: PlayOpts = {}) => this.rec(n, { vol, rate, ...o });
    const thud = (v: number) => { if (!this.bank.has('cr-step')) { this.tone('sine', 70, 34, 0.3 * v, 0.35); this.burst('lowpass', 260, 0.7, 0.25 * v, 0.3); } };
    switch (what) {
      case 'far': if (kind === 'jelly') { r('cr-roar-jelly', 0.9, 0.55, { exact: true }); r('thunderFar', 0.8); } else r(kind === 'cat' ? 'cr-far-cat' : kind === 'robot' ? 'cr-far-robot' : 'cr-far-beast', 1, kind === 'gummy' ? 1.12 : kind === 'mossback' ? 0.92 : 1, { exact: true }); break;
      case 'thump': if (kind === 'jelly') r('cr-roar-jelly', 0.35 * k, 0.8); else if (kind === 'robot') r('cr-treads', 1.2 * k, 0.8, { loop: true, dur: 0.6, fadeOut: 0.2 }); else { r('cr-step', 0.95 * k, 0.8); thud(k); } break;
      case 'step': if (kind === 'robot') { r('cr-tread', 0.3 + k, 1); if (Math.random() < 0.4) r('cr-clank', 0.4 * k, 0.7); break; }
        if (icy) r('cr-ice', 0.3 + 0.7 * k, 0.8); r('cr-step', (icy ? 0.6 : soft ? 0.9 : 1) * (0.15 + 0.95 * k), icy ? 1.35 : soft ? 1.15 : 0.92); thud(k); break;
      case 'burst': r('cr-burst', 1, icy ? 1.15 : 0.9); r('cr-slam', 0.7, 0.75); break;
      case 'dive': case 'sink': r('cr-rocks', 1.3, 0.8); r('cr-burst', 0.5); break;
      case 'dent': break;
      case 'splash': r('splash', 0.4 + k, 0.6); break;
      case 'roar': if (kind !== 'jelly') r('cr-growl', 0.9, kind === 'gummy' ? 1.1 : kind === 'icecrab' ? 1.15 : 0.95, { exact: true });
        r(`cr-roar-${kind}`, 1, kind === 'gummy' ? 0.85 : kind === 'mossback' ? 0.82 : kind === 'crater' ? 0.8 : 1, { exact: true }); if (kind === 'serpent') r('cr-hiss', 1); break;
      case 'swing': r('cr-swing', 0.5 + 0.7 * k, soft ? 1.2 : 0.85); break;
      case 'slam': r('cr-slam', (soft ? 0.25 : 0.75) * Math.max(0.35, k), soft ? 1.3 : 1); if (wet) r('cr-squelch', 0.8, 0.8); if (kind === 'mossback') r('cr-rocks', 0.7); if (icy) r('cr-ice', 1.2, 0.7); break;
      case 'snip': r('cr-snip', 1); break;
      case 'grab': if (kind === 'robot') { r('cr-servo', 1); r('cr-clank', 0.8, 0.9); } else if (wet) r('cr-squelch', 1, 0.9); else if (icy) r('cr-snip', 0.6, 1.2); else r('grab', 1.2, 0.7); break;
      case 'toss': r('cr-toss', 1); break;
      case 'set': r('cr-clank', 1, 0.8); r('cr-servo', 0.6, 0.9); break;
      case 'chomp': r('cr-crunch', 0.3 + 0.8 * k, 0.8); break;
      case 'slurp': r(kind === 'jelly' ? 'cr-roar-jelly' : 'cr-slurp', k, 0.75); break;
      case 'burp': r('cr-burp', 1, 0.75); break;
      case 'bounce': r('cr-wobble', 0.5 + 0.5 * k, 0.75); if (k > 0.8) { r('cr-slam', 0.4, 0.9); thud(0.6); } break;
      case 'meow': r('cr-meow', 1.1, 0.6, { exact: true }); r('cr-growl', 0.5, 1.2, { exact: true }); break;
      case 'purr': r('cr-purr', 1.2, 0.7, { loop: true, exact: true, dur: 3, fadeIn: 0.4, fadeOut: 0.8 }); break;
      case 'zap': r('cr-zap', 0.4 + 0.7 * k); if (k > 0.8) r('thunder', 0.3, 1.3); break;
      case 'bye': r(kind === 'robot' ? 'cr-chatter' : `cr-roar-${kind}`, 0.35, 1.2); break;
      case 'beep': r('cr-chatter', 0.6 * k + 0.2, 1.15); break;
      case 'buzz': r('cr-buzz', 1, 0.85); r('cr-chatter', 0.8, 0.75); break;
      case 'happy': r('cr-chatter', 1, 1.35); r('ding', 0.7); break;
    }
  }

  /** Disasters: a piece breaking up, a clatter of short knocks. */
  crumble() {
    if (this.rec('crumble')) return;
    for (let i = 0; i < 6; i++) this.tone('square', 240 + Math.random() * 260, 70, 0.07, 0.09, i * 0.06 + Math.random() * 0.04);
    this.burst('lowpass', 900, 0.3, 0.5, 0.7);
  }

  /** A marble beamed away at the black hole: a shimmering transporter hum. `secs` is how long it takes to fade. */
  beamOut(secs: number) {
    if (this.rec('beamOut', { exact: true, dur: secs + 0.25, fadeOut: 0.35 })) return;
    [660, 988, 1319, 1976].forEach((f, k) => this.tone('sine', f, f * 1.25, 0.09, secs, k * 0.03));
    this.burst('bandpass', 2600, 0.12, secs, 2);
  }
  /** And arriving at the white hole: a swell with a bright ring at the top, as it turns solid. */
  beamIn(secs: number) {
    if (this.rec('beamIn', { exact: true, dur: secs + 0.4, fadeOut: 0.3 })) return;
    this.tone('sine', 330, 1319, 0.12, secs);
    [1319, 1760, 2637].forEach((f, k) => this.tone('sine', f, f, 0.14, 0.35, secs * 0.7 + k * 0.06));
  }

  /** The old one-piece black hole sound: a falling whoosh in, then a twinkle of rising bells out (a lost sock still uses its recording). */
  warp() {
    if (this.rec('warp')) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sine', 520, 70, 0.4, 0.3);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.3); f.Q.value = 2;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 0.34);
    [1319, 1760, 2637].forEach((fr, k) => this.tone('sine', fr, fr, 0.14, 0.3, 0.26 + k * 0.06));
  }

  /** A pinball bumper: a bright two-note electric ding, pitched by which bumper it was. */
  bumper(which = 0) {
    if (this.rec('bumper', { exact: true, rate: Math.sqrt([1, 1.12, 1.33, 1.5, 1.19, 1.78][which % 6]) })) return;
    const f = [880, 988, 1175, 1319, 1047, 1568][which % 6];
    this.tone('square', f, f, 0.08, 0.12); this.tone('sine', f * 1.5, f * 1.5, 0.12, 0.25, 0.05);
  }

  /** A pinball flipper: the solenoid's sharp clack and a low thump. */
  flip() {
    if (this.rec('flip')) return;
    this.burst('bandpass', 2200, 0.35, 0.04, 3); this.tone('square', 180, 90, 0.18, 0.06);
  }

  /** A slingshot kicking: a rubbery thock and a short high ping. */
  sling() {
    if (this.rec('sling')) return;
    this.tone('triangle', 330, 200, 0.22, 0.07); this.tone('sine', 1568, 1568, 0.07, 0.12, 0.02);
  }

  /** A rollover lane lighting: a quick rising blip, higher for each lane across. */
  lane(which = 0) {
    if (this.rec('lane', { rate: [1, 1.12, 1.26][which % 3], exact: true })) return;
    const f = [659, 784, 988][which % 3];
    this.tone('square', f, f * 2, 0.08, 0.12); this.tone('sine', f * 2, f * 2, 0.08, 0.15, 0.1);
  }

  /** All three lanes lit: a jackpot fanfare, a fast climbing run of bells. */
  jackpot() {
    if (this.rec('jackpot')) return;
    [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, k) => this.tone('square', f, f, 0.06, 0.14, k * 0.07));
    [1047, 1319, 1568].forEach(f => this.tone('sine', f, f, 0.12, 0.6, 0.5));
  }

  /** A domino knocked over: a short wooden click, rising along the row (`along` is 0 at the first, 1 at the last). */
  domino(along = 0) {
    if (this.rec('domino', { rate: Math.pow(2, along * 0.5) })) return;
    const f = 520 * Math.pow(2, along * 1.5);
    this.tone('triangle', f * 1.5, f, 0.2, 0.05); this.burst('bandpass', f * 4, 0.12, 0.03, 2);
  }

  /** A holding gate dropping open: a heavy clunk, then two rising notes. */
  release() {
    if (this.rec('release')) return;
    this.tone('sine', 150, 60, 0.6, 0.16); this.burst('lowpass', 900, 0.35, 0.08);
    this.tone('triangle', 784, 784, 0.2, 0.14, 0.08); this.tone('triangle', 1175, 1175, 0.22, 0.35, 0.2);
  }

  /** The frog spitting: a wet burst of noise and a pop. */
  spit() {
    if (this.rec('spit')) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.25); f.Q.value = 1.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + 0.32);
    this.tone('sine', 420, 160, 0.35, 0.12);
  }

  /** A trebuchet letting go: the arm's wooden creak, a swoosh that rises as it swings, and the thump as it hits its stop `swing` seconds later. */
  fling(swing = 1) {
    if (this.ctx && this.rec('fling', { vol: 0.6, at: this.ctx.currentTime + Math.max(0, swing - 0.25) })) {   // the swish just before the arm hits its stop
      this.tone('sine', 150, 55, 0.7, 0.2, swing); this.tone('triangle', 420, 300, 0.15, 0.08, swing); return;
    }
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sawtooth', 120, 70, 0.1, 0.3);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(1800, t + swing);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + swing); g.gain.exponentialRampToValueAtTime(0.001, t + swing + 0.25);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + swing + 0.3);
    this.tone('sine', 150, 55, 0.7, 0.2, swing); this.tone('triangle', 420, 300, 0.15, 0.08, swing);
  }

  /** The trebuchet winding back down: a run of ratchet clicks for `secs`. */
  winch(secs = 1.1) {
    if (this.rec('winch', { loop: true, dur: secs, fadeOut: 0.08, rate: Math.max(0.8, Math.min(1.25, this.bank.secs('winch') / secs)) })) return;
    const n = Math.max(4, Math.round(secs * 9));
    for (let k = 0; k < n; k++) { this.tone('square', 1300, 950, 0.05, 0.02, (k * secs) / n); this.tone('triangle', 520, 420, 0.06, 0.03, (k * secs) / n); }
  }

  /** The jack-in-the-box tune for this land, ready before the first jack plays (so "Pop!" lands on time). */
  private readyJack() {
    const ctx = this.ctx; if (!ctx) return;
    const song = jackSong(1, this.style);
    for (const job of bufferJobs(ctx, song)) job();
    void recLoads(ctx, song).catch(() => undefined);
  }

  /** The jack-in-the-box's music box: "Pop Goes the Weasel" once, `pace` times as fast as on Earth (machines run faster on heavier worlds). */
  jingle(pace = 1) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const p = new StudioPlayer(jackSong(pace, this.style), ctx, this.master); p.once = true;
    p.update(1, 0.005);
    this.boxes.push(p);
  }

  /** The jack-in-the-box popping: a cork's pop and a long springy boing. */
  pop() {
    if (this.rec('pop')) return;
    this.burst('bandpass', 1800, 0.5, 0.06, 1.5); this.tone('sine', 900, 300, 0.4, 0.08);
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), wob = ctx.createOscillator(), depth = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.2); o.frequency.exponentialRampToValueAtTime(260, t + 1.0);
    wob.frequency.value = 9; depth.gain.setValueAtTime(70, t); depth.gain.exponentialRampToValueAtTime(2, t + 1.1);
    wob.connect(depth).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 1.25); wob.start(t); wob.stop(t + 1.25);
  }

  /** A coin going into a slot: a bright clink, then a rattle down inside. */
  coin() {
    if (this.rec('coin')) return;
    this.tone('sine', 3800, 3600, 0.18, 0.25); this.tone('sine', 5200, 5000, 0.1, 0.18);
    for (let k = 0; k < 3; k++) this.tone('triangle', 2400 - k * 300, 2000 - k * 300, 0.08, 0.06, 0.12 + k * 0.07);
  }

  /** The dial of a gumball machine turning: a run of ratchet clicks and a clunk at the end. */
  crank(seconds = 0.66) {
    if (this.rec('crank', { vol: 0.7, loop: true, dur: seconds, fadeOut: 0.05, rate: Math.max(0.8, Math.min(1.2, this.bank.secs('crank') / seconds)) })) {
      this.tone('sine', 160, 90, 0.35, 0.12, seconds); return;     // the clunk at the end
    }
    for (let k = 0; k < 8; k++) { this.tone('square', 1100, 800, 0.06, 0.025, (k * seconds) / 8); this.tone('triangle', 2600, 2200, 0.05, 0.02, (k * seconds) / 8); }
    this.tone('sine', 160, 90, 0.35, 0.12, seconds);
  }

  /** A hamster: two quick high chirps. */
  squeak() { if (this.rec('squeak')) return; this.tone('sine', 2600, 3400, 0.12, 0.07); this.tone('sine', 2900, 3600, 0.1, 0.06, 0.1); }

  /** The start light: a beep for each red, a higher, longer one for green. */
  /**
   * Marblebot's beeps (bot3d.ts): a quick robot chirp for a tap or a reaction it does not say out loud. `mood`: 'boop'
   * (two notes, up), 'laugh' (four quick ones), 'uhoh' (down), 'wow' (a rising whistle).
   */
  botBeep(mood: 'boop' | 'laugh' | 'uhoh' | 'wow' = 'boop') {
    const n = (f: number, d: number, at: number, to = f) => this.tone('sine', f, to, 0.07, d, at);
    if (mood === 'laugh') [1180, 1320, 1180, 1480].forEach((f, i) => n(f, 0.07, i * 0.085));
    else if (mood === 'uhoh') { n(990, 0.12, 0); n(700, 0.2, 0.14, 560); }
    else if (mood === 'wow') n(700, 0.32, 0, 1700);
    else { n(880, 0.08, 0); n(1320, 0.1, 0.1); }
  }
  beep(go: boolean) {
    // vol: the owner found the countdown too quiet at the made-up beeps' level (2026-12-24).
    if (this.rec(go ? 'beepGo' : 'beep', { exact: true, vol: 2.5 })) return;
    this.tone('square', go ? 1320 : 880, go ? 1320 : 880, 0.16, go ? 0.6 : 0.18);
  }

  /** The winner: a quick rising fanfare. */
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => { this.tone('triangle', f, f, 0.3, i === 3 ? 0.7 : 0.16, i * 0.13); this.tone('square', f * 2, f * 2, 0.05, i === 3 ? 0.6 : 0.12, i * 0.13); });
  }

  /** The lead changes hands (race drama): a crowd's "ooh". Until the recording loads, a soft falling two-note sigh. */
  ooh() { if (this.rec('ooh')) return; this.tone('sine', 520, 440, 0.06, 0.5); this.tone('sine', 660, 560, 0.04, 0.5, 0.05); }

  private chuffs = 0;
  /**
   * One beat of a steam engine: a soft whoosh of exhaust steam with a low thump under it. `speed`
   * 0..1 makes it louder (up to 1.6 for an engine climbing a hill); every other beat is a little stronger, as on a real engine.
   */
  chuff(speed: number) {
    if (this.bank.has('chuff') && this.recorded) {
      const accent = this.chuffs++ % 2 === 0 ? 1.15 : 0.9;
      this.rec('chuff', { vol: (0.3 + 0.4 * Math.max(0, Math.min(1.6, speed))) * accent / 0.713 }); return;
    }
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    const accent = this.chuffs++ % 2 === 0 ? 1.15 : 0.9, s = (0.3 + 0.4 * Math.max(0, Math.min(1.6, speed))) * accent;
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
    if (this.rec('whistle', { rate: shift, exact: true })) return;     // each engine has its own pitch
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

  /**
   * A marble hitting something. strength 0..1. A steel marble clanks lower and rings a little; a bubble marble gives a
   * light, high tick; a glass one the usual clack.
   */
  clack(strength: number, kind: MarbleKind = 'glass') {
    const sound = MARBLE_KINDS[kind]?.sound ?? 'glass';
    const s = Math.max(0.05, Math.min(1, strength));
    if (this.rec(CLACKS[kind] ?? 'clack-glass', { vol: s / 0.8 })) return;     // recordings are levelled at strength 0.8
    if (sound === 'steel') {
      this.burst('bandpass', 1300 + Math.random() * 500, 0.4 * s, 0.04, 2.5);
      this.tone('sine', 1150 + Math.random() * 250, 1080, 0.14 * s, 0.11);
      this.tone('sine', 2870 + Math.random() * 300, 2800, 0.05 * s, 0.08);
    } else if (sound === 'bubble') {
      this.burst('bandpass', 4300 + Math.random() * 1500, 0.22 * s, 0.02, 3);
      this.tone('sine', 3300 + Math.random() * 600, 2900, 0.07 * s, 0.018);
    } else {
      this.burst('bandpass', 2600 + Math.random() * 1400, 0.35 * s, 0.035, 2);
      this.tone('sine', 1900 + Math.random() * 500, 1500, 0.12 * s, 0.03);
    }
  }

  /** The drum kit, in the order a marble plays it: hi-hat, snare, high tom, mid tom, floor tom, crash. `strength` 0..1 is how hard the hit was. */
  drum(which: number, strength = 1) {
    const kit = ['drum-hat', 'drum-snare', 'drum-high', 'drum-high', 'drum-floor', 'drum-crash'][which] ?? 'drum-crash';
    if (this.rec(kit, { rate: which === 3 ? 0.8 : 1, vol: 0.35 + 0.65 * Math.max(0, Math.min(1, strength)) })) return;   // the mid tom is the high tom, tuned down
    const s = 0.35 + 0.65 * Math.max(0, Math.min(1, strength));
    switch ([4, 1, 2, 3, 0, 5][which] ?? 5) {                     // the voices below, by the kit's order
      case 0: this.tone('sine', 120, 55, 0.95 * s, 0.45); this.tone('triangle', 240, 110, 0.2 * s, 0.12); this.burst('lowpass', 400, 0.3 * s, 0.07); break;     // floor tom: deep and long
      case 1: this.burst('highpass', 1800, 0.6 * s, 0.2); this.burst('bandpass', 4500, 0.3 * s, 0.12, 1.5); this.tone('triangle', 260, 190, 0.45 * s, 0.08); break;   // snare: crack and rattle
      case 2: this.tone('sine', 280, 170, 0.8 * s, 0.2); this.tone('triangle', 560, 300, 0.12 * s, 0.06); this.burst('lowpass', 1200, 0.22 * s, 0.04); break;      // high tom
      case 3: this.tone('sine', 200, 115, 0.85 * s, 0.28); this.tone('triangle', 400, 220, 0.12 * s, 0.07); this.burst('lowpass', 1000, 0.24 * s, 0.05); break;     // mid tom
      case 4: this.burst('highpass', 8000, 0.5 * s, 0.06); this.burst('bandpass', 11000, 0.3 * s, 0.04, 2); this.tone('square', 6100, 6000, 0.03 * s, 0.04); break;   // hi-hat, closed: a short chick
      default: this.burst('highpass', 6500, 0.4 * s, 1.1); this.burst('bandpass', 9000, 0.25 * s, 0.6, 3); this.tone('square', 5200, 5100, 0.03 * s, 0.5);              // crash
    }
  }

  plop() { if (this.rec('plop')) return; this.tone('sine', 520, 170, 0.35, 0.11); }

  /** The flush: water rushing round the bowl, then a gurgle as the drain opens (Toilet.SWIRL and DRAIN, on Earth). */
  flush(slow = 1) {
    if (this.rec('flush', { exact: true, rate: Math.max(0.75, Math.min(1.25, 1 / slow)) })) return;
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

  /*
   * The rollercoaster (src/coasterRide.ts decides when). Each of these plays through the sound-effects fader, so the
   * effects volume and the Sound switch cover them.
   */

  /** Sound time: the audio clock, or `at` when sounds are being lined up ahead of time (rendering a ride offline). */
  at: number | null = null;
  private now() { return this.at ?? this.ctx!.currentTime; }
  /** A short burst of filtered noise at time `t`. */
  private hush(t: number, type: BiquadFilterType, freq: number, peak: number, decay: number, q = 1, attack = 0.002) {
    const ctx = this.ctx!, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0005, t + attack + decay);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random()); src.stop(t + attack + decay + 0.02);
  }
  /** A tone at time `t` that falls from `from` to `to`. */
  private ping(t: number, type: OscillatorType, from: number, to: number, peak: number, decay: number) {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + decay);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0005, t + decay);
    o.connect(g).connect(this.master!); o.start(t); o.stop(t + decay + 0.02);
  }

  /** One clack of the lift hill's chain: a dog dropping over a link. */
  chain() {
    if (this.ctx && this.rec('chain', { at: this.now() })) return;
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.now();
    this.hush(t, 'bandpass', 1700 + Math.random() * 300, 0.55, 0.03, 3);
    this.ping(t, 'square', 210, 130, 0.1, 0.035);
  }

  private roarGain: GainNode | null = null;
  private roarTone: BiquadFilterNode | null = null;
  private whine: OscillatorNode | null = null;
  private whineGain: GainNode | null = null;
  /** The coaster's rolling roar, 0..1 by its speed: a rumble that opens up as it goes faster, and a faint whine of wheels. Call every frame. */
  roar(level: number) {
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    if (!this.roarGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
      this.roarTone = ctx.createBiquadFilter(); this.roarTone.type = 'lowpass'; this.roarTone.frequency.value = 200; this.roarTone.Q.value = 0.9;
      this.roarGain = ctx.createGain(); this.roarGain.gain.value = 0;
      src.connect(this.roarTone).connect(this.roarGain).connect(this.master); src.start();
      this.whine = ctx.createOscillator(); this.whine.type = 'triangle'; this.whine.frequency.value = 300;
      this.whineGain = ctx.createGain(); this.whineGain.gain.value = 0;
      this.whine.connect(this.whineGain).connect(this.master); this.whine.start();
    }
    const t = this.now(), l = Math.max(0, Math.min(1, level));
    if (this.loopRec('roar', Math.pow(l, 1.3), 0.75 + 0.4 * l, 0.12)) { this.roarGain.gain.setTargetAtTime(0, t, 0.12); this.whineGain!.gain.setTargetAtTime(0, t, 0.15); return; }
    this.roarGain.gain.setTargetAtTime(0.4 * Math.pow(l, 1.3), t, 0.12);
    this.roarTone!.frequency.setTargetAtTime(160 + 900 * l, t, 0.12);
    this.whine!.frequency.setTargetAtTime(240 + 520 * l, t, 0.15);
    this.whineGain!.gain.setTargetAtTime(0.012 * l, t, 0.15);
  }

  /** When each rider's scream ends, so a rider never screams over themself and no more than four sound at once. */
  private screaming = [0, 0, 0, 0];
  /**
   * A rider's happy scream ("wheee!" or "aaah!"): a buzzy voice through two vowel filters, swooping up, wobbling, and
   * falling away. Each rider has their own pitch and vowel. `big` 0..1 makes it longer and higher.
   */
  scream(who: number, delay = 0, big = 0.5) {
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const k = ((who % 4) + 4) % 4, t = this.now() + delay;
    if (this.screaming[k] > t) return;
    const rate = [1, 0.9, 1.1, 0.95][k] * (1 + 0.1 * big);
    if (this.rec('scream', { at: t, rate, vol: 0.8 + 0.4 * big })) { this.screaming[k] = t + this.bank.secs('scream') / rate + 0.05; return; }
    const base = [470, 360, 540, 410][k] * (1 + 0.15 * big), vowel = k % 2 === 0 ? [330, 2300] : [800, 1250];
    const len = 1.0 + 0.7 * big + Math.random() * 0.25, end = t + len;
    this.screaming[k] = end + 0.05;
    const o = ctx.createOscillator(), vib = ctx.createOscillator(), depth = ctx.createGain(), g = ctx.createGain(), mix = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(base * 0.8, t); o.frequency.exponentialRampToValueAtTime(base * 1.3, t + 0.16);
    o.frequency.exponentialRampToValueAtTime(base * 1.15, end - 0.25); o.frequency.exponentialRampToValueAtTime(base * 0.75, end);
    vib.frequency.value = 5.5 + k * 0.4; depth.gain.value = base * 0.025; vib.connect(depth).connect(o.frequency);
    // The vowel: two bands of the buzz, the upper one opening from "w" toward the vowel.
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g2 = ctx.createGain();
    f1.type = 'bandpass'; f1.frequency.value = vowel[0]; f1.Q.value = 5;
    f2.type = 'bandpass'; f2.frequency.setValueAtTime(700, t); f2.frequency.exponentialRampToValueAtTime(vowel[1], t + 0.12); f2.Q.value = 7;
    g2.gain.value = k % 2 === 0 ? 2.2 : 0.7;     // "ee" has its strength high up, where the buzz is weaker
    o.connect(f1).connect(mix); o.connect(f2).connect(g2).connect(mix);
    const peak = k % 2 === 0 ? 0.45 : 0.55;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.06); g.gain.setValueAtTime(peak, end - 0.35); g.gain.exponentialRampToValueAtTime(0.0005, end);
    mix.connect(g).connect(this.master);
    o.start(t); o.stop(end + 0.02); vib.start(t); vib.stop(end + 0.02);
  }

  /** Brakes: a hiss of air. `strength` 0..1. */
  hiss(strength = 0.5) {
    if (this.ctx && this.rec('hiss', { at: this.now(), vol: Math.max(0.1, Math.min(1, strength)) / 0.5 })) return;
    if (!this.ctx || !this.master || !this.noise) return;
    const s = Math.max(0.1, Math.min(1, strength));
    this.hush(this.now(), 'highpass', 3200, 0.22 * s, 0.5 + 0.5 * s, 0.7, 0.04);
  }

  /** One click of a harness's ratchet as it comes down. */
  ratchet(delay = 0) {
    if (this.ctx && this.rec('ratchet', { at: this.now() + delay })) return;
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.now() + delay;
    this.hush(t, 'bandpass', 3800, 0.45, 0.014, 4);
    this.ping(t, 'square', 1500, 1100, 0.06, 0.015);
  }

  /** A harness locking down: a padded clunk. */
  clunk() {
    if (this.ctx && this.rec('clunk', { at: this.now() })) return;
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.now();
    this.ping(t, 'sine', 150, 70, 0.45, 0.14);
    this.hush(t, 'lowpass', 700, 0.25, 0.06);
  }

  /** A harness letting go: a puff of air. */
  puff() {
    if (this.ctx && this.rec('puff', { at: this.now() })) return;
    if (!this.ctx || !this.master || !this.noise) return;
    const ctx = this.ctx, t = this.now(), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(700, t + 0.25);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.28);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + 0.3);
  }

  /** The station's bell as the train leaves: ding, ding. */
  bell() {
    if (this.ctx && this.rec('bell', { at: this.now() })) return;
    if (!this.ctx || !this.master) return;
    const t = this.now();
    for (const d of [0, 0.32]) { this.ping(t + d, 'sine', 1320, 1316, 0.2, 1.0); this.ping(t + d, 'sine', 1320 * 2.76, 1320 * 2.7, 0.05, 0.25); }
  }

  /**
   * A level crossing's bell as the lights start: a quick ding-ding-ding for a few seconds, a little softer than the station
   * bell, with a metallic overtone. Only one crossing rings at a time.
   */
  private crossingUntil = 0;
  static readonly CROSSING_REST = 60;
  crossingBell(secs = 3) {
    if (!this.ctx || !this.master) return;
    const t = this.now();
    if (t < this.crossingUntil) return;
    // Rarely: at most once every CROSSING_REST seconds across all crossings (owner, 2026-12-24: "way too frequently").
    this.crossingUntil = t + Math.max(secs, Sound.CROSSING_REST);
    if (this.rec('crossingBell', { at: t, exact: true })) return;     // eight strikes, then the ring dies away (build.py 'ring')
    for (let d = 0; d < secs; d += 0.34) { this.ping(t + d, 'sine', 1180, 1176, 0.11, 0.3); this.ping(t + d, 'sine', 1180 * 2.76, 1180 * 2.72, 0.03, 0.12); }
  }

  /** A marble dropping into a bucket. */
  ding() { if (this.rec('ding')) return; this.tone('triangle', 880, 875, 0.2, 0.3); }

  /** The feeder's drum turning a notch. */
  tick() { if (this.rec('tick')) return; this.burst('bandpass', 1800, 0.18, 0.03, 4); this.tone('square', 300, 180, 0.05, 0.04); }

  /** A rocket lifting off: a deep boom and a roar of rushing noise that swells and fades over `secs`. */
  liftoff(secs = 1.7) {
    if (this.rec('liftoff', { exact: true, dur: secs + 0.2, fadeOut: Math.min(1, secs * 0.4) })) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.tone('sine', 90, 30, 0.8, 0.8);
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise; src.loop = true; f.type = 'lowpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(1800, t + secs * 0.4); f.frequency.exponentialRampToValueAtTime(600, t + secs);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.08); g.gain.setValueAtTime(0.7, t + secs * 0.45); g.gain.exponentialRampToValueAtTime(0.001, t + secs + 0.2);
    src.connect(f).connect(g).connect(this.master); src.start(t, Math.random()); src.stop(t + secs + 0.25);
  }

  /** A rocket setting down on its pad: a soft whoosh of its landing burn and a thump. */
  touchdown() {
    if (this.rec('touchdown')) return;
    const ctx = this.ctx; if (!ctx || !this.master || !this.noise) return;
    this.burst('lowpass', 700, 0.3, 0.35);
    this.tone('sine', 120, 55, 0.5, 0.2, 0.05);
  }

  /**
   * The claw's motor, for `secs`: a buzzing electric whirr that winds up, holds and winds down. `cable` is the lower,
   * slower hum of the claw going down or up on its cable rather than along a rail.
   */
  whirr(cable = false, secs = 0.5) {
    if (this.rec('whirr', { loop: true, rate: cable ? 0.75 : 1, dur: Math.max(0.2, secs), fadeIn: 0.04, fadeOut: 0.08 })) return;
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t = ctx.currentTime, end = t + Math.max(0.2, secs), base = cable ? 72 : 104;
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.value = cable ? 650 : 950; f.Q.value = 2.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.06); g.gain.setValueAtTime(0.1, end - 0.08); g.gain.exponentialRampToValueAtTime(0.0008, end);
    f.connect(g).connect(this.master);
    for (const [type, mul, level] of [['sawtooth', 1, 1], ['square', 2.01, 0.3]] as const) {
      const o = ctx.createOscillator(), og = ctx.createGain(), hz = base * mul;
      o.type = type; o.frequency.setValueAtTime(hz * 0.75, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.15);
      o.frequency.setValueAtTime(hz, end - 0.12); o.frequency.exponentialRampToValueAtTime(hz * 0.7, end);
      og.gain.value = level; o.connect(og).connect(f); o.start(t); o.stop(end + 0.02);
    }
    // The gears' rattle: the filter wobbling quickly.
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = cable ? 8 : 14; depth.gain.value = cable ? 180 : 300; lfo.connect(depth).connect(f.frequency); lfo.start(t); lfo.stop(end + 0.02);
  }

  /** The claw's fingers snapping shut. */
  grab() { if (this.rec('grab')) return; this.tone('square', 900, 500, 0.08, 0.05); this.burst('bandpass', 2400, 0.2, 0.05, 3); }

  /** A prize won: a quick climb of arcade notes, a bright held chord, and a shower of twinkles. */
  prize() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => { this.tone('square', f, f, 0.06, 0.11, i * 0.08); this.tone('triangle', f, f, 0.16, 0.14, i * 0.08); });
    for (const f of [1047, 1319, 1568, 2093]) { this.tone('triangle', f, f, 0.12, 0.9, 0.42); this.tone('square', f, f * 1.003, 0.025, 0.8, 0.42); }
    for (let k = 0; k < 8; k++) { const f = 2200 + ((k * 7) % 5) * 380; this.tone('sine', f, f, 0.07, 0.18, 0.55 + k * 0.08); }
  }

  /** A grab gone wrong: a sad trombone, "wah wah wah waaah", the last note wobbling as it sinks. */
  slip() {
    if (this.rec('slip', { exact: true })) return;
    const ctx = this.ctx; if (!ctx || !this.master) return;
    const t0 = ctx.currentTime;
    for (const [hz, at, len] of [[392, 0, 0.36], [370, 0.4, 0.36], [349, 0.8, 0.36], [330, 1.2, 1.2]]) {
      const t = t0 + at, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(hz * 1.03, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.07);
      // The "wah": a mute opening and closing over the bell.
      f.type = 'lowpass'; f.Q.value = 7; f.frequency.setValueAtTime(280, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.13); f.frequency.exponentialRampToValueAtTime(420, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.04); g.gain.setValueAtTime(0.16, t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
      if (len > 1) {
        const lfo = ctx.createOscillator(), depth = ctx.createGain();
        lfo.frequency.value = 6; depth.gain.value = hz * 0.03; lfo.connect(depth).connect(o.frequency); lfo.start(t + 0.2); lfo.stop(t + len + 0.02);
        o.frequency.setValueAtTime(hz, t + 0.2); o.frequency.exponentialRampToValueAtTime(hz * 0.92, t + len);
      }
      o.connect(f).connect(g).connect(this.master); o.start(t); o.stop(t + len + 0.02);
    }
  }

  /**
   * Call every frame. The chosen ambient tune plays all the time. While `wheel` is true (a marble is
   * riding a Ferris wheel) the fairground waltz takes over: the ambient tune fades out and the waltz
   * fades in. When the waltz stops being wanted it fades out and, a little later, stops; the next
   * ride picks it up where it stopped, and the ambient tune fades back in where it left off.
   * `pace` speeds the waltz up or slows it down (the wheel turns faster on heavier worlds).
   */
  music(wheel: boolean, dt: number, pace = 1, racing = false) {
    const ctx = this.ctx, rig = this.rig; if (!ctx || !rig || !this.musicBus) return;
    // While building, the land's playlist: each song once, then the next, a little quieter than the race.
    const byLand = this.songId === LAND_SONG && this.landList.length > 0;
    if (byLand && this.ambient instanceof StudioPlayer && this.ambient.ended) {
      if (this.pendingList) { this.landList = this.pendingList; this.pendingList = null; this.landIx = 0; } else this.landIx++;
    }
    const want = byLand ? this.landList[this.landIx % this.landList.length] : this.songId;
    if (this.ambient?.song.id !== want || (this.ambient instanceof StudioPlayer && this.ambient.ended)) {
      if (this.ambient) this.leaving.push(this.ambient);
      const song = SONGS.find(s => s.id === want), studio = STUDIO_SONGS.find(s => s.id === want);
      this.ambient = song ? new Player(song, rig, this.musicBus) : studio ? new StudioPlayer(studio, ctx, this.musicBus) : null;
      if (this.ambient instanceof StudioPlayer) this.ambient.once = byLand;
    }
    // While marbles race, the race theme takes over (the building song waits where it was). A race after a
    // pause of more than a few seconds starts the theme again from its hook.
    const raceOn = byLand && racing && !wheel;
    this.calmFor = raceOn ? 0 : this.calmFor + dt;
    if (raceOn && (!this.race || !this.raceList.includes(this.race.song.id))) {
      if (this.race) this.leaving.push(this.race);
      const id = this.raceList[this.raceIx++ % this.raceList.length], s = STUDIO_SONGS.find(x => x.id === id);
      this.race = s ? new StudioPlayer(s, ctx, this.musicBus) : null;
    }
    if (this.race && !raceOn && this.calmFor > 6) { this.leaving.push(this.race); this.race = null; }
    this.race?.update(raceOn ? RACE_LEVEL : 0, raceOn ? 0.3 : 0.8);
    // The waltz keeps time with the wheel (it turns faster on heavier worlds): a new pace starts it afresh.
    const wp = Math.round(Math.max(0.75, Math.min(1.3, pace)) * 20) / 20;
    const waltz = CAROUSELS[this.style] ?? CAROUSELS.meadow;
    if (this.waltz && ((wheel && wp !== this.waltzPace) || this.waltz.song.id !== waltz.id)) { this.leaving.push(this.waltz); this.waltz = null; }
    if (!this.waltz) {
      this.waltzPace = wp;
      const k = this.waltzKey, tracks = k ? waltz.tracks.map(t => t.kit ? t : { ...t, notes: t.notes.map(e => ({ ...e, m: e.m + k })) }) : waltz.tracks;
      this.waltz = new StudioPlayer({ ...waltz, bpm: waltz.bpm * wp, tracks }, ctx, this.musicBus);
    }
    this.waltz.update(wheel ? WALTZ_LEVEL : 0, wheel ? 0.15 : 0.5);
    for (const b of this.boxes) b.update(1, 0.005);
    this.boxes = this.boxes.filter(b => { if (!b.ended) return true; b.stop(); return false; });
    // A studio song carries its own loudness trim (measured to sit with the tunes at the default settings).
    const calm = wheel || raceOn ? 0 : this.ambient instanceof StudioPlayer ? (byLand ? BUILD_LEVEL : 1) : AMBIENT_LEVEL * (this.ambient?.song.level ?? 0);
    if (this.ambient) this.ambient.update(calm, wheel ? 0.4 : raceOn ? 0.3 : 0.8);
    for (const p of this.leaving) p.update(0, 0.5);
    this.leaving = this.leaving.filter(p => { if (p.quiet < 3) return true; p.stop(); return false; });
  }

}
