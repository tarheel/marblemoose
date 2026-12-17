import { describe, expect, test } from 'vitest';
import type * as THREE_T from 'three';
import { SKINS, SCATTER, KEEP, placeProps, hiddenBy, skinOf, isSkinId, type Prop, type Skin } from '../src/core/scenery';
import { FLAT, REACH, CELL, makeTerrain, gridTerrain, type Terrain } from '../src/core/terrain';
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
    expect(SKINS.map(s => s.id)).toEqual(['meadow', 'desert', 'snow', 'moon', 'candy']);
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
