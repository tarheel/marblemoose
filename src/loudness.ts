/**
 * Measures how loud each tune plays, for `npm run levels` (tools/levels.mjs drives it in a headless
 * browser; it needs Web Audio, so it cannot run under Node). Not part of the game itself.
 *
 * A tune is played offline with the game's own voices at the default settings (sound at 0.6, music
 * volume 0.5) and measured as A-weighted RMS, a rough stand-in for how loud it sounds. Tunes up to
 * 90 seconds are played twice and the second time round is measured, so the loop's join counts.
 */
import { renderSongOffline } from './audio';
import { IMPORTED, IMPORTED_ENTRIES, TUNES, songHash, songSeconds, type Song } from './music';

const SR = 44100;
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));

/** In-place radix-2 FFT of (re, im), length a power of two. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** The A-weighting curve's gain at `f` Hz (0 dB at 1 kHz). */
function aWeight(f: number) {
  const f2 = f * f;
  return (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 10 ** (2 / 20);
}

/** A-weighted RMS of `x`, weighting each block of 65536 samples in the frequency domain. */
export function rmsA(x: Float32Array, sr = SR) {
  const N = 65536, w = new Float64Array(N / 2 + 1), re = new Float64Array(N), im = new Float64Array(N);
  for (let k = 0; k <= N / 2; k++) w[k] = aWeight((k * sr) / N) ** 2;
  let e = 0;
  for (let off = 0; off < x.length; off += N) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < N && off + i < x.length; i++) re[i] = x[off + i];
    fft(re, im);
    let s = 0;
    for (let k = 0; k < N; k++) s += (re[k] * re[k] + im[k] * im[k]) * w[k <= N / 2 ? k : N - k];
    e += s / N;
  }
  return Math.sqrt(e / x.length);
}

export interface Measurement { id: string; name: string; seconds: number; peakDb: number; rmsADb: number; clipped: number; mostOsc: number; dropped: number }

/** Plays `song` offline at loudness trim `level` (default: its own) and measures it. */
export async function measure(song: Song, level = song.level): Promise<Measurement> {
  const loop = songSeconds(song), loops = loop <= 90 ? 2 : 1;
  const ctx = new OfflineAudioContext(1, Math.ceil(SR * (loop * loops + 0.1)), SR);
  const bus = ctx.createGain(); bus.gain.value = 0.6 * 0.5; bus.connect(ctx.destination);   // Sound.out, and the default music volume
  const use = await renderSongOffline(ctx, bus, { ...song, level }, loops);
  const d = use.buffer.getChannelData(0), n = Math.round(loop * SR), x = d.subarray((loops - 1) * n, loops * n);
  let peak = 0, clipped = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; if (a >= 0.999) clipped++; }
  return { id: song.id, name: song.name, seconds: loop, peakDb: db(peak), rmsADb: db(rmsA(x)), clipped, mostOsc: use.most, dropped: use.dropped };
}

/**
 * Measures the game's own tunes (their mean loudness is the target) and every song made from a MIDI
 * file, at trim 1, with the hash of what was measured. tools/levels.mjs turns that into each song's `level`.
 */
export async function measureAll() {
  const tunes: Measurement[] = [];
  for (const s of TUNES) tunes.push(await measure(s));
  const imported: (Measurement & { hash: string })[] = [];
  for (const s of IMPORTED) imported.push({ ...(await measure(s, 1)), hash: songHash(IMPORTED_ENTRIES[s.name]) });
  return { tunes, imported };
}
