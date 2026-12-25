import { voiceKey, voiceHash } from './voiceKey';
import { allRacerNames } from './core/marbles';

/**
 * Marblebot's voice. Lines are recorded ahead of time (tools/voice: a Supertonic voice pitched up, with a
 * "doubled" robot effect, the owner's picks, 2026-12-23) as small MP3s in public/voice, named by a hash of the line's words
 * (src/voiceKey.ts). A clip is fetched the first time its line is said and kept.
 *
 * Two kinds of line: 'guide' (Marblebot's own words, the game's messages and refusals) and 'ui' (the name of a button,
 * tab or piece as it is tapped). Settings' "Marblebot talks" chooses Everything (both), Guide only, or Off.
 * Guide lines wait their turn rather than cut each other off (see speak), the music dips while it talks, and the same
 * line tapped again straight away is not repeated. A guide line with no clip is read by the device's own voice instead (and noted in `missing`); a ui
 * line with no clip stays quiet.
 */
export type Talk = 'all' | 'guide' | 'off';
export const TALKS: Talk[] = ['all', 'guide', 'off'];
/** 'chat': Marblebot's own remarks in the scene (botMind.ts): said only when nothing else is, never waiting. */
export type LineKind = 'guide' | 'ui' | 'chat';

/** What the voice needs from Sound (src/audio.ts). */
export interface VoiceOut {
  /** `asked`: a line the player asked to hear (Read it to me), which plays even with the sound off. */
  voiceOut(asked?: boolean): { ctx: BaseAudioContext; bus: AudioNode } | null;
  duck(on: boolean): void;
  muted: boolean;
}

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'voice/';
/** The same line again within this long is not said twice (a child tapping a button over and over). */
const REPEAT_MS = 1500;
/** At most this many guide lines wait their turn; one that waited longer than STALE_MS is skipped. */
const QUEUE_MAX = 2, STALE_MS = 6000;
/** A breath between one line and the next. */
const GAP_MS = 250;
/** The breath between two sentences said from separate clips. */
const SENTENCE_GAP = 220;

interface Item { text: string; kind: LineKind; at: number; keep?: boolean; asked?: boolean }

export class Voice {
  talk: Talk = 'all';
  /** Lines asked for that have no recording (add them to tools/voice/extra.txt, or to the game's text, and re-record). */
  readonly missing = new Set<string>();
  private clips: Record<string, number> | null = null;
  private loading: Promise<void> | null = null;
  private bufs = new Map<string, Promise<AudioBuffer | null>>();
  private src: AudioBufferSourceNode | null = null;
  /** The line being said (or loading), and the guide lines waiting their turn. */
  private cur: Item | null = null;
  private queue: Item[] = [];
  /** Bumped by every line started and by stop(): anything still loading or waiting for an older one is dropped. */
  private gen = 0;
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

  /** True while a line is being said (or loading). */
  get speaking() { return !!this.cur; }

  /**
   * Says a line. Who waits for whom (owner, 2026-12-18: "its next statement cuts off the previous one"):
   * - a guide line is never cut off by another line: a new one waits its turn (at most QUEUE_MAX wait; one that waited
   *   longer than STALE_MS is dropped, since what it was about has passed);
   * - a button's name never interrupts a guide line (it is dropped), but a guide line does cut a name short;
   * - a name cuts off the name before it (quick taps).
   */
  speak(text: string, kind: LineKind = 'guide') {
    if (!this.wants(kind)) return;
    const key = voiceKey(text); if (!key) return;
    if (kind === 'chat') { if (this.cur || this.queue.length) return; this.last = { key, at: performance.now() }; this.start({ text, kind: 'guide', at: performance.now() }); return; }
    const now = performance.now();
    if (key === this.last.key && now - this.last.at < REPEAT_MS) return;
    this.last = { key, at: now };
    const it: Item = { text, kind, at: now };
    if (!this.cur || this.cur.kind === 'ui') { if (kind === 'guide' || !this.queue.length) this.start(it); return; }
    if (kind === 'ui') return;
    if (voiceKey(this.cur.text) === key || this.queue.some(q => voiceKey(q.text) === key)) return;
    this.queue.push(it);
    while (this.queue.length > QUEUE_MAX) { const i = this.queue.findIndex(q => !q.keep); if (i < 0) break; this.queue.splice(i, 1); }
  }

  /**
   * Says lines one after another (the challenge card's "Read it to me"): what was being said stops first. The player
   * asked for these, so they are said even with the sound off or Marblebot talks set to Off (owner, 2026-12-20).
   */
  speakAll(texts: string[]) {
    this.stop();
    const now = performance.now();
    this.queue = texts.filter(t => voiceKey(t)).map(text => ({ text, kind: 'guide' as const, at: now, keep: true, asked: true }));
    this.next(0);
  }

  /** Stops talking and forgets the lines waiting. */
  stop() {
    this.gen++; this.queue = []; this.cur = null;
    this.cut();
    try { globalThis.speechSynthesis?.cancel(); } catch { /* none */ }
    this.out.duck(false);
  }

  private start(it: Item) {
    this.cut();
    try { globalThis.speechSynthesis?.cancel(); } catch { /* none */ }
    const g = ++this.gen; this.cur = it;
    void this.say(it, g).then(() => { if (g === this.gen) { this.cur = null; this.next(GAP_MS); } });
  }

  /** The next waiting line, after a short breath; the music comes back when there is none. */
  private next(wait: number) {
    const now = performance.now();
    while (this.queue.length) {
      const it = this.queue.shift()!;
      if (it.keep || now - it.at < STALE_MS) {
        const g = this.gen; this.cur = it;
        setTimeout(() => { if (g === this.gen) this.start(it); }, wait);
        return;
      }
    }
    this.out.duck(false);
  }

  /** Plays one line while `g` is still the latest; resolves when it has been said (or skipped). */
  private async say(it: Item, g: number): Promise<void> {
    const o = this.out.voiceOut(it.asked); if (!o) return;       // no sound before the first touch
    await this.load();
    if (g !== this.gen) return;
    const said = this.clips ? clipsFor(it.text, this.clips) : null;
    if (!said) {
      this.missing.add(it.text);
      if (it.kind === 'guide' && this.clips) return this.fallback(it.text, g);
      return;
    }
    // Clips of one sentence follow straight on; sentences have a short breath between them.
    const hs = said.flatMap((s, i) => (i ? ['', ...s] : s));
    const bufs = await Promise.all(hs.map(h => (h ? this.clip(o.ctx, h) : Promise.resolve(null))));
    if (bufs.some((b, i) => hs[i] && !b) || g !== this.gen) return;
    this.out.duck(true); this.onTalk(bufs.reduce((n, b) => n + (b ? b.duration : SENTENCE_GAP / 1000), 0));
    for (const buf of bufs) {
      if (g !== this.gen) return;
      if (!buf) { await new Promise(r => setTimeout(r, SENTENCE_GAP)); continue; }
      const src = o.ctx.createBufferSource(); src.buffer = buf; src.connect(o.bus);
      this.src = src;
      await new Promise<void>(done => {
        const t = setTimeout(done, buf!.duration * 1000 + 1000);      // in case "ended" never comes
        src.onended = () => { clearTimeout(t); if (this.src === src) this.src = null; done(); };
        src.start();
      });
    }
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

  /** The device's own voice, for a guide line with no recording: British and a little high, to be near Marblebot's. */
  private fallback(text: string, g: number): Promise<void> {
    const synth = globalThis.speechSynthesis; if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return Promise.resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices().filter(v => /^en/i.test(v.lang));
    u.voice = voices.find(v => /en.GB/i.test(v.lang) && /female|kate|serena|stephanie|martha|alice/i.test(v.name)) ?? voices.find(v => /en.GB/i.test(v.lang)) ?? voices[0] ?? null;
    u.pitch = 1.3; u.rate = 0.95;
    const secs = Math.max(0.6, text.split(/\s+/).length * 0.4);
    this.out.duck(true); this.onTalk(secs);
    return new Promise(done => {
      const t = setTimeout(done, secs * 1000 + 3000);               // iPads sometimes never say "end"
      const end = () => { clearTimeout(t); done(); };
      u.onend = end; u.onerror = end;
      if (g === this.gen) synth.speak(u); else end();
    });
  }
}

/** Racer names as keys, longest first (so "red cat" is found before "red"). */
let nameKeys: string[] | null = null;

/**
 * The clips that say a line: its own recording, or, for a line with a racer's name in it ("Orange Cat wins!"), the
 * words before the name, the name, and the words after, each recorded on its own (a lineup can hold hundreds of names,
 * too many to record every line with each). Null if the line cannot be said.
 */
export function clipsFor(text: string, clips: Record<string, number>): string[][] | null {
  const whole = voiceHash(voiceKey(text));
  if (whole in clips) return [[whole]];
  nameKeys ??= allRacerNames().map(voiceKey).filter(Boolean).sort((a, b) => b.length - a.length);
  const out: string[][] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const key = voiceKey(sentence); if (!key) continue;
    if (voiceHash(key) in clips) { out.push([voiceHash(key)]); continue; }
    const n = nameKeys.find(n => (' ' + key + ' ').includes(' ' + n + ' '));
    if (!n) return null;
    const at = (' ' + key + ' ').indexOf(' ' + n + ' ');
    const parts = [key.slice(0, at).trim(), n, key.slice(at + n.length).trim()].filter(Boolean).map(voiceHash);
    if (!parts.every(h => h in clips)) return null;
    out.push(parts);
  }
  return out.length ? out : null;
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
