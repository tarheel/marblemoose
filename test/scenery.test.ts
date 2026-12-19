import { describe, expect, test } from 'vitest';
import type * as THREE_T from 'three';
import { SKINS, SCATTER, KEEP, placeProps, hiddenBy, skinOf, isSkinId, type Prop, type Skin } from '../src/core/scenery';
import { FLAT, REACH, CELL, makeTerrain, gridTerrain, defaultSeed, snowLine, type Terrain } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import { R, WALL } from '../src/core/constants';
import { loadSettings, SETTINGS_KEY } from '../src/settings';

const HILLS = makeTerrain('hills', 0);
const LANDS: [string, Terrain][] = [['Flat', FLAT], ['Rolling hills', HILLS]];
const RUNS: Record<string, string[]> = {
  demo: DEMO_RUN,
  railway: ['start', 'straight', 'station', 'rail', 'rail-l', 'rail', 'station-end', 'straight', 'finish'],
  coaster: ['start', 'coaster', 'cst-lift', 'cst-drop', 'cst-hill', 'cst-l', 'cst-track', 'cst-r', 'cst-end', 'lift', 'finish'],
};
/** No skin may draw more than this many draw calls' worth of kinds. */
const MAX_KINDS = 8;

const sizeOf = (skin: Skin, p: Prop) => ({ r: skin.kinds[p.kind].r * p.size, h: skin.kinds[p.kind].h * p.size });

describe('placing props', () => {
  test('the same skin and land always give the same props; another skin or seed gives others', () => {
    for (const s of SKINS) for (const [, t] of LANDS) expect(placeProps(s.id, t)).toEqual(placeProps(s.id, t));
    expect(placeProps('meadow', HILLS)).not.toEqual(placeProps('desert', HILLS));
    expect(placeProps('meadow', HILLS)).not.toEqual(placeProps('meadow', makeTerrain('hills', 1)));
    expect(placeProps('nonsense', HILLS)).toEqual(placeProps('meadow', HILLS));
  });

  test(`at most ${SCATTER.cap} props and ${MAX_KINDS} kinds a skin, every kind used, rich near the start and sparse far out`, () => {
    for (const s of SKINS) {
      expect(s.kinds.length).toBeLessThanOrEqual(MAX_KINDS);
      for (const [name, t] of LANDS) {
        const props = placeProps(s.id, t);
        expect(props.length, `${s.id} on ${name}`).toBeLessThanOrEqual(SCATTER.cap);
        expect(props.length, `${s.id} on ${name}`).toBeGreaterThan(SCATTER.cap / 2);
        s.kinds.forEach((k, i) => {
          const n = props.filter(p => p.kind === i).length;
          expect(n, `${k.id} in ${s.id} on ${name}`).toBeGreaterThan(0);
          if (k.max !== undefined) expect(n).toBeLessThanOrEqual(k.max);
        });
        // Props per unit of area: near the start against far out.
        const dense = (a: number, b: number) => props.filter(p => { const d = Math.hypot(p.x, p.z); return d >= a && d < b; }).length / (Math.PI * (b * b - a * a));
        expect(dense(SCATTER.clear, 40)).toBeGreaterThan(4 * dense(90, SCATTER.reach));
        for (const p of props) expect(Math.hypot(p.x, p.z)).toBeGreaterThan(SCATTER.clear);
      }
    }
  });

  test('every prop stands on the ground: none floats, none is sunk, none overlaps another', () => {
    const bad: string[] = [];
    for (const s of SKINS) for (const [name, t] of LANDS) {
      const props = placeProps(s.id, t);
      props.forEach((p, i) => {
        const k = s.kinds[p.kind], { r } = sizeOf(s, p), what = `${k.id} in ${s.id} on ${name} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
        for (let a = 0; a < 32; a++) {
          const dx = Math.cos(a * Math.PI / 16) * r, dz = Math.sin(a * Math.PI / 16) * r;
          // Its base (level, or along the ground for a kind that lies) is nowhere above the ground under its footprint.
          if (p.y + p.gx * dx + p.gz * dz > t.height(p.x + dx, p.z + dz) + 0.01) bad.push(`${what} floats`);
        }
        // And not buried: within its kind's slope of the ground at its middle.
        if (t.height(p.x, p.z) - p.y > 2 * r * k.slope + 0.05) bad.push(`${what} is sunk`);
        if (!k.lie && (p.gx !== 0 || p.gz !== 0)) bad.push(`${what} leans`);
        for (let j = 0; j < i; j++) {
          const q = props[j];
          if (Math.hypot(p.x - q.x, p.z - q.z) < sizeOf(s, q).r + 0.85 * r - 1e-9) bad.push(`${what} overlaps another`);
        }
      });
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  test('no tree, bush, flower, cactus or hay on the snow of either Mountain (the ground shows snow from its snow line)', () => {
    const leafy = new Set(['tree', 'pine', 'bush', 'flowers', 'hay', 'saguaro', 'barrel', 'drybush', 'log']);
    for (const id of ['summit', 'mountain'] as const) for (const seed of [defaultSeed(id), 1, 7]) {
      const t = makeTerrain(id, seed), line = snowLine(t);
      for (const s of [skinOf('meadow'), skinOf('desert')]) {
        const props = placeProps(s.id, t);
        let above = 0;
        for (const p of props) {
          const k = s.kinds[p.kind], { r } = sizeOf(s, p);
          let hi = t.height(p.x, p.z);
          for (let a = 0; a < 16; a++) hi = Math.max(hi, t.height(p.x + Math.cos(a * Math.PI / 8) * r, p.z + Math.sin(a * Math.PI / 8) * r));
          if (hi > line) { above++; expect(leafy.has(k.id), `${k.id} in ${s.id} on ${id} ${seed} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false); }
        }
        // Rocks (and fences, rock stacks) still stand up there.
        if (id === 'summit') expect(above).toBeGreaterThan(0);
      }
    }
  });

  test('no prop in or at the edge of water', () => {
    // A land with a round lake ahead of the start: ground at -4 inside, water at -3.
    const n = 2 * REACH / CELL + 1, h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -REACH + i * CELL, z = -REACH + j * CELL, d = Math.hypot(x - 30, z);
      h[j * n + i] = d < 15 ? -4 : d < 20 ? -4 + (d - 15) * 0.8 : 0;
    }
    const lake = gridTerrain('hills', 12345, 0, -3, h);
    for (const s of SKINS) {
      const props = placeProps(s.id, lake);
      expect(props.length).toBeGreaterThan(SCATTER.cap / 2);
      for (const p of props) {
        const { r } = sizeOf(s, p);
        for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) expect(lake.height(p.x + dx, p.z + dz)).toBeGreaterThan(lake.water);
      }
    }
  });
});

describe('props make way for the run', () => {
  for (const [name, t] of LANDS) for (const [runName, ids] of Object.entries(RUNS)) {
    test(`${runName} run on ${name}: nothing shown near the track, mechanisms, lines or start, nor tall in the camera's way`, () => {
      const run = new Run(ids, undefined, [], t);
      expect(run.ids).toEqual(ids);
      const sw = run.swept, lines = run.lines;
      for (const s of SKINS) {
        const props = placeProps(s.id, t), hidden = hiddenBy(props, s.id, run);
        let shown = 0;
        const bad: string[] = [];
        props.forEach((p, i) => {
          if (hidden[i]) return;
          shown++;
          const { r, h } = sizeOf(s, p), top = p.y + h, what = `${s.id} ${s.kinds[p.kind].id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
          // The track and the supports under it: room for the trough and a margin, in plan.
          for (let k = 0; k < sw.n; k++) {
            const d = Math.hypot(p.x - sw.P[3 * k], p.z - sw.P[3 * k + 2]);
            if (d <= R + WALL + r + 0.9) bad.push(`${what} by the track`);
            if (d < KEEP.sightReach && top > sw.P[3 * k + 1] + Math.max(0, d - r) * KEEP.sight + 0.3) bad.push(`${what} in the camera's way`);
          }
          // Mechanisms, the finish tub and stations' room.
          for (const b of run.occluders) if (Math.hypot(p.x - b.x, p.z - b.z) <= b.r + r + 0.9) bad.push(`${what} by a mechanism`);
          // Railways and coasters: both tracks, ties, the lattice under them.
          for (const l of lines) for (let k = 0; k < l.piece.length; k++) if (Math.hypot(p.x - l.center[3 * k], p.z - l.center[3 * k + 2]) <= 2.5 + r) bad.push(`${what} by a line`);
        });
        expect(bad.slice(0, 5)).toEqual([]);
        expect(shown, s.id).toBeGreaterThan(props.length * 0.75);
      }
    });
  }

  test('a prop next to the track is hidden, and shows again when the piece is taken off', () => {
    const t = FLAT, props = placeProps('meadow', t), base = new Run(['start'], undefined, [], t), long = new Run(['start', 'long', 'long', 'long', 'long', 'long', 'long'], undefined, [], t);
    const a = hiddenBy(props, 'meadow', base), b = hiddenBy(props, 'meadow', long);
    let more = 0;
    for (let i = 0; i < props.length; i++) { if (a[i]) expect(b[i]).toBe(1); if (b[i] && !a[i]) more++; }
    expect(more).toBeGreaterThan(0);
    expect(hiddenBy(props, 'meadow', new Run(['start'], undefined, [], t))).toEqual(a);
  });
});

describe('skins', () => {
  test('every skin has a complete palette and a name, and Meadow keeps the colors the game had', () => {
    const keys = Object.keys(SKINS[0].palette).sort();
    expect(keys).toEqual(['bounce', 'flat', 'fog', 'grass', 'grassHigh', 'grassLow', 'hemi', 'rock', 'sand', 'sky', 'snow', 'stars', 'sun', 'water'].sort());
    for (const s of SKINS) {
      expect(s.name.length).toBeGreaterThan(2);
      expect(Object.keys(s.palette).sort(), s.id).toEqual(keys);
      for (const [k, v] of Object.entries(s.palette)) {
        if (k === 'stars') expect(typeof v).toBe('boolean');
        else expect(Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffff, `${s.id} ${k}`).toBe(true);
      }
      expect(new Set(s.kinds.map(k => k.id)).size).toBe(s.kinds.length);
    }
    expect(SKINS.map(s => s.id)).toEqual(['meadow', 'desert', 'snow', 'moon', 'jupiter', 'candy']);
    const m = skinOf('meadow').palette;
    // The Earth look in view.ts and the shaped ground's first colors in terrain3d.ts.
    expect([m.sky, m.fog, m.hemi, m.bounce, m.sun, m.flat]).toEqual([0x8fd0ff, 0x8fd0ff, 0xffffff, 0x9fd8ae, 0xffffff, 0x58b973]);
    expect([m.grass, m.grassLow, m.grassHigh, m.rock]).toEqual([0x5cbf70, 0x2e8f64, 0xb4dc66, 0xaaa59a]);
    expect(skinOf('moon').palette.stars).toBe(true);
  });

  test('the choice is a setting on the device: Meadow unless a known skin is stored', () => {
    const memory = (v: Record<string, string>) => ({ m: new Map(Object.entries(v)), getItem(k: string) { return this.m.get(k) ?? null; }, setItem(k: string, x: string) { this.m.set(k, x); } });
    expect(loadSettings(memory({})).skin).toBe('meadow');
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{"skin":"candy"}' })).skin).toBe('candy');
    expect(loadSettings(memory({ [SETTINGS_KEY]: '{"skin":"lava"}' })).skin).toBe('meadow');
    expect(isSkinId('moon') && !isSkinId('lava')).toBe(true);
  });
});

describe('hooks for disasters', () => {
  test('props() lists the shown props with stable ids; take, hide and restore keep the books, and a redraw of the run does not restore', async () => {
    const { SceneryView } = await import('../src/scenery3d');
    const { PROP_GROUP } = await import('../src/core/scenery');
    const run = new Run(DEMO_RUN, undefined, [], HILLS), v = new SceneryView();
    v.update('meadow', run);
    const all = v.props(), placed = placeProps('meadow', HILLS), hidden = hiddenBy(placed, 'meadow', run);
    expect(all.length).toBe(placed.length - hidden.reduce((a, b) => a + b, 0));
    expect(v.stats.shown).toBe(all.length);
    for (const p of all) {
      const q = placed[p.id], k = skinOf('meadow').kinds[q.kind];
      expect(hidden[p.id]).toBe(0);
      expect([p.kind, p.x, p.y, p.z]).toEqual([k.id, q.x, q.y, q.z]);
      expect(p.h).toBeCloseTo(k.h * q.size); expect(p.r).toBeCloseTo(k.r * q.size);
      expect(p.group).toBe(PROP_GROUP[k.id]);
    }
    // Every kind of every skin has a group.
    for (const s of SKINS) for (const k of s.kinds) expect(PROP_GROUP[k.id], k.id).toBeDefined();
    // Another view of the same skin and land gives the same ids.
    const w = new SceneryView(); w.update('meadow', run);
    expect(w.props()).toEqual(all);

    const tree = all.find(p => p.group === 'tree')!, flowers = all.find(p => p.kind === 'flowers')!, bush = all.find(p => p.kind === 'bush')!;
    const mesh = v.take(tree.id)!;
    expect(mesh).toBeTruthy();
    expect([mesh.position.x, mesh.position.y, mesh.position.z]).toEqual([tree.x, tree.y, tree.z]);
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(0);
    expect(v.take(tree.id)).toBeNull();                         // already taken
    expect(v.take(-1)).toBeNull(); expect(v.take(1e6)).toBeNull();
    expect(v.take(hidden.indexOf(1))).toBeNull();               // hidden by the run: not shown, so not taken
    expect(v.hide(bush.id)).toBe(true); expect(v.hide(bush.id)).toBe(false);
    // A prop that lies along the ground can be taken too (its shear: the next test).
    const lying = v.take(flowers.id)!;
    expect(lying).toBeTruthy();
    expect(v.props().length).toBe(all.length - 3);
    expect(v.stats.shown).toBe(all.length - 3);
    // An ordinary redraw of the run keeps them gone; a longer run only hides more.
    v.update('meadow', run);
    expect(v.props().map(p => p.id)).not.toContain(tree.id);
    expect(v.props().length).toBe(all.length - 3);
    v.restore();
    expect(v.props()).toEqual(all);
    // A change of skin (or land) also restores.
    v.hide(bush.id); v.update('desert', run); v.update('meadow', run);
    expect(v.props()).toEqual(all);
    mesh.geometry.dispose(); lying.geometry.dispose();
  });

  test('a taken prop that lies on a slope keeps its shear: its mesh puts every vertex where the instanced prop had it', async () => {
    const { SceneryView } = await import('../src/scenery3d');
    const THREE = await import('three');
    const run = new Run(['start'], undefined, [], HILLS), v = new SceneryView(), w = new SceneryView();
    v.update('meadow', run); w.update('meadow', run);
    const placed = placeProps('meadow', HILLS), p = v.props().find(q => Math.hypot(placed[q.id].gx, placed[q.id].gz) > 0.05)!;
    expect(p).toBeTruthy();
    const q = placed[p.id], mesh = v.take(p.id)!;
    mesh.updateMatrixWorld();
    // The instanced prop's matrix, as SceneryView draws it, and its kind's model from the other view.
    const rs = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.turn), new THREE.Vector3().setScalar(q.size));
    const inst = new THREE.Matrix4().set(1, 0, 0, q.x, q.gx, 1, q.gz, q.y, 0, 0, 1, q.z, 0, 0, 0, 1).multiply(rs);
    const model = (w as unknown as { meshes: { mesh: THREE_T.InstancedMesh; list: number[] }[] }).meshes.find(e => e.list.includes(p.id))!.mesh.geometry.getAttribute('position');
    const got = mesh.geometry.getAttribute('position');
    expect(got.count).toBe(model.count);
    for (let i = 0; i < model.count; i += 7) {
      const a = new THREE.Vector3(model.getX(i), model.getY(i), model.getZ(i)).applyMatrix4(inst);
      const b = new THREE.Vector3(got.getX(i), got.getY(i), got.getZ(i)).applyMatrix4(mesh.matrixWorld);
      expect(a.distanceTo(b)).toBeLessThan(1e-4);
    }
    mesh.geometry.dispose();
  });
});

describe('props off screen are not drawn (2026-12-18)', () => {
  test('cull keeps every prop the camera or its shadow can reach, drops far ones, and the hooks still work', async () => {
    const THREE = await import('three');
    const { SceneryView } = await import('../src/scenery3d');
    const run = new Run(DEMO_RUN, undefined, [], HILLS), v = new SceneryView();
    v.update('meadow', run);
    const all = v.props().length, cam = new THREE.PerspectiveCamera(45, 1.5, 0.1, 2000);
    cam.position.set(0, 12, 30); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const sun = new THREE.Vector3(0.4, 0.8, 0.45).normalize();   // (toward the sun)
    // Every instance drawn matches a prop shown (same place); every prop the camera can see is among them.
    const drawn = () => {
      const out: [number, number][] = [], m = new THREE.Matrix4(), q = new THREE.Vector3();
      for (const mesh of v.group.children as THREE_T.InstancedMesh[]) {
        if (mesh.layers.mask !== 1 || !mesh.visible) continue;
        for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); q.setFromMatrixPosition(m); out.push([q.x, q.z]); }
      }
      return out;
    };
    const F = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const check = () => {
      v.cull(cam, sun);
      const d = drawn(), key = (x: number, z: number) => `${x.toFixed(3)},${z.toFixed(3)}`, set = new Set(d.map(([x, z]) => key(x, z)));
      expect(d.length).toBe(v.stats.shown);
      for (const p of v.props()) if (F.containsPoint(new THREE.Vector3(p.x, p.y + p.h / 2, p.z))) expect(set.has(key(p.x, p.z)), `prop ${p.id}`).toBe(true);
      return d.length;
    };
    const n = check();
    expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(all);
    // Off: everything shown is drawn, as before.
    v.culling = false; v.cull(cam, sun); expect(v.stats.shown).toBe(all); v.culling = true;
    // The same camera again changes nothing; hide, take and restore still keep the books with culling on.
    expect(check()).toBe(n);
    const seen = v.props().find(p => F.containsPoint(new THREE.Vector3(p.x, p.y + p.h / 2, p.z)))!;
    expect(v.hide(seen.id)).toBe(true); expect(check()).toBe(n - 1);
    v.restore(); expect(check()).toBe(n);
    const far = v.props().reduce((a, b) => (Math.hypot(b.x, b.z - 30) > Math.hypot(a.x, a.z - 30) ? b : a));
    const mesh = v.take(far.id)!; expect(mesh).not.toBeNull(); mesh.geometry.dispose();
    expect(v.props().length).toBe(all - 1);
    // Looking straight down from high up sees everything.
    cam.position.set(0, 900, 0.01); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    v.restore(); v.cull(cam, sun); expect(v.stats.shown).toBe(all);
  });
});

describe('skies', () => {
  test('every skin has a sky; the sun is drawn where the light comes from; Meadow keeps its light', async () => {
    const { SKY_LOOKS } = await import('../src/sky3d');
    for (const s of SKINS) {
      const L = SKY_LOOKS[s.id];
      expect(L, s.id).toBeDefined();
      // The light comes from above, and the sun is drawn low enough for the orbit camera to see (it never sees above about 17 degrees).
      expect(L.sunAt[1]).toBeGreaterThan(20);
      expect(L.sunUp).toBeGreaterThan(0.05); expect(L.sunUp).toBeLessThan(0.3);
      expect(L.clouds).toBeLessThanOrEqual(26);
      expect(L.cloudColors.length > 0 || L.clouds === 0).toBe(true);
    }
    expect(SKY_LOOKS.meadow.sunAt).toEqual([22, 60, 26]);
    expect(SKY_LOOKS.moon.planet && SKY_LOOKS.moon.meteors && SKY_LOOKS.moon.ufo).toBe(true);
    expect(SKY_LOOKS.snow.snow && SKY_LOOKS.candy.rainbow).toBe(true);
  });
});

describe('the realistic Meadow', () => {
  /** A WebP file's size in pixels, from its header (lossy VP8, lossless VP8L or extended VP8X). */
  const webpSize = (b: Uint8Array): [number, number] => {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (at: number) => String.fromCharCode(...b.subarray(at, at + 4));
    const u24 = (at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
    expect(tag(0)).toBe('RIFF'); expect(tag(8)).toBe('WEBP');
    const kind = tag(12);
    if (kind === 'VP8 ') return [d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff];
    if (kind === 'VP8L') { const v = d.getUint32(21, true); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
    expect(kind).toBe('VP8X');
    return [u24(24) + 1, u24(27) + 1];
  };

  test('its files are all there, as listed, and within the budget: sky at most 1k, ground photos 512 to 1k', async () => {
    const fs = await import('node:fs');
    const { MEADOW } = await import('../src/real/meadow');
    const { REAL_BUDGET } = await import('../src/real/index');
    const MEADOW_FILES = MEADOW.files, dir = 'public/' + MEADOW.dir;
    let total = 0;
    for (const [name, f] of Object.entries(MEADOW_FILES)) {
      expect(f.file.startsWith(MEADOW.dir), name).toBe(true);
      const b = fs.readFileSync('public/' + f.file);
      expect(b.length, name).toBe(f.bytes);
      expect(webpSize(b), name).toEqual([f.w, f.h]);
      total += b.length;
      if (name === 'sky') expect(Math.max(f.w!, f.h!)).toBeLessThanOrEqual(1024);
      else if (name !== 'props') { expect(f.w!, name).toBeGreaterThanOrEqual(512); expect(f.w!, name).toBeLessThanOrEqual(1024); expect(f.h).toBe(f.w); }
    }
    expect(total).toBeLessThanOrEqual(REAL_BUDGET);
    // Nothing in the folder that the game does not list (and so never fetches).
    expect(fs.readdirSync(dir).sort()).toEqual(Object.values(MEADOW_FILES).map(f => f.file.slice(MEADOW.dir.length)).sort());
  });

  test('only skins with a realistic look, at Nice and Best, want it; Simple fetches nothing; Best adds only its normal maps', async () => {
    const { wantsReal, filesFor, REAL_SKINS } = await import('../src/real/index');
    const { MEADOW } = await import('../src/real/meadow');
    for (const s of SKINS) for (const q of ['simple', 'nice', 'best'] as const) expect(wantsReal(s.id, q), `${s.id} ${q}`).toBe(!!REAL_SKINS[s.id] && q !== 'simple');
    expect(wantsReal('meadow', 'nice')).toBe(true);
    expect(filesFor(MEADOW, 'simple')).toEqual([]);
    const nice = filesFor(MEADOW, 'nice'), best = filesFor(MEADOW, 'best');
    // The order they were always fetched in: the sky and ground first.
    expect(nice).toEqual(['sky', 'grass', 'rock', 'sand', 'snow', 'props']);
    for (const n of nice) expect(MEADOW.files[n].from).toBe('nice');
    expect(best.filter(n => !nice.includes(n)).sort()).toEqual(['grassN', 'rockN']);
    expect(nice).toContain('sky'); expect(nice).toContain('grass'); expect(nice).toContain('props');
  });

  test('its props stay under 150k triangles on every land, one geometry per kind', async () => {
    const { PLANTS } = await import('../src/plants3d');
    const meadow = skinOf('meadow'), tris: Record<string, number> = {};
    for (const k of meadow.kinds) {
      expect(PLANTS[k.id], k.id).toBeDefined();
      const g = PLANTS[k.id]();
      tris[k.id] = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(g.getAttribute('uv') && g.getAttribute('normal') && g.getAttribute('color')).toBeTruthy();
      g.dispose();
    }
    for (const land of ['flat', 'hills', 'canyon', 'island', 'mountain'] as const) {
      const t = land === 'flat' ? FLAT : makeTerrain(land, 0);
      const sum = placeProps('meadow', t).reduce((a, p) => a + tris[meadow.kinds[p.kind].id], 0);
      expect(sum, land).toBeLessThan(150_000);
    }
  });

  test('realistic models swap in and out keeping the books: props, take, hide and restore; shared models are never disposed', async () => {
    const THREE = await import('three');
    const { SceneryView } = await import('../src/scenery3d');
    const run = new Run(DEMO_RUN, undefined, [], HILLS), v = new SceneryView();
    let disposed = 0;
    const shared = new Map<string, { geo: THREE_T.BufferGeometry; mat: THREE_T.Material; tint?: (x: number, z: number) => number }>();
    for (const k of skinOf('meadow').kinds) {
      const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshStandardMaterial({ color: 0xffcc66 });
      geo.userData.keep = true; mat.userData.keep = true;
      geo.addEventListener('dispose', () => disposed++); mat.addEventListener('dispose', () => disposed++);
      shared.set(k.id, { geo, mat, tint: k.id === 'tree' ? () => 0x808080 : undefined });
    }
    const real = { prop: (kind: string) => shared.get(kind) ?? null };
    v.update('meadow', run);
    const all = v.props(), stats = { ...v.stats };
    const bush = all.find(p => p.kind === 'bush')!, tree = all.find(p => p.kind === 'tree')!, hay = all.find(p => p.kind === 'hay');
    v.hide(bush.id);
    v.setReal(real);
    expect(v.props()).toEqual(all.filter(p => p.id !== bush.id));
    expect(v.stats.shown).toBe(stats.shown - 1);
    expect(v.stats.draws).toBe(stats.draws);
    for (const m of v.group.children as THREE_T.InstancedMesh[]) expect([...shared.values()].some(s => s.geo === m.geometry && s.mat === m.material)).toBe(true);
    // A taken prop is a mesh of its own (its own geometry and material), in the realistic look with its tint.
    const t = v.take(tree.id)!;
    expect(t.geometry).not.toBe(shared.get('tree')!.geo); expect(t.material).not.toBe(shared.get('tree')!.mat);
    expect((t.material as THREE_T.MeshStandardMaterial).color.getHex()).toBe(new THREE.Color(0xffcc66).multiply(new THREE.Color(0x808080)).getHex());
    if (hay) { const h = v.take(hay.id)!; expect((h.material as THREE_T.MeshStandardMaterial).color.getHex()).toBe(0xffcc66); h.geometry.dispose(); }
    // Back to today's models: the same props, still taken and hidden; the shared models are left alone.
    v.setReal(null);
    expect(v.props().map(p => p.id)).not.toContain(tree.id);
    expect(v.props().map(p => p.id)).not.toContain(bush.id);
    v.setReal(real); v.restore();
    expect(v.props()).toEqual(all);
    v.update('desert', run); v.update('meadow', run);
    expect(disposed).toBe(0);
    t.geometry.dispose();
  });
});

describe('the realistic Meadow, cost (2026-12-18)', () => {
  test('foliage cards are drawn as each picture\'s outline: convex, inside the square, at most 8 corners, under half its area', async () => {
    const { OUTLINES, fullCardPlant, PLANTS } = await import('../src/plants3d');
    expect(OUTLINES.size).toBe(10);
    for (const [r, o] of OUTLINES) {
      expect(o.length, String(r)).toBeGreaterThanOrEqual(3); expect(o.length).toBeLessThanOrEqual(8);
      let area = 0, sign = 0;
      for (let i = 0; i < o.length; i++) {
        const [ax, ay] = o[i], [bx, by] = o[(i + 1) % o.length], [cx, cy] = o[(i + 2) % o.length];
        for (const c of [ax, ay]) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1); }
        area += ax * by - bx * ay;
        const turn = Math.sign((bx - ax) * (cy - by) - (by - ay) * (cx - bx));
        if (turn) { if (!sign) sign = turn; expect(turn, `convex ${r}`).toBe(sign); }
      }
      expect(Math.abs(area / 2), String(r)).toBeLessThan(r[2] === 128 ? 0.8 : 0.6);
    }
    // The same cards either way: an outline card is a fan over the same corners' picture, whole cards two triangles.
    for (const kind of ['tree', 'pine', 'bush', 'flowers']) {
      const a = PLANTS[kind](), b = fullCardPlant(kind);
      expect(a.getAttribute('position').count, kind).toBeGreaterThan(b.getAttribute('position').count);
      a.dispose(); b.dispose();
    }
  });

  test('at Nice the trees cast through solid stand-ins drawn only into the shadow map; leaf by leaf when asked; cut-outs draw after solid things', async () => {
    const THREE = await import('three');
    const { SceneryView, SHADOW_ONLY } = await import('../src/scenery3d');
    const { SHADOW_STAND_INS } = await import('../src/plants3d');
    const run = new Run(DEMO_RUN, undefined, [], HILLS), v = new SceneryView();
    let cast: 'self' | 'none' | 'standIn' = 'standIn';
    const shared = new Map<string, { geo: THREE_T.BufferGeometry; mat: THREE_T.Material; standIn?: THREE_T.BufferGeometry }>();
    for (const k of skinOf('meadow').kinds) {
      const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshStandardMaterial({ alphaTest: ['tree', 'pine', 'bush', 'flowers'].includes(k.id) ? 0.42 : 0 });
      geo.userData.keep = true; mat.userData.keep = true;
      const standIn = SHADOW_STAND_INS[k.id]?.();
      if (standIn) standIn.userData.keep = true;
      shared.set(k.id, { geo, mat, standIn });
    }
    const real = { prop: (kind: string) => { const s = shared.get(kind)!; return { ...s, cast: cast === 'standIn' ? s.standIn ?? 'self' as const : cast }; } };
    v.update('meadow', run); v.setReal(real);
    const meshes = v.group.children as THREE_T.InstancedMesh[];
    const standIns = meshes.filter(m => m.layers.mask === 1 << SHADOW_ONLY), shown = meshes.filter(m => m.layers.mask === 1);
    expect(Object.keys(SHADOW_STAND_INS).sort()).toEqual(['pine', 'tree']);
    expect(standIns.length).toBe(2);
    for (const kind of ['tree', 'pine']) {
      const s = standIns.find(m => m.geometry === shared.get(kind)!.standIn)!, twin = shown.find(m => m.geometry === shared.get(kind)!.geo)!;
      expect(s.castShadow, kind).toBe(true);
      expect(s.count).toBe(twin.count); expect(s.count).toBeGreaterThan(0);
      const a = new THREE.Matrix4(), b = new THREE.Matrix4();
      for (let i = 0; i < s.count; i++) { s.getMatrixAt(i, a); twin.getMatrixAt(i, b); expect(a.equals(b)).toBe(true); }
    }
    for (const m of shown) expect(m.castShadow).toBe(false);
    for (const m of shown) expect(m.renderOrder).toBe((m.material as THREE_T.MeshStandardMaterial).alphaTest > 0 ? 1 : 0);
    // Hiding a tree hides its stand-in's shadow too.
    const tree = v.props().find(p => p.kind === 'tree')!, treeStandIn = standIns.find(s => s.geometry === shared.get('tree')!.standIn)!, before = treeStandIn.count;
    v.hide(tree.id);
    expect(treeStandIn.count).toBe(before - 1);
    // Leaf by leaf (Best): no stand-ins, the trees cast themselves. None: nothing casts.
    cast = 'self'; v.setReal(real, true);
    expect((v.group.children as THREE_T.InstancedMesh[]).filter(m => m.layers.mask !== 1)).toEqual([]);
    expect((v.group.children as THREE_T.InstancedMesh[]).filter(m => m.castShadow).length).toBe(2);
    cast = 'none'; v.setReal(real, true);
    expect((v.group.children as THREE_T.InstancedMesh[]).filter(m => m.castShadow)).toEqual([]);
    expect(v.props().map(p => p.id)).not.toContain(tree.id);
  });

  test('the Meadow parts measurement: All on first, Everything old last, one name each, only known parts', async () => {
    const { ALL_PARTS } = await import('../src/real/index');
    const PARTS_RUN = (await import('../src/real/meadow')).MEADOW.parts;
    expect(PARTS_RUN[0]).toEqual({ name: 'All on', parts: {} });
    expect(PARTS_RUN[PARTS_RUN.length - 1].parts).toEqual({ real: false });
    expect(new Set(PARTS_RUN.map(p => p.name)).size).toBe(PARTS_RUN.length);
    for (const p of PARTS_RUN) {
      expect(p.name.length).toBeLessThanOrEqual(24);
      for (const [k, val] of Object.entries(p.parts)) { expect(Object.keys(ALL_PARTS)).toContain(k); expect(val).not.toBe(ALL_PARTS[k as keyof typeof ALL_PARTS]); }
    }
  });
});
