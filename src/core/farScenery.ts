/**
 * Far scenery (2026-12-25): what stands beyond the real props of core/scenery.ts, so a land does not look empty from
 * about 100 units out. Two things per skin, both drawn only (src/far3d.ts), neither part of `placeProps` or
 * `scenery.props()`, so disasters, the sightline veil and the passers-by know nothing of them:
 *
 * - far props: flat pictures of trees, rocks, sweets... (rendered from the real models when the land is first shown),
 *   in groves, thinning out gently with distance;
 * - the horizon: one ring of low land shapes in the haze (hills, mesas, peaks, crater rims, candy mounds).
 *
 * No rendering in here, so tests run it in Node. The same skin, map and seed always give the same far props, from a
 * random sequence of their own: the real props stay exactly where they are.
 */
import { snowLine, type Terrain } from './terrain';
import { builtPoints, KEEP, skinOf, type Built, type SkinId } from './scenery';

/** One of the models a picture is made of: a kind of the skin (its real or faceted model) or one made for the far scenery (`far:` ids, src/farModels3d.ts), and how it stands. */
export interface FarPiece { model: string; x: number; z: number; size: number; turn: number; color?: number }
/**
 * A picture: one or more models standing together (a grove is cheaper as one picture than as five), so high and so wide
 * (from its middle, roughly) at size 1. `lie`: flat on the ground (a crater), so its height on the screen follows how
 * steeply it is seen. `noSnow`: never where the ground shows snow.
 */
export interface FarPicture { id: string; pieces: FarPiece[]; h: number; r: number; lie?: boolean; noSnow?: boolean }
/**
 * A scatter of pictures: `count` places tried between `from` and `to` units from the start; `lean` 1 spreads them evenly
 * by distance (so the ground thins out as one over the distance, which looks even from the start), more puts more of
 * them near. `pics` are picture ids with weights; `group` stand together within `spread`; sizes from `size[0]` to `size[1]`.
 * `haze`: the most of the haze's color they ever take (1: they melt away; a giant on the horizon keeps a little of its own).
 */
export interface FarLayer { count: number; from: number; to: number; lean: number; pics: [string, number][]; group: [number, number]; spread: number; size: [number, number]; haze?: number }
export type HorizonStyle = 'hills' | 'mesas' | 'peaks' | 'rims' | 'candy' | 'clouds';
/** The horizon ring: its shapes, about how high the tallest are, its colors low, high and in between, and the most haze it takes at its top. */
export interface Horizon { style: HorizonStyle; h: number; low: number[]; high: number[]; haze: number }
export interface FarSpec { pictures: FarPicture[]; layers: FarLayer[]; horizon: Horizon | null }

/** The ring's radii: where the shapes rise from the plain and where they are down again behind. */
export const RING = { from: 430, to: 590 };
/** On a land in the sea, the horizon's foot from here out counts as a shore that far props may stand on. */
const SHORE = RING.from + 6;
/** Slopes steeper than this (rise over run) take no far prop: canyon walls, crags. */
export const FAR_SLOPE = 0.6;

/** A small seeded random number generator (mulberry32), as core/scenery.ts's. */
export function farRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function farHash(s: string) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }

/** One model on its own. */
const one = (id: string, model: string, h: number, r: number, turn = 0, o: Partial<FarPicture> & { color?: number } = {}): FarPicture => {
  const { color, ...rest } = o;
  return { id, h, r, pieces: [{ model, x: 0, z: 0, size: 1, turn, color }], ...rest };
};
/** Several models standing together in a patch `r` across its middle, picked in turn from `models`, always the same for the same id. */
function clump(id: string, models: (string | [string, number])[], n: number, r: number, h: number, size: [number, number], o: Partial<FarPicture> = {}): FarPicture {
  const rnd = farRandom(farHash(id)), pieces: FarPiece[] = [];
  for (let k = 0; k < n; k++) {
    // Spread like a sunflower's seeds, so none stands inside another, wider than deep.
    const a = k * 2.39996 + rnd() * 0.6, d = r * 0.82 * Math.sqrt((k + 0.4) / n), m = models[k % models.length];
    pieces.push({ model: typeof m === 'string' ? m : m[0], color: typeof m === 'string' ? undefined : m[1], x: Math.cos(a) * d, z: Math.sin(a) * d, size: size[0] + (size[1] - size[0]) * rnd(), turn: rnd() * Math.PI * 2 });
  }
  return { id, h, r, pieces, ...o };
}

const tree = { noSnow: true };
/** The candy colors. */
const C = { pink: 0xff3f8e, red: 0xff4a4a, purple: 0x9a5cff, orange: 0xff8a2a, teal: 0x2fc7c0, yellow: 0xffd92e, blue: 0x2f9dff, green: 0x3fcf5a };

export const FAR: Partial<Record<SkinId, FarSpec>> = {
  meadow: {
    pictures: [
      one('tree1', 'tree', 3.6, 1.3, 0, tree), one('tree2', 'tree', 3.6, 1.3, 2.1, tree), one('pine1', 'pine', 4.4, 1.1, 0, tree),
      one('rock1', 'rock', 0.8, 0.8, 0.6),
      clump('bushes', ['bush'], 5, 2.6, 0.9, [0.8, 1.3], tree),
      clump('grove1', ['tree'], 6, 5, 4, [0.85, 1.2], tree), clump('grove2', ['tree', 'tree', 'pine'], 8, 6, 5, [0.8, 1.2], tree),
      clump('pines1', ['pine'], 7, 4.6, 5.2, [0.8, 1.2], tree), clump('wood', ['pine', 'tree', 'pine'], 13, 9, 5.2, [0.8, 1.25], tree),
    ],
    layers: [
      { count: 1050, from: 56, to: 330, lean: 1.25, group: [2, 5], spread: 11, size: [0.85, 1.35], pics: [['tree1', 4], ['tree2', 4], ['pine1', 5], ['bushes', 3], ['rock1', 1.5]] },
      { count: 480, from: 115, to: 520, lean: 1.05, group: [1, 4], spread: 24, size: [0.9, 1.5], pics: [['grove1', 3], ['grove2', 3], ['pines1', 3], ['wood', 4]] },
    ],
    horizon: { style: 'hills', h: 34, low: [0x4d6b2e, 0x5c7a35], high: [0x2f4a24, 0x3c5a2a], haze: 0.72 },
  },
  desert: {
    pictures: [
      one('saguaro1', 'saguaro', 3.4, 0.9, 0.3), one('saguaro2', 'saguaro', 3.4, 0.9, 1.7),
      one('mesa1', 'mesa', 4.6, 1.8, 0), one('mesa2', 'mesa', 4.6, 1.8, 2.2), one('redrock1', 'redrock', 0.8, 0.8, 0.5),
      clump('scrub', ['drybush', 'drybush', 'barrel'], 7, 3.4, 0.8, [0.8, 1.4]),
      clump('cacti', ['saguaro', 'drybush', 'saguaro'], 6, 5, 3.6, [0.7, 1.15]),
      clump('stacks', ['mesa', 'redrock', 'mesa'], 5, 5, 5, [0.6, 1.15]),
    ],
    layers: [
      { count: 760, from: 56, to: 330, lean: 1.25, group: [1, 4], spread: 13, size: [0.85, 1.4], pics: [['saguaro1', 4], ['saguaro2', 4], ['scrub', 6], ['redrock1', 3], ['mesa1', 0.8]] },
      { count: 260, from: 125, to: 520, lean: 1.05, group: [1, 3], spread: 26, size: [0.9, 1.6], pics: [['cacti', 4], ['scrub', 3], ['stacks', 2]] },
      { count: 46, from: 170, to: 440, lean: 1, group: [1, 3], spread: 22, size: [2.2, 4.5], pics: [['mesa1', 2], ['mesa2', 2], ['stacks', 1]] },
    ],
    horizon: { style: 'mesas', h: 42, low: [0xc79a62, 0xb98550], high: [0x9c4f33, 0xb5623f], haze: 0.7 },
  },
  snow: {
    pictures: [
      one('snowpine1', 'snowpine', 4.6, 1.2, 0, tree), one('snowpine2', 'snowpine', 4.6, 1.2, 2.1, tree), one('bare1', 'bare', 3, 0.9, 0, tree),
      one('icerock1', 'icerock', 1, 0.9, 0.4),
      clump('pines1', ['snowpine'], 7, 4.8, 5.4, [0.75, 1.2], tree), clump('pines2', ['snowpine', 'snowpine', 'bare'], 9, 6.5, 5.4, [0.75, 1.2], tree),
      clump('wood', ['snowpine'], 14, 9, 5.4, [0.75, 1.25], tree),
    ],
    layers: [
      { count: 860, from: 56, to: 330, lean: 1.25, group: [2, 5], spread: 11, size: [0.85, 1.35], pics: [['snowpine1', 5], ['snowpine2', 5], ['bare1', 2], ['icerock1', 1.5]] },
      { count: 400, from: 125, to: 520, lean: 1.05, group: [1, 4], spread: 24, size: [0.9, 1.5], pics: [['pines1', 4], ['pines2', 3], ['wood', 4]] },
    ],
    horizon: { style: 'peaks', h: 78, low: [0x8f9fb2, 0x7f90a5], high: [0xffffff, 0xf2f7ff], haze: 0.68 },
  },
  moon: {
    pictures: [
      one('crater1', 'crater', 0.25, 2.6, 0, { lie: true }), one('crater2', 'crater', 0.25, 2.6, 1.9, { lie: true }),
      one('boulder1', 'boulder', 1.3, 1.1, 0), one('boulder2', 'boulder', 1.3, 1.1, 2.3),
      clump('stones', ['pebbles', 'boulder', 'pebbles'], 6, 4, 1.4, [0.5, 1.1]),
      clump('boulders', ['boulder'], 5, 4, 1.6, [0.5, 1.3]),
    ],
    layers: [
      { count: 640, from: 56, to: 400, lean: 1.2, group: [1, 4], spread: 13, size: [0.8, 1.7], pics: [['boulder1', 3], ['boulder2', 3], ['stones', 5], ['boulders', 3]] },
      { count: 340, from: 75, to: 520, lean: 1.05, group: [1, 2], spread: 26, size: [0.9, 5], pics: [['crater1', 1], ['crater2', 1]] },
      { count: 60, from: 180, to: 520, lean: 0.9, group: [1, 3], spread: 20, size: [2.5, 6], pics: [['boulder1', 1], ['boulder2', 1], ['boulders', 1]] },
    ],
    horizon: { style: 'rims', h: 40, low: [0x46464a, 0x525256], high: [0x66666a, 0x747478], haze: 0.5 },
  },
  // Jupiter's cloud tops: puffs and banks of them, storm ovals and swirls lying in the cloud deck, towering storm clouds
  // further out, and swells of cloud on the horizon.
  jupiter: {
    pictures: [
      one('puff1', 'puff', 0.9, 1.6, 0), one('puff2', 'puff', 0.9, 1.6, 2.2),
      one('oval1', 'oval', 0.2, 2.6, 0, { lie: true }), one('oval2', 'oval', 0.2, 2.6, 1.9, { lie: true }), one('eddy1', 'eddy', 0.15, 1.2, 0.7, { lie: true }),
      one('storm1', 'thunderhead', 12, 4.7, 0), one('storm2', 'thunderhead', 12, 4.7, 2.4),
      clump('bank', ['puff'], 7, 4.2, 1.6, [0.7, 1.6]),
      clump('front', ['thunderhead', 'puff', 'puff'], 5, 9, 12, [0.5, 1.05]),
    ],
    layers: [
      { count: 760, from: 56, to: 360, lean: 1.2, group: [1, 4], spread: 13, size: [0.85, 1.8], pics: [['puff1', 4], ['puff2', 4], ['bank', 5], ['eddy1', 1.5]] },
      { count: 300, from: 75, to: 520, lean: 1.05, group: [1, 2], spread: 26, size: [1, 4.5], pics: [['oval1', 1], ['oval2', 1], ['eddy1', 0.6]] },
      { count: 90, from: 130, to: 520, lean: 1, group: [1, 3], spread: 30, size: [0.9, 2.2], haze: 0.8, pics: [['storm1', 2], ['storm2', 2], ['front', 2]] },
    ],
    horizon: { style: 'clouds', h: 46, low: [0xc68a5c, 0xd8b088], high: [0xf3ecdc, 0xfbf8f0], haze: 0.7 },
  },
  candy: {
    pictures: [
      one('pop1', 'lollipop', 3.2, 1, 0.3, { color: C.pink }), one('pop2', 'lollipop', 3.2, 1, -0.3, { color: C.purple }),
      one('pop3', 'lollipop', 3.2, 1, 0.1, { color: C.orange }), one('pop4', 'lollipop', 3.2, 1, -0.1, { color: C.teal }),
      one('cane1', 'cane', 2.6, 0.7, 0.2, { color: 0xe0202c }), one('cane2', 'cane', 2.6, 0.7, 2.9, { color: 0x1fa64a }),
      one('bouquet', 'cotton', 3.4, 1.3, 0),
      one('drops1', 'gumdrop', 0.8, 0.6, 0, { color: C.red }), one('drops2', 'gumdrop', 0.8, 0.6, 1, { color: C.blue }), one('drops3', 'gumdrop', 0.8, 0.6, 2, { color: C.yellow }),
      one('mints', 'sweets', 0.4, 0.7, 0, { color: 0xe8202e }),
      one('gum1', 'far:gumdrop', 1, 0.62, 0, { color: C.pink }), one('gum2', 'far:gumdrop', 1, 0.62, 0, { color: C.green }), one('gum3', 'far:gumdrop', 1, 0.62, 0, { color: C.purple }),
      one('gum4', 'far:gumdrop', 1, 0.62, 0, { color: C.orange }), one('gum5', 'far:gumdrop', 1, 0.62, 0, { color: C.blue }),
      one('donut1', 'far:donut', 2.6, 1.3, 0.35, { color: C.pink }), one('donut2', 'far:donut', 2.6, 1.3, -0.3, { color: 0x6b3a22 }),
      one('cupcake1', 'far:cupcake', 2.6, 1.05, 0, { color: 0xffa8d6 }), one('cupcake2', 'far:cupcake', 2.6, 1.05, 1.4, { color: 0x9fe6d8 }),
      one('cake', 'far:cake', 3.2, 1.9, 0.4), one('cone', 'far:cone', 3.1, 0.85, 0),
      clump('heap', [['far:gumdrop', C.red], ['far:gumdrop', C.yellow], ['far:gumdrop', C.green], ['far:gumdrop', C.blue], ['far:gumdrop', C.pink], ['far:gumdrop', C.orange], ['far:gumdrop', C.purple]], 13, 3.2, 1.4, [0.7, 1.5]),
      clump('popwood1', [['lollipop', C.pink], ['cane', 0xe0202c], ['lollipop', C.yellow], ['lollipop', C.blue]], 9, 4.6, 3.8, [0.75, 1.25]),
      clump('popwood2', [['lollipop', C.red], ['cotton', 0xffffff], ['lollipop', C.green], ['cane', 0xe0202c]], 9, 5, 3.8, [0.75, 1.25]),
      clump('party', [['far:cupcake', 0xffa8d6], ['lollipop', C.purple], ['far:gumdrop', C.yellow], ['far:donut', C.orange], ['cane', 0x1fa64a], ['far:gumdrop', C.red], ['lollipop', C.teal]], 9, 4.8, 3.6, [0.7, 1.2]),
      clump('sprinkles', [['far:sprinkle', C.pink], ['far:sprinkle', C.yellow], ['far:sprinkle', C.blue], ['far:sprinkle', 0xffffff], ['far:sprinkle', C.green], ['far:sprinkle', C.orange]], 22, 2.2, 0.2, [0.8, 1.2], { lie: true }),
    ],
    layers: [
      // Small things among the real sweets, from past the usual run on: heaps of gumdrops, mints, spilled sprinkles.
      { count: 1100, from: 24, to: 150, lean: 1.0, group: [1, 4], spread: 7, size: [0.7, 1.3], pics: [['drops1', 2], ['drops2', 2], ['drops3', 2], ['mints', 3], ['gum1', 1], ['gum4', 1], ['gum5', 1], ['sprinkles', 5], ['heap', 0.7]] },
      { count: 1750, from: 36, to: 300, lean: 1.2, group: [2, 6], spread: 10, size: [0.85, 1.6], pics: [['pop1', 3], ['pop2', 3], ['pop3', 3], ['pop4', 3], ['cane1', 4], ['cane2', 2], ['bouquet', 3], ['gum1', 1], ['gum2', 1], ['gum3', 1], ['cupcake1', 1], ['cupcake2', 1], ['cone', 1], ['heap', 2]] },
      { count: 720, from: 120, to: 520, lean: 1.0, group: [1, 4], spread: 22, size: [1, 1.9], pics: [['popwood1', 4], ['popwood2', 4], ['party', 4], ['heap', 3]] },
      // Middle-sized: donuts, cakes and cupcakes as big as houses.
      { count: 170, from: 115, to: 430, lean: 1.05, group: [1, 3], spread: 20, size: [2, 4.5], pics: [['donut1', 2], ['donut2', 2], ['cupcake1', 2], ['cupcake2', 2], ['cake', 2], ['cone', 2], ['gum1', 1.5], ['gum2', 1.5], ['gum3', 1.5], ['gum4', 1.5], ['gum5', 1.5], ['pop1', 1], ['pop4', 1]] },
      // Giants on the horizon.
      { count: 110, from: 300, to: 500, lean: 0.8, group: [1, 2], spread: 26, size: [8, 15], haze: 0.62, pics: [['pop1', 2], ['pop2', 2], ['pop3', 2], ['pop4', 2], ['donut1', 2], ['donut2', 1], ['cake', 3], ['cupcake1', 2], ['cupcake2', 2], ['cone', 2], ['cane1', 3], ['gum2', 1], ['gum3', 1], ['gum5', 1]] },
    ],
    horizon: { style: 'candy', h: 44, low: [0xff6fb4, 0x9a70ff, 0x4fc4ff, 0xffa940, 0x55d684], high: [0xffffff, 0xfff3fa], haze: 0.52 },
  },
};

/** One far prop: which of its skin's pictures, where its base stands, its size, whether its picture is mirrored, the most haze it takes, and a number of its own (0 to 1). */
export interface FarProp { pic: number; x: number; y: number; z: number; size: number; flip: boolean; haze: number; own: number }

/**
 * Scatters a skin's far props over a land and the plain round it, nearest the start first (so what is in front is drawn
 * first). None in water, on slopes steeper than FAR_SLOPE, or (trees) on snow; those of one scatter keep a little apart.
 */
export function placeFar(skinId: string, terrain: Terrain): FarProp[] {
  const spec = FAR[skinOf(skinId).id], out: FarProp[] = [];
  if (!spec) return out;
  // Land in the sea: past it, the horizon's own shore is ground too.
  const shore = terrain.outer < terrain.water, ground = (x: number, z: number) => (shore && x * x + z * z > SHORE * SHORE ? terrain.water + 0.4 : terrain.height(x, z));
  const rnd = farRandom(farHash(`far:${skinId}:${terrain.id}:${terrain.seed}`)), snowAt = snowLine(terrain), at = new Map(spec.pictures.map((p, i) => [p.id, i]));
  for (const L of spec.layers) {
    const total = L.pics.reduce((a, p) => a + p[1], 0), cells = new Map<number, FarProp[]>(), CELL = 16, key = (x: number, z: number) => (Math.floor(z / CELL) + 64) * 256 + Math.floor(x / CELL) + 64;
    for (let t = 0; t < L.count; t++) {
      const a = rnd() * Math.PI * 2, d = L.from + (L.to - L.from) * rnd() ** L.lean, n = L.group[0] + Math.floor(rnd() * (L.group[1] - L.group[0] + 1));
      // Fewer over the first stretch, so the scatter has no edge of its own.
      if (rnd() > 0.15 + 0.85 * smooth(L.from, L.from * 1.6, d)) continue;
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, grove = L.size[0] + (L.size[1] - L.size[0]) * rnd();
      for (let m = 0; m < n; m++) {
        let pick = rnd() * total, pi = 0;
        while (pi < L.pics.length - 1 && (pick -= L.pics[pi][1]) > 0) pi++;
        const pic = at.get(L.pics[pi][0])!, P = spec.pictures[pic], ga = rnd() * Math.PI * 2, gd = m === 0 ? 0 : L.spread * Math.sqrt(rnd());
        const x = cx + Math.cos(ga) * gd, z = cz + Math.sin(ga) * gd, size = grove * (0.85 + 0.3 * rnd()), flip = rnd() < 0.5, own = rnd(), dist = Math.hypot(x, z), r = P.r * size;
        if (dist < L.from - 4 || dist > L.to + 20) continue;
        // The ground under it: its middle and eight points round its foot.
        let lo = ground(x, z), hi = lo;
        for (let k = 0; k < 8; k++) { const h = ground(x + Math.cos(k * Math.PI / 4) * r * 0.8, z + Math.sin(k * Math.PI / 4) * r * 0.8); lo = Math.min(lo, h); hi = Math.max(hi, h); }
        if (lo < terrain.water + 0.3 || hi - lo > 2 * r * FAR_SLOPE || (P.lie && hi - lo > 0.35 * r) || (P.noSnow && hi > snowAt)) continue;
        // Apart from its neighbors: pictures may overlap a little, as crowns do.
        const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
        let clear = true;
        for (let dj = -1; dj <= 1 && clear; dj++) for (let di = -1; di <= 1 && clear; di++) for (const q of cells.get((j + dj + 64) * 256 + i + di + 64) ?? []) {
          const room = (spec.pictures[q.pic].r * q.size + r) * 0.7;
          if ((q.x - x) ** 2 + (q.z - z) ** 2 < room * room) { clear = false; break; }
        }
        if (!clear) continue;
        const p: FarProp = { pic, x, y: P.lie ? (lo + hi) / 2 : lo * 0.7 + ground(x, z) * 0.3, z, size, flip, haze: L.haze ?? 1, own };
        const c = key(x, z); if (!cells.has(c)) cells.set(c, []);
        cells.get(c)!.push(p); out.push(p);
      }
    }
  }
  return out.sort((a, b) => a.x * a.x + a.z * a.z - b.x * b.x - b.z * b.z);
}

/**
 * Which far props a run hides (1): the same rule as the real props' (scenery.ts `hiddenBy`): in the room round what is
 * built, or tall enough to stand between the usual camera and the run close by. Most runs are far from all of them.
 */
export function farHiddenBy(props: FarProp[], skinId: string, run: Built): Uint8Array {
  const out = new Uint8Array(props.length), pics = FAR[skinOf(skinId).id]?.pictures;
  if (!pics) return out;
  const pts = builtPoints(run);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r); z0 = Math.min(z0, p.z - p.r); z1 = Math.max(z1, p.z + p.r); }
  props.forEach((p, i) => {
    const P = pics[p.pic], r = P.r * p.size, reach = KEEP.sightReach + r;
    if (p.x < x0 - reach || p.x > x1 + reach || p.z < z0 - reach || p.z > z1 + reach) return;
    const top = p.y + P.h * p.size;
    for (const q of pts) {
      const d2 = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d2 > reach * reach) continue;
      const d = Math.max(0, Math.sqrt(d2) - r);
      if (d < q.r || (d < KEEP.sightReach && top > q.y + d * KEEP.sight)) { out[i] = 1; return; }
    }
  });
  return out;
}

/* ---------- The horizon ---------- */

const TAU = Math.PI * 2;
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One rise on the horizon: the direction it is in, how far out its middle is (0 to 1 across the ring), how wide (radians and across), how high, and which of the colors. */
interface Rise { a: number; t: number; wa: number; wt: number; h: number; c: number; own: number }

/**
 * The horizon's shape: heights (0 at the plain) and colors over a ring `segs` round and `rows` across, for src/far3d.ts
 * to draw. `raise` lifts everything standing (a start high over the plain, as on the Mountain, needs higher shapes to
 * see any of them over the haze). Colors are 0xRRGGBB.
 */
export function horizonRing(skinId: string, terrain: Terrain, segs = 240, rows = 9): { h: Float32Array; color: Uint32Array } | null {
  const H = FAR[skinOf(skinId).id]?.horizon;
  if (!H) return null;
  const rnd = farRandom(farHash(`horizon:${skinId}:${terrain.id}:${terrain.seed}`)), raise = Math.max(0, -terrain.outer) * 0.75, top = H.h + raise;
  const S = H.style, count = { hills: 46, mesas: 26, peaks: 40, rims: 22, candy: 64, clouds: 40 }[S];
  const rises: Rise[] = [];
  for (let k = 0; k < count; k++) {
    const big = rnd(), wide = { hills: 0.13, mesas: 0.075, peaks: 0.09, rims: 0.13, candy: 0.06, clouds: 0.12 }[S] * (0.6 + 0.9 * rnd());
    rises.push({ a: (k + rnd() * 0.9) / count * TAU, t: 0.3 + 0.45 * rnd(), wa: wide, wt: Math.min(0.42, wide * 510 / (RING.to - RING.from) * (S === 'mesas' ? 1.1 : 0.9)), h: top * (0.35 + 0.65 * big * big), c: Math.floor(rnd() * H.low.length), own: rnd() });
  }
  const bump = (() => {   // a little unevenness round the ring, whole waves so it closes
    const w = Array.from({ length: 7 }, (_, k) => ({ f: [5, 9, 14, 23, 37, 58, 83][k], p: rnd() * TAU, s: 1 / (1 + k * 0.7) }));
    return (a: number, t: number) => w.reduce((v, o) => v + o.s * Math.sin(o.f * a + o.p + t * 3 * (1 + o.f / 20)), 0) / 3.2;
  })();
  const h = new Float32Array((segs + 1) * rows), color = new Uint32Array((segs + 1) * rows);
  const mix = (a: number, b: number, k: number, lit: number) => {
    let out = 0;
    for (const sh of [16, 8, 0]) { const x = (a >> sh) & 255, y = (b >> sh) & 255; out |= Math.max(0, Math.min(255, Math.round((x + (y - x) * k) * lit))) << sh; }
    return out >>> 0;
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i <= segs; i++) {
    const a = (i % segs) / segs * TAU, t = j / (rows - 1), edge = smooth(0, 0.16, t) * (1 - smooth(0.86, 1, t)), n = bump(a, t);
    let y = 0, who: Rise = rises[0], best = -1, inside = 0;
    for (const R of rises) {
      let da = Math.abs(a - R.a); if (da > Math.PI) da = TAU - da;
      const d = Math.hypot(da / R.wa, (t - R.t) / R.wt);
      if (d > 1.6) continue;
      let v = 0;
      if (S === 'hills' || S === 'clouds') v = Math.exp(-2.2 * d * d);
      else if (S === 'peaks') v = Math.max(0, 1 - d) ** 1.15 * (1 + 0.16 * n);
      else if (S === 'mesas') v = R.own < 0.7 ? 0.78 * (1 - smooth(0.62, 0.86, d)) + 0.22 * (1 - smooth(0.5, 1.5, d)) : 0.3 * Math.exp(-2 * d * d);
      else if (S === 'rims') v = 0.9 * Math.exp(-((d - 0.75) ** 2) * 22) + 0.12 * (1 - smooth(0.7, 1.4, d));
      else v = d < 1 ? Math.sqrt(1 - d * d) ** 0.8 : 0;                                   // candy: round domes
      if (S === 'candy' || S === 'mesas' || S === 'rims' || S === 'peaks' ? v * R.h > y : true) { if (S === 'hills' || S === 'clouds') y += v * R.h * 0.8; else y = v * R.h; }
      if (v * R.h > best) { best = v * R.h; who = R; inside = v; }
    }
    if (S === 'hills') y = y * (1 + 0.1 * n) + top * 0.1 * Math.max(0, n + 0.4);
    else if (S === 'mesas') y += 0.05 * top * Math.max(0, n + 0.5);
    else if (S === 'peaks') y += 0.1 * top * Math.max(0, n + 0.6);
    else if (S === 'rims') y += 0.05 * top * Math.max(0, n + 0.5);
    else if (S === 'candy') y = Math.max(y, 0.14 * top * (1 + 0.5 * n));
    y *= edge;
    const k = j * (segs + 1) + i, up = y / top, L = H.low, U = H.high, pick = who.c % L.length, own = who.own;
    h[k] = y;
    const lit = 0.92 + 0.14 * n;
    if (S === 'hills') color[k] = mix(L[pick], U[pick % U.length], smooth(0.08, 0.5, up) * 0.8 + 0.2 * own, lit);
    else if (S === 'mesas') color[k] = mix(L[pick], U[pick % U.length], own < 0.7 ? smooth(0.06, 0.2, up) : 0.1, lit * (0.9 + 0.16 * (Math.floor(up * 9) % 2)));
    else if (S === 'peaks') color[k] = mix(L[pick], U[pick % U.length], smooth(0.22, 0.42, up + 0.08 * n), lit);
    else if (S === 'rims') color[k] = mix(L[pick], U[pick % U.length], smooth(0.1, 0.6, up), lit);
    else if (S === 'candy') color[k] = best > 0.14 * top ? mix(L[pick], U[pick % U.length], own < 0.55 ? smooth(0.72, 0.82, inside + 0.06 * n) * 0.92 : 0.12, 0.96 + 0.05 * n) : mix(L[pick], U[0], 0.45, 1);
    else color[k] = mix(L[pick], U[pick % U.length], smooth(0.1, 0.6, up), lit);
  }
  return { h, color };
}
