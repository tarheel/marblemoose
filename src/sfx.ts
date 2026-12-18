/**
 * Recorded sound effects: real recordings (CC0, from freesound.org) that Sound in src/audio.ts plays in place of
 * its made-up sounds once they have loaded. tools/sfx/build.py makes the files in public/sfx and their manifest:
 * each sound has one to three takes (a random one plays each time) and a gain that keeps it as loud as the
 * made-up sound was. Looping sounds are WAV, crossfaded so they repeat without a seam.
 */

interface Entry { files: string[]; gain: number; secs: number }
type Manifest = Record<string, Entry>;

export interface PlayOpts {
  /** When to start (an AudioContext time); default now. */
  at?: number;
  /** Loudness, on top of the manifest's gain (1 = as loud as the made-up sound). */
  vol?: number;
  /** Playback speed (also pitch). A little random wobble is added unless `exact`. */
  rate?: number;
  exact?: boolean;
  /** Seconds into the recording to start from. */
  offset?: number;
  /** Play for this long (looping if `loop`), fading out over `fadeOut` at the end. */
  dur?: number;
  fadeIn?: number;
  fadeOut?: number;
  loop?: boolean;
  /** Which take (default random). */
  take?: number;
}

export interface Playing { src: AudioBufferSourceNode; gain: GainNode }

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'sfx/';

export class SfxBank {
  private sounds = new Map<string, { takes: AudioBuffer[]; gain: number }>();
  private loading: Promise<void> | null = null;

  /** Fetches and decodes every recording (once). A sound that fails to load keeps its made-up version. */
  load(ctx: BaseAudioContext): Promise<void> {
    if (this.loading) return this.loading;
    if (typeof fetch !== 'function') return (this.loading = Promise.resolve());
    this.loading = fetch(base() + 'manifest.json').then(r => r.json() as Promise<Manifest>).then(async m => {
      await Promise.all(Object.entries(m).map(async ([name, e]) => {
        try {
          const takes = await Promise.all(e.files.map(async f => {
            const data = await (await fetch(base() + f)).arrayBuffer();
            return new Promise<AudioBuffer>((ok, fail) => ctx.decodeAudioData(data, ok, fail));
          }));
          this.sounds.set(name, { takes, gain: e.gain });
        } catch { /* stays made-up */ }
      }));
    }).catch(() => { this.loading = null; });     // try again on a later touch
    return this.loading ?? Promise.resolve();
  }

  has(name: string) { return this.sounds.has(name); }

  /** The manifest's gain for a sound (1 if not loaded). */
  gain(name: string) { return this.sounds.get(name)?.gain ?? 1; }

  /** Length of a take in seconds (the first if not given), or 0 if not loaded. */
  secs(name: string, take = 0) { const s = this.sounds.get(name); return s ? s.takes[Math.min(take, s.takes.length - 1)].duration : 0; }

  /** Plays a recording into `out`; null if it has not loaded (the caller then makes its own sound). */
  play(ctx: BaseAudioContext, out: AudioNode, name: string, o: PlayOpts = {}): Playing | null {
    const s = this.sounds.get(name); if (!s) return null;
    const buf = s.takes[o.take !== undefined ? Math.min(o.take, s.takes.length - 1) : Math.floor(Math.random() * s.takes.length)];
    const t = Math.max(ctx.currentTime, o.at ?? ctx.currentTime);
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf; src.loop = !!o.loop;
    src.playbackRate.value = (o.rate ?? 1) * (o.exact ? 1 : 1 + (Math.random() - 0.5) * 0.08);
    const v = s.gain * (o.vol ?? 1);
    const fi = o.fadeIn ?? 0, fo = o.fadeOut ?? 0;
    if (fi > 0) { gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(Math.max(v, 0.0002), t + fi); }
    else gain.gain.setValueAtTime(v, t);
    src.connect(gain).connect(out);
    src.start(t, o.offset ?? 0);
    if (o.dur !== undefined) {
      const end = t + Math.max(0.02, o.dur);
      if (fo > 0) { gain.gain.setValueAtTime(Math.max(v, 0.0002), Math.max(t + fi, end - fo)); gain.gain.exponentialRampToValueAtTime(0.0001, end); }
      src.stop(end + 0.02);
    }
    return { src, gain };
  }
}
