/**
 * Offline renders of studio songs, for tools/dev/studio.mjs (measuring loudness, making listening copies).
 * Not part of the game.
 */
import { renderStudio, studioSeconds, type StudioSong } from './engine';
import { FX_SONGS, STUDIO_SONGS } from './songs';
import { rmsA } from '../loudness';

const SR = 44100;
const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));

/**
 * Renders a song `loops` times round (plus a two-second tail) at trim `level`. Measures the second time round
 * (or the only one) as the game's tunes are measured: A-weighted, at the default settings (0.6 x 0.5).
 * Returns the stereo audio as 16-bit little-endian PCM, base64.
 */
export async function render(id: string, loops = 2, level?: number, gain = 0.3, tempo = 1) {
  const song = [...STUDIO_SONGS, ...FX_SONGS].find(s => s.id === id);
  if (!song) throw new Error('No song ' + id);
  return renderData(tempo === 1 ? song : { ...song, bpm: song.bpm * tempo }, loops, level, gain);
}

/** Each track's loudness alone (dB A, one time round), to balance a mix. */
export async function stems(id: string) {
  const song = [...STUDIO_SONGS, ...FX_SONGS].find(s => s.id === id)!, out: Record<string, number> = {};
  const all = await renderData(song, 1, undefined, 0.3, false);
  out['(all)'] = +all.rmsADb.toFixed(1);
  for (let i = 0; i < song.tracks.length; i++) {
    const solo = { ...song, tracks: song.tracks.map((t, k) => (k === i ? t : { ...t, notes: [] })) };
    out[song.tracks[i].name] = +(await renderData(solo, 1, undefined, 0.3, false)).rmsADb.toFixed(1);
  }
  return out;
}

export async function renderData(song: StudioSong, loops = 2, level?: number, gain = 0.3, pcmOut = true) {
  const L = studioSeconds(song), n = Math.ceil(SR * (L * loops + 2));
  const ctx = new OfflineAudioContext(2, n, SR);
  const t0 = performance.now();
  const { buffer, dropped, most } = await renderStudio(ctx, { ...song, level: (level ?? song.level) * gain }, loops);
  const ms = performance.now() - t0;
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1), from = Math.round((loops - 1) * L * SR), to = Math.round(loops * L * SR);
  const mono = new Float32Array(to - from);
  let peak = 0, clipped = 0;
  for (let i = from; i < to; i++) { mono[i - from] = (l[i] + r[i]) / 2; const a = Math.max(Math.abs(l[i]), Math.abs(r[i])); if (a > peak) peak = a; if (a >= 0.999) clipped++; }
  if (!pcmOut) return { id: song.id, name: song.name, seconds: L, peakDb: db(peak), rmsADb: db(rmsA(mono)), clipped, dropped, most, ms, pcm: '' };
  const pcm = new Int16Array(n * 2);
  for (let i = 0; i < n; i++) { pcm[2 * i] = Math.max(-32767, Math.min(32767, l[i] * 32767)); pcm[2 * i + 1] = Math.max(-32767, Math.min(32767, r[i] * 32767)); }
  const bytes = new Uint8Array(pcm.buffer); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { id: song.id, name: song.name, seconds: L, peakDb: db(peak), rmsADb: db(rmsA(mono)), clipped, dropped, most, ms, pcm: btoa(bin) };
}
