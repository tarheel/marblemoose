import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { SKINS, skinOf } from '../src/core/scenery';
import { makeTerrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import { REAL_SKINS, REAL_BUDGET, wantsReal, filesFor, ALL_PARTS, type RealSkin } from '../src/real/index';
import type { RealFiles, RealProp } from '../src/real/types';

/**
 * The per-skin seam for realistic looks (src/real/): the registry, the spec's contract as a skin writes it (a tiny fake
 * skin), and what the shared machinery does with each part of it, as far as Node can tell (no graphics chip here).
 */

const HILLS = makeTerrain('hills', 0);

/** A WebP's pixel size from its header. */
function webpSize(b: Uint8Array): [number, number] {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
  const u24 = (at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
  const kind = tag(12);
  if (kind === 'VP8 ') return [d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff];
  if (kind === 'VP8L') { const v = d.getUint32(21, true); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return [u24(24) + 1, u24(27) + 1];
}

/** A pretend Candy look using every hook: what a skin's own file would hold. */
const tex = (srgb = true) => { const t = new THREE.Texture(); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t; };
const FAKE: RealSkin = {
  dir: 'candy/',
  files: {
    icing: { file: 'candy/icing.webp', w: 512, h: 512, bytes: 1000, from: 'nice', kind: 'tile', anisotropy: 4 },
    // From another skin's folder: fetched once if both looks list it alike.
    rock: { file: 'meadow/rock.webp', w: 1024, h: 1024, bytes: 307950, from: 'nice', kind: 'tile', anisotropy: 2 },
    sweets: { file: 'candy/sweets.webp', w: 1024, h: 1024, bytes: 1000, from: 'nice', kind: 'atlas' },
    meshes: { file: 'candy/meshes.bin', bytes: 50_000, from: 'nice', kind: 'binary' },
    icingN: { file: 'candy/icing_n.webp', w: 512, h: 512, bytes: 1000, from: 'best', kind: 'tile', srgb: false },
  },
  ground: {
    grass: { file: 'icing', size: 6 },
    rock: { file: 'rock', size: 9, gain: [1.2, 1.1, 1.3] },
    sand: { file: 'icing', size: 3, gain: [1, 0.9, 0.95] },
    // The same file as the grass slot, brighter.
    snow: { file: 'icing', size: 7, gain: [1.4, 1.4, 1.4] },
    grassN: 'icingN',
    patch: [[0.95, 0.9, 1], [1.05, 1.02, 0.98]],
    roughness: 0.6,
    grid: 0.04,
  },
  // No sky photo: the light comes from the skin's own source.
  sky: null,
  light: { sun: 0xfff0f8, horizon: 0xffe0f0, envGain: 1, envGround: 0xffd0e8, source: () => new THREE.Scene() },
  fog: { near: 200, far: 900, color: 0xffe8f4 },
  water: { color: 0xff88aa, opacity: 0.9, roughness: 0.35 },
  props: (F: RealFiles) => {
    const out = new Map<string, RealProp>();
    // Solid, from the atlas, glossy, with a tint list (as today's TINTS).
    out.set('gumdrop', { geo: new THREE.BoxGeometry(1, 1, 1), mat: new THREE.MeshStandardMaterial({ map: F.tex('sweets'), roughness: 0.15 }), tint: [0xff0000, 0x00ff00, 0x0000ff] });
    // Cut out, with a shadow stand-in.
    out.set('cotton', { geo: new THREE.PlaneGeometry(1, 1), mat: new THREE.MeshStandardMaterial({ map: F.tex('sweets'), alphaTest: 0.5, side: THREE.DoubleSide }), standIn: new THREE.SphereGeometry(1, 6, 4) });
    // Cut out, no stand-in: casts itself.
    out.set('lollipop', { geo: new THREE.PlaneGeometry(1, 3), mat: new THREE.MeshStandardMaterial({ map: F.tex('sweets'), alphaTest: 0.5, side: THREE.DoubleSide }), tint: (x: number) => (x > 0 ? 0xffffff : 0xeeeeee) });
    // Blending into the ground (a crater on the Moon would).
    out.set('sweets', { geo: new THREE.CircleGeometry(1, 8), mat: F.groundMaterial() });
    expect(F.bin('meshes')?.byteLength).toBe(8);
    return out;
  },
  rigs: () => ({
    gummysnake: [
      { geo: new THREE.SphereGeometry(0.2, 6, 4), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 }) },
      { geo: new THREE.SphereGeometry(0.05, 6, 4), mat: new THREE.MeshStandardMaterial({ color: 0x000000 }) },
    ],
    // One part too many: ignored, today's rig stays.
    gingerbread: [1, 2, 3, 4].map(() => ({ geo: new THREE.BoxGeometry(), mat: new THREE.MeshStandardMaterial() })),
  }),
  tints: { shark: 0x123456, fish: 0x654321 },
  extras: {
    keep: { clouds: false, rainbow: true },
    add: () => [new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ fog: false }))],
    bird: () => ({ geo: new THREE.PlaneGeometry(1, 1), mat: new THREE.MeshBasicMaterial() }),
    hideStars: true,
  },
  parts: [{ name: 'All on', parts: {} }, { name: 'Old ground', parts: { ground: false } }, { name: 'Everything old', parts: { real: false } }],
};
/** The fake skin's files as the machinery hands them to the builders. */
const FILES: RealFiles = {
  tex: k => (k in FAKE.files && FAKE.files[k].kind !== 'binary' ? tex(FAKE.files[k].srgb !== false) : null),
  bin: k => (k === 'meshes' ? new ArrayBuffer(8) : null),
  groundMaterial: () => new THREE.MeshStandardMaterial(),
};

describe('the realistic looks, by skin (2026-12-18)', () => {
  test('the registry: a look for each listed skin, at Nice and Best only; each spec loads', async () => {
    for (const s of SKINS) for (const q of ['simple', 'nice', 'best'] as const) expect(wantsReal(s.id, q), `${s.id} ${q}`).toBe(!!REAL_SKINS[s.id] && q !== 'simple');
    expect(Object.keys(REAL_SKINS)).toContain('meadow');
    for (const [id, load] of Object.entries(REAL_SKINS)) {
      const spec = await load!();
      expect(spec.dir, id).toBe(`${id}/`);
    }
  });

  test('every registered look: its files are there as listed, its own folder holds nothing unlisted, under the budget; its keys all known', async () => {
    const fs = await import('node:fs');
    for (const [id, load] of Object.entries(REAL_SKINS)) {
      const spec = await load!(), files = spec.files;
      let total = 0;
      for (const [k, f] of Object.entries(files)) {
        const b = fs.readFileSync('public/' + f.file);
        expect(b.length, `${id} ${k}`).toBe(f.bytes);
        if (f.kind !== 'binary' && f.file.endsWith('.webp')) expect(webpSize(b), `${id} ${k}`).toEqual([f.w, f.h]);
        total += b.length;
      }
      expect(total, id).toBeLessThanOrEqual(REAL_BUDGET);
      const own = Object.values(files).filter(f => f.file.startsWith(spec.dir)).map(f => f.file.slice(spec.dir.length));
      expect(fs.readdirSync('public/' + spec.dir).sort(), id).toEqual([...new Set(own)].sort());
      // The ground's slots and the sky name pictures of the right kind.
      const G = spec.ground;
      for (const slot of [G.grass, G.rock, G.sand, G.snow]) expect(files[slot.file]?.kind, `${id} ${slot.file}`).toBe('tile');
      for (const n of [G.grassN, G.rockN]) if (n) { expect(files[n]?.kind).toBe('tile'); expect(files[n].srgb).toBe(false); }
      if (spec.sky) expect(files[spec.sky.file]?.kind).toBe('sky');
      // The parts measurement: All on first, one name each, only known parts.
      expect(spec.parts[0]).toEqual({ name: 'All on', parts: {} });
      expect(new Set(spec.parts.map(p => p.name)).size).toBe(spec.parts.length);
      for (const p of spec.parts) { expect(p.name.length).toBeLessThanOrEqual(24); for (const k of Object.keys(p.parts)) expect(Object.keys(ALL_PARTS)).toContain(k); }
    }
  });

  test('a fake skin: files by level in its own order, a binary file, another skin\'s file', () => {
    expect(filesFor(FAKE, 'simple')).toEqual([]);
    expect(filesFor(FAKE, 'nice')).toEqual(['icing', 'rock', 'sweets', 'meshes']);
    expect(filesFor(FAKE, 'best')).toEqual(['icing', 'rock', 'sweets', 'meshes', 'icingN']);
  });

  test('a fake skin: its ground shader takes its sizes, gains (a reused file brighter), patchiness and roughness; Meadow\'s has no gains but the grass\'s', async () => {
    const { realGround } = await import('../src/terrain3d');
    const { MEADOW } = await import('../src/real/meadow');
    const maps = { grass: { value: null }, rock: { value: null }, sand: { value: null }, snow: { value: null }, grassN: { value: null }, rockN: { value: null } };
    const shaderOf = (m: THREE.MeshStandardMaterial) => {
      const sh = { uniforms: {}, vertexShader: '#include <fog_vertex>', fragmentShader: '#include <map_fragment>\n#include <normal_fragment_maps>' };
      m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return sh.fragmentShader;
    };
    const m = realGround(maps, false, false, FAKE.ground, 'candy'), f = shaderOf(m);
    expect(m.roughness).toBe(0.6);
    expect(f).toContain('#define RG_GRASS 0.16667'); expect(f).toContain('#define RG_SAND 0.33333');
    expect(f).toContain('#define RG_SNOW_GAIN vec3(1.400, 1.400, 1.400)'); expect(f).toContain('#define RG_ROCK_GAIN vec3(1.200, 1.100, 1.300)');
    expect(f).not.toContain('#define RG_GRASS_GAIN');
    expect(f).toContain('#define RG_PATCH_LO vec3(0.950, 0.900, 1.000)');
    expect(f).toContain('#define RG_GRID 0.040');
    // Each look's ground is its own shader.
    expect(m.customProgramCacheKey()).not.toBe(realGround(maps, false, false, MEADOW.ground, 'meadow').customProgramCacheKey());
    const mf = shaderOf(realGround(maps, false, false, MEADOW.ground, 'meadow'));
    expect(mf).toContain('#define RG_GRASS_GAIN vec3(2.050, 2.250, 2.500)');
    for (const s of ['ROCK', 'SAND', 'SNOW']) expect(mf).not.toContain(`RG_${s}_GAIN vec3`);
    expect(mf).toContain('#define RG_PATCH_LO vec3(0.860, 0.930, 0.840)'); expect(mf).toContain('#define RG_PATCH_HI vec3(1.120, 1.080, 0.900)');
    // Meadow reads its patchiness from the small baked picture; a look that does not ask keeps the shader's own noise.
    expect(mf).toContain('#define RG_PATCH_MAP 0.00250'); expect(mf).toContain('#define RG_GRID_ON');
    expect(f).not.toContain('#define RG_PATCH_MAP');
    // The ground for a prop: grass only, no grid, placed per instance.
    const bare = shaderOf(realGround(maps, true, false, FAKE.ground, 'candy', true));
    expect(bare).toContain('#define RG_BARE'); expect(bare).toContain('#define RG_FLAT'); expect(bare).toContain('#define RG_GRID 0.000');
  });

  test('the baked patchiness: repeats with no seam, spread like the noise it stands for, and the picture is true to it', async () => {
    const { patchAt, patchTexture, PATCH_TILE } = await import('../src/terrain3d');
    const n = PATCH_TILE.px, k = PATCH_TILE.units / n, d = patchTexture().image.data as Uint8Array;
    expect(patchTexture()).toBe(patchTexture());
    let worst = 0, sum = 0, sq = 0, lo = 1, hi = 0, N = 0;
    for (let q = 0; q < 20000; q++) {
      const x = ((q * 0.754877) % 1) * 800 - 400, z = ((q * 0.569840) % 1) * 800 - 400, v = patchAt(x, z);
      expect(Math.abs(v - patchAt(x + PATCH_TILE.units, z - PATCH_TILE.units))).toBeLessThan(1e-9);
      // As the chip samples it: between the four nearest pixels, wrapping.
      const u = x / k - 0.5, w = z / k - 0.5, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j;
      const px = (p: number, r: number) => d[(((r % n) + n) % n) * n + ((p % n) + n) % n] / 255;
      worst = Math.max(worst, Math.abs(v - ((px(i, j) * (1 - a) + px(i + 1, j) * a) * (1 - b) + (px(i, j + 1) * (1 - a) + px(i + 1, j + 1) * a) * b)));
      sum += v; sq += v * v; lo = Math.min(lo, v); hi = Math.max(hi, v); N++;
    }
    const mean = sum / N;
    expect(worst).toBeLessThan(0.02);
    expect(Math.abs(mean - 0.5)).toBeLessThan(0.05);
    expect(Math.sqrt(sq / N - mean * mean)).toBeGreaterThan(0.1);
    expect(lo).toBeLessThan(0.15); expect(hi).toBeGreaterThan(0.85);
  });
  test('a fake skin: its water settings; a look with none keeps today\'s', async () => {
    const { buildWater } = await import('../src/terrain3d');
    const pal = skinOf('candy').palette;
    const w = buildWater(0, pal, FAKE.water!).material as THREE.MeshStandardMaterial;
    expect([w.color.getHex(), w.opacity, w.roughness]).toEqual([0xff88aa, 0.9, 0.35]);
    const plain = buildWater(0, pal, null).material as THREE.MeshStandardMaterial, none = buildWater(0, pal, {}).material as THREE.MeshStandardMaterial;
    expect([none.color.getHex(), none.opacity, none.roughness]).toEqual([plain.color.getHex(), plain.opacity, plain.roughness]);
    expect(plain.roughness).toBe(0.2);
  });

  test('a fake skin: its props (solid with a tint list, cut-out with and without a stand-in, one on the ground\'s material) swap in on its skin only', async () => {
    const { buildLook, RealLook } = await import('../src/real3d');
    const { SceneryView, SHADOW_ONLY } = await import('../src/scenery3d');
    const built = buildLook(FAKE, FILES, 'candy');
    expect([...built.plants.keys()].sort()).toEqual(['cotton', 'gumdrop', 'lollipop', 'sweets']);
    for (const p of built.plants.values()) { expect(p.geo.userData.keep).toBe(true); expect(p.mat.userData.keep).toBe(true); }
    // A tint list is picked by place, as today's TINTS are.
    const gum = built.plants.get('gumdrop')!;
    expect([0xff0000, 0x00ff00, 0x0000ff]).toContain(gum.tint!(3, 4));
    expect(new Set([0, 1, 2, 3, 4, 5].map(x => gum.tint!(x, 0))).size).toBe(3);
    // Through the machinery's prop(): only on its own skin, with stand-ins at Nice.
    const look = new RealLook({} as THREE.WebGLRenderer, new THREE.Camera(), new THREE.Scene(), () => {});
    const inner = look as unknown as { wanted: string; skin: string; looks: Map<string, unknown> };
    inner.looks.set('candy', { spec: FAKE, ready: 'nice', ...built });
    inner.wanted = 'nice'; inner.skin = 'candy';
    expect(look.on).toBe(true);
    expect(look.prop('gumdrop', 'meadow')).toBeNull();
    expect(look.prop('cotton', 'candy')!.cast).toBe(built.plants.get('cotton')!.standIn);
    expect(look.prop('lollipop', 'candy')!.cast).toBe('self');
    expect(look.prop('cane', 'candy')).toBeNull();
    expect(look.water()).toEqual(FAKE.water); expect(look.fog()).toEqual(FAKE.fog); expect(look.hidesStars()).toBe(true);
    expect(look.partsRun()).toBe(FAKE.parts);
    const run = new Run(DEMO_RUN, undefined, [], HILLS), v = new SceneryView();
    v.update('candy', run);
    const before = v.props();
    v.setReal(look);
    expect(v.props()).toEqual(before);
    const meshes = v.group.children as THREE.InstancedMesh[], shown = meshes.filter(m => m.layers.mask === 1);
    const of = (k: string) => shown.find(m => m.geometry === built.plants.get(k)!.geo);
    if (of('cotton')) { expect(of('cotton')!.renderOrder).toBe(1); expect(meshes.some(m => m.layers.mask === 1 << SHADOW_ONLY && m.geometry === built.plants.get('cotton')!.standIn)).toBe(true); }
    if (of('gumdrop')) { expect(of('gumdrop')!.renderOrder).toBe(0); expect(of('gumdrop')!.instanceColor).toBeTruthy(); }
    expect(shown.some(m => m.geometry === built.plants.get('gumdrop')!.geo || m.geometry === built.plants.get('cotton')!.geo)).toBe(true);
    // Another skin's props never take this look's models.
    v.update('meadow', run);
    for (const m of v.group.children as THREE.InstancedMesh[]) expect([...built.plants.values()].some(p => p.geo === m.geometry)).toBe(false);
  });

  test('a fake skin: a replacement rig swaps in on the same meshes and out again; a wrong part count is ignored', async () => {
    const { buildLook } = await import('../src/real3d');
    const { LifeView } = await import('../src/life3d');
    const built = buildLook(FAKE, FILES, 'candy');
    expect(built.life!.tints).toEqual({ shark: 0x123456, fish: 0x654321 });
    const life = new LifeView(), run = new Run(DEMO_RUN, undefined, [], HILLS);
    life.update('candy', run);
    const meshes = () => life.group.children as THREE.InstancedMesh[];
    const own = meshes().map(m => [m.geometry, m.material]);
    life.setReal(built.life);
    const snake = built.life!.rigs.gummysnake, swapped = meshes().filter(m => snake.some(p => p.geo === m.geometry));
    expect(swapped.length).toBe(2);
    for (const m of swapped) expect(snake.find(p => p.geo === m.geometry)!.mat).toBe(m.material);
    expect(meshes().some(m => built.life!.rigs.gingerbread.some(p => p.geo === m.geometry))).toBe(false);
    life.tick(0.1);
    life.setReal(null);
    expect(meshes().map(m => [m.geometry, m.material])).toEqual(own);
    // Not for this skin: today's rigs, and a change of skin disposes only its own parts.
    life.setReal(built.life);
    life.update('meadow', run);
    for (const m of meshes()) expect(snake.some(p => p.geo === m.geometry)).toBe(false);
    let disposed = 0;
    for (const p of snake) p.geo.addEventListener('dispose', () => disposed++);
    life.update('candy', run); life.update('desert', run);
    expect(disposed).toBe(0);
  });

  test('a fake skin: sky extras (kept, hidden, added), a replacement bird, and a light with no photo', async () => {
    // The sky paints its planet on a canvas: a do-nothing one is enough here.
    const g = globalThis as unknown as { document?: unknown };
    const had = g.document;
    g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
    try {
      const { SkyView } = await import('../src/sky3d');
      const { buildLook } = await import('../src/real3d');
      const built = buildLook(FAKE, FILES, 'candy'), sky = new SkyView(), env = new THREE.Texture();
      sky.setSkin('candy', 0xffffff);
      const birds = (sky.world.children as THREE.Mesh[]).find(m => (m as THREE.InstancedMesh).isInstancedMesh)!, birdGeo = birds.geometry;
      const children = sky.group.children.length;
      sky.setPhoto({ skin: 'candy', map: null, mat: null, photo: null, env, sun: FAKE.light.sun, horizon: FAKE.light.horizon, keep: FAKE.extras!.keep!, extras: built.sky!.extras, bird: built.sky!.bird });
      expect(sky.group.children.length).toBe(children + 1);
      expect(birds.geometry).toBe(built.sky!.bird!.geo);
      const e = sky.env()!;
      expect(e.texture).toBe(env); expect(e.horizon.getHex()).toBe(FAKE.light.horizon); expect(e.sunColor.getHex()).toBe(FAKE.light.sun);
      const clouds = sky.group.children.find(o => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).count > 50)!;
      expect(clouds.visible).toBe(false);
      const rainbow = sky.group.children.find(o => (o as THREE.Mesh).geometry?.type === 'RingGeometry')!;
      expect(rainbow.visible).toBe(true);
      // A change of skin drops it, and today's bird comes back.
      sky.setSkin('desert', 0xffffff);
      expect(sky.env()).toBeNull();
      expect(sky.group.children.length).toBe(children);
      expect(birds.geometry).toBe(birdGeo);
      // A look for another skin is refused.
      sky.setPhoto({ skin: 'candy', map: null, mat: null, photo: null, env, sun: 0, horizon: 0, keep: {}, extras: [], bird: null });
      expect(sky.env()).toBeNull();
    } finally { g.document = had; }
  });
});

describe('the realistic Meadow\'s passers-by (2026-12-18)', () => {
  const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

  test('a rig for every Meadow species and swimmer, part for part as today\'s; smooth, opaque, modest in triangles', async () => {
    const { MEADOW } = await import('../src/real/meadow');
    const { rigOf } = await import('../src/life3d');
    const { passersOf } = await import('../src/core/wander');
    const rigs = MEADOW.rigs!({ tex: () => null, bin: () => null, groundMaterial: () => new THREE.MeshStandardMaterial() });
    const ids = passersOf('meadow').map(s => s.id);
    expect(Object.keys(rigs).sort()).toEqual([...ids].sort());
    // Most triangles one figure may have (all its parts and copies); today's: deer 686, rabbit 410, butterfly 66, shark 112, fish 168.
    const most: Record<string, number> = { deer: 2000, rabbit: 1000, butterfly: 400, shark: 900, fish: 400 };
    for (const id of ids) {
      const parts = rigs[id], rig = rigOf(id)!;
      expect(parts.length, id).toBe(rig.parts.length);
      let n = 0;
      parts.forEach((p, i) => {
        n += tris(p.geo) * rig.parts[i].n;
        const m = p.mat as THREE.MeshStandardMaterial;
        expect(m.isMeshStandardMaterial, id).toBe(true);
        expect(m.transparent || m.alphaTest > 0, id).toBe(false);
        expect(m.flatShading, id).toBe(false);
        expect(p.geo.getAttribute('normal'), id).toBeTruthy();
        // Mirrored copies (the butterfly's second wing is scaled by -1) need both faces.
        if (id === 'butterfly' && i === 1) expect(m.side).toBe(THREE.DoubleSide);
        // A tint of its own only where today's part has colors per copy.
        if (p.tint) expect(rig.parts[i].tint, id).toBeTruthy();
      });
      expect(n, id).toBeLessThanOrEqual(most[id]);
    }
    // Sharks and fish carry their own colors.
    expect(MEADOW.tints).toEqual({ shark: 0xffffff, fish: 0xffffff });
    // Each butterfly's color comes from the wing's tint, in a few natural colors.
    const wing = rigs.butterfly[1].tint!, pose = { seed: 0 } as Parameters<typeof wing>[1];
    expect(new Set([0, 0.15, 0.3, 0.45, 0.6, 0.75].map(seed => wing(0, { ...pose, seed }))).size).toBeGreaterThan(2);
  });

  test('the look\'s wing color replaces today\'s on the same meshes, and today\'s comes back', async () => {
    const { buildLook } = await import('../src/real3d');
    const { LifeView } = await import('../src/life3d');
    const { MEADOW } = await import('../src/real/meadow');
    const F: RealFiles = { tex: () => null, bin: () => null, groundMaterial: () => new THREE.MeshStandardMaterial() };
    const built = buildLook(MEADOW, F, 'meadow'), life = new LifeView(), run = new Run(DEMO_RUN, undefined, [], HILLS);
    life.update('meadow', run);
    const inner = life as unknown as { kinds: { id: string; tints: unknown[]; meshes: THREE.InstancedMesh[] }[] };
    const fly = inner.kinds.find(k => k.id === 'butterfly')!, own = fly.tints[1];
    life.setReal(built.life);
    expect(fly.tints[1]).toBe(built.life!.rigs.butterfly[1].tint);
    expect(fly.meshes[0].geometry).toBe(built.life!.rigs.butterfly[0].geo);
    // The deer's parts have no colors per copy: none is made up.
    expect(inner.kinds.find(k => k.id === 'deer')!.tints.every(t => t === undefined)).toBe(true);
    life.setReal(null);
    expect(fly.tints[1]).toBe(own);
  });

  test('the flock\'s bird: a flat V with a body and tail, both faces drawn (its flap scales its height through zero)', async () => {
    const { MEADOW } = await import('../src/real/meadow');
    const bird = MEADOW.extras!.bird!({ tex: () => null, bin: () => null, groundMaterial: () => new THREE.MeshStandardMaterial() });
    expect(bird.mat.side).toBe(THREE.DoubleSide);
    expect(tris(bird.geo)).toBeLessThanOrEqual(32);
  });
});
