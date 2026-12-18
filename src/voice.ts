import { voiceKey, voiceHash } from './voiceKey';

/**
 * Marblebot's voice. Lines are recorded ahead of time (tools/voice: the Kokoro voice "Alice" with a light "little robot"
 * effect, the owner's pick, 2026-12-18) as small MP3s in public/voice, named by a hash of the line's words
 * (src/voiceKey.ts). A clip is fetched the first time its line is said and kept.
 *
 * Two kinds of line: 'guide' (Marblebot's own words, the game's messages and refusals) and 'ui' (the name of a button,
 * tab or piece as it is tapped). Settings' "Marblebot talks" chooses Everything (both), Guide only, or Off.
 * A new line cuts off the one playing, the music dips while it talks, and the same line tapped again straight away is
 * not repeated. A guide line with no clip is read by the device's own voice instead (and noted in `missing`); a ui
 * line with no clip stays quiet.
 */
export type Talk = 'all' | 'guide' | 'off';
export const TALKS: Talk[] = ['all', 'guide', 'off'];
export type LineKind = 'guide' | 'ui';

/** What the voice needs from Sound (src/audio.ts). */
export interface VoiceOut {
  voiceOut(): { ctx: BaseAudioContext; bus: AudioNode } | null;
  duck(on: boolean): void;
  muted: boolean;
}

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'voice/';
/** The same line again within this long is not said twice (a child tapping a button over and over). */
const REPEAT_MS = 1500;

export class Voice {
  talk: Talk = 'all';
  /** Lines asked for that have no recording (add them to tools/voice/extra.txt, or to the game's text, and re-record). */
  readonly missing = new Set<string>();
  private clips: Record<string, number> | null = null;
  private loading: Promise<void> | null = null;
  private bufs = new Map<string, Promise<AudioBuffer | null>>();
  private src: AudioBufferSourceNode | null = null;
  /** Bumped by every new line and by stop(): a clip still loading for an older one is dropped. */
  private seq = 0;
  private last = { key: '', at: 0 };

  /** Called as each line starts, with how long it lasts in seconds (a face can move its mouth: bot.talk). */
  onTalk: (secs: number) => void = () => {};

  constructor(private out: VoiceOut) {}

  /** Fetches the list of recorded lines (once; again later if it failed). */
  load(): Promise<void> {
    if (this.loading) return this.loading;
    if (typeof fetch !== 'function') return Promise.resolve();
    this.loading = fetch(base() + 'manifest.json').then(r => r.json()).then(m => { this.clips = m; }).catch(() => { this.loading = null; });
    return this.loading;
  }

  /** True if this line has a recording (false until the list has loaded). */
  has(text: string) { return !!this.clips && voiceHash(voiceKey(text)) in this.clips; }

  /** Would a line of this kind be said now? */
  wants(kind: LineKind) { return !this.out.muted && (kind === 'ui' ? this.talk === 'all' : this.talk !== 'off'); }

  /** Says a line (see the class note). Returns at once; the clip may take a moment to arrive the first time. */
  speak(text: string, kind: LineKind = 'guide') {
    if (!this.wants(kind)) return;
    const key = voiceKey(text); if (!key) return;
    const now = performance.now();
    if (key === this.last.key && now - this.last.at < REPEAT_MS) return;
    this.last = { key, at: now };
    const n = ++this.seq;
    void this.say(text, kind, n);
  }

  /** Says lines one after another (the challenge card's "Read it to me"). A new line or stop() ends it. */
  async speakAll(texts: string[]) {
    if (!this.wants('guide')) return;
    const n = ++this.seq; this.last = { key: '', at: 0 };
    for (const t of texts) {
      if (n !== this.seq) return;
      await this.say(t, 'guide', n);
      await new Promise(r => setTimeout(r, 120));
    }
  }

  /** Stops talking. */
  stop() {
    this.seq++;
    this.cut();
    try { globalThis.speechSynthesis?.cancel(); } catch { /* none */ }
    this.out.duck(false);
  }

  /** Plays one line if `n` is still the latest; resolves when it has been said (or skipped). */
  private async say(text: string, kind: LineKind, n: number): Promise<void> {
    const o = this.out.voiceOut(); if (!o) return;       // no sound before the first touch
    await this.load();
    if (n !== this.seq) return;
    const h = voiceHash(voiceKey(text));
    if (!this.clips || !(h in this.clips)) {
      this.missing.add(text);
      if (kind === 'guide' && this.clips) return this.fallback(text, n);
      return;
    }
    const buf = await this.clip(o.ctx, h);
    if (!buf || n !== this.seq) return;
    this.cut();
    try { globalThis.speechSynthesis?.cancel(); } catch { /* none */ }
    const src = o.ctx.createBufferSource(); src.buffer = buf; src.connect(o.bus);
    this.src = src; this.out.duck(true); this.onTalk(buf.duration);
    await new Promise<void>(done => {
      src.onended = () => { if (this.src === src) { this.src = null; this.out.duck(false); } done(); };
      src.start();
    });
  }

  private cut() {
    if (!this.src) return;
    const s = this.src; this.src = null; s.onended = null;
    try { s.stop(); } catch { /* already stopped */ }
  }

  private clip(ctx: BaseAudioContext, h: string): Promise<AudioBuffer | null> {
    let p = this.bufs.get(h);
    if (!p) {
      p = fetch(base() + h + '.mp3').then(r => r.arrayBuffer())
        .then(data => new Promise<AudioBuffer>((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
        .catch(() => { this.bufs.delete(h); return null; });
      this.bufs.set(h, p);
    }
    return p;
  }

  /** The device's own voice, for a guide line with no recording: British and a little high, to be near Alice. */
  private fallback(text: string, n: number): Promise<void> {
    const synth = globalThis.speechSynthesis; if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return Promise.resolve();
    this.cut(); synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices().filter(v => /^en/i.test(v.lang));
    u.voice = voices.find(v => /en.GB/i.test(v.lang) && /female|kate|serena|stephanie|martha|alice/i.test(v.name)) ?? voices.find(v => /en.GB/i.test(v.lang)) ?? voices[0] ?? null;
    u.pitch = 1.3; u.rate = 1.05;
    this.out.duck(true);
    return new Promise(done => {
      const end = () => { if (n === this.seq) this.out.duck(false); done(); };
      u.onend = end; u.onerror = end;
      synth.speak(u); this.onTalk(Math.max(0.6, text.split(/\s+/).length * 0.36));
    });
  }
}

/** What a tapped control is called, most specific first: its own label, then its visible words. */
export function controlNames(el: HTMLElement): string[] {
  const out: string[] = [];
  const push = (s: string | null | undefined) => { const t = s?.replace(/\s+/g, ' ').trim(); if (t && !out.includes(t)) out.push(t); };
  push(el.dataset.say);
  push(el.getAttribute('aria-label'));
  push(el.querySelector('span')?.textContent);
  push(el.textContent);
  push(el.title);
  return out;
}
