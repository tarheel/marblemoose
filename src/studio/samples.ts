/**
 * Recorded instruments: one short MP3 per instrument every three semitones, made by
 * tools/samples/build.py from the Musyng Kite soundfont (CC BY-SA 3.0; public/samples/LICENSE.md).
 * They are fetched only when a song that uses them is chosen, and kept for the page's life.
 * Held sounds (brass, reeds, bowed strings, organ, choir) loop over a crossfaded stretch, so a note
 * lasts as long as it is written.
 */

/** Each recorded instrument: its range (MIDI) and release (seconds after the written length). Keep in step with tools/samples/build.py. */
export const REC = {
  nylon: { range: [40, 84], rel: 0.15 }, steelgtr: { range: [40, 86], rel: 0.15 }, cleangtr: { range: [40, 88], rel: 0.12 },
  mutegtr: { range: [40, 84], rel: 0.04 }, drivegtr: { range: [40, 88], rel: 0.1 }, distgtr: { range: [28, 84], rel: 0.08 },
  trumpet: { range: [52, 84], rel: 0.1 }, trombone: { range: [34, 72], rel: 0.12 }, horn: { range: [34, 77], rel: 0.2 },
  tuba: { range: [26, 58], rel: 0.15 }, brass: { range: [40, 84], rel: 0.12 }, altosax: { range: [49, 81], rel: 0.1 },
  tenorsax: { range: [44, 76], rel: 0.1 }, strings: { range: [28, 96], rel: 0.35 }, violin: { range: [55, 96], rel: 0.25 },
  cello: { range: [36, 76], rel: 0.25 }, contrabass: { range: [28, 55], rel: 0.25 }, pizzicato: { range: [28, 96], rel: 0.1 },
  harp: { range: [24, 103], rel: 0.5 }, timpani: { range: [36, 57], rel: 0.5 }, flute: { range: [60, 96], rel: 0.12 },
  piccolo: { range: [74, 108], rel: 0.1 }, clarinet: { range: [50, 91], rel: 0.12 }, oboe: { range: [58, 91], rel: 0.12 },
  bassoon: { range: [34, 72], rel: 0.12 }, piano: { range: [21, 108], rel: 0.25 }, epiano: { range: [28, 100], rel: 0.2 },
  organ: { range: [36, 96], rel: 0.06 }, choir: { range: [43, 84], rel: 0.45 }, upright: { range: [28, 60], rel: 0.08 },
  ebass: { range: [28, 64], rel: 0.06 }, slapbass: { range: [28, 64], rel: 0.05 }, vibes: { range: [53, 89], rel: 0.6 },
  glock: { range: [67, 108], rel: 0.4 }, celesta: { range: [60, 108], rel: 0.4 }, accordion: { range: [53, 89], rel: 0.1 },
  harmonica: { range: [60, 84], rel: 0.08 }, steeldrums: { range: [52, 88], rel: 0.3 },
  oohs: { range: [48, 84], rel: 0.4 }, warmpad: { range: [36, 96], rel: 0.6 }, polypad: { range: [36, 96], rel: 0.4 },
  halopad: { range: [36, 96], rel: 0.8 }, synthstrings: { range: [36, 96], rel: 0.4 }, harpsichord: { range: [36, 96], rel: 0.15 },
  jazzgtr: { range: [40, 86], rel: 0.12 },
  // Real players in a room, from VS Chamber Orchestra: Community Edition (public domain; tools/samples/vsco.py).
  vpiano: { range: [21, 108], rel: 0.4 }, vviolins: { range: [55, 91], rel: 0.4 }, vviolas: { range: [48, 86], rel: 0.4 },
  vcellos: { range: [36, 76], rel: 0.4 }, vsolovln: { range: [55, 98], rel: 0.3 }, vharp: { range: [28, 103], rel: 0.8 },
  vflute: { range: [60, 96], rel: 0.2 }, vclarinet: { range: [50, 91], rel: 0.2 }, voboe: { range: [58, 91], rel: 0.2 },
  vhorn: { range: [34, 77], rel: 0.3 }, vmarimba: { range: [41, 96], rel: 0.6 }, vpizz: { range: [55, 91], rel: 0.2 },
  vspic: { range: [55, 91], rel: 0.12 }, vcellospic: { range: [36, 76], rel: 0.12 },
  // Real recordings of places and recorded percussion loops (CC0, Freesound; tools/samples/clips.py). Play at 60 for their own
  // pitch and speed; they loop for as long as a note is held. The percussion loops are 4 bars at 90 beats a minute (dnbloop: 160).
  birds: { range: [55, 65], rel: 2 }, desertwind: { range: [55, 65], rel: 2 }, snowwind: { range: [55, 65], rel: 2 },
  crickets: { range: [55, 65], rel: 2 }, waves: { range: [55, 65], rel: 2 }, rain: { range: [55, 65], rel: 2 },
  storm: { range: [55, 65], rel: 2 }, fire: { range: [55, 65], rel: 2 }, vinyl: { range: [55, 65], rel: 1 },
  tripbeat: { range: [55, 65], rel: 0.05 }, loop37: { range: [55, 65], rel: 0.05 }, arabperc: { range: [55, 65], rel: 0.05 },
  dnbloop: { range: [55, 65], rel: 0.05 },
} as const satisfies Record<string, { range: readonly [number, number]; rel: number }>;
export type RecName = keyof typeof REC;
/** How a song names a recorded instrument: "rec:trumpet". */
export type RecInst = `rec:${RecName}`;
export const isRec = (inst: string): inst is RecInst => inst.startsWith('rec:');
export const recName = (inst: RecInst) => inst.slice(4) as RecName;

interface Zone { gain: number; loop?: [number, number] }
type Manifest = Record<string, { held: boolean; zones: Record<string, Zone> }>;
export interface RecZone { midi: number; buffer: AudioBuffer; loop?: [number, number] }
export interface RecSet { name: RecName; held: boolean; zones: RecZone[] }

const base = () => ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') + 'samples/';
let manifest: Promise<Manifest> | null = null;
const sets = new Map<RecName, Promise<RecSet>>();
/** Loaded sets, for playing without waiting. */
export const READY = new Map<RecName, RecSet>();

/** Fetches and decodes one recorded instrument (once; later calls share the same promise). */
export function loadRec(ctx: BaseAudioContext, name: RecName): Promise<RecSet> {
  let p = sets.get(name);
  if (p) return p;
  manifest ??= fetch(base() + 'manifest.json').then(r => r.json());
  p = manifest.then(async m => {
    const info = m[name];
    if (!info) throw new Error('No recorded instrument ' + name);
    const zones = await Promise.all(Object.entries(info.zones).map(async ([midi, z]) => {
      const data = await (await fetch(`${base()}${name}/${midi}.mp3`)).arrayBuffer();
      const buffer = await new Promise<AudioBuffer>((ok, fail) => ctx.decodeAudioData(data, ok, fail));
      return { midi: +midi, buffer, loop: z.loop };
    }));
    const set = { name, held: info.held, zones: zones.sort((a, b) => a.midi - b.midi) };
    READY.set(name, set);
    return set;
  });
  p.catch(() => sets.delete(name));     // a failed fetch can be tried again later
  sets.set(name, p);
  return p;
}

/** The zone nearest a note. */
export function nearest(set: RecSet, midi: number): RecZone {
  let best = set.zones[0];
  for (const z of set.zones) if (Math.abs(z.midi - midi) < Math.abs(best.midi - midi)) best = z;
  return best;
}
