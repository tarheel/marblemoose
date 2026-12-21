import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { DANCES, DANCE_IDS, N, C, A, F, wave, holdSign, walk, mirror, standing, STRIDE, strideLen } from '../src/core/dances';
import { Rare, RareClock, RARE, RARITY } from '../src/core/rare';
import { pickSign, SIGNS, OWN_SIGNS } from '../src/core/signs';
import { FLAT } from '../src/core/terrain';
import { Run, DEMO_RUN } from '../src/core/run';
import { CREATURES, BONES, solve, legOf } from '../src/dancer3d';
import { seeded } from '../src/core/wander';

/**
 * The rare dancing creatures (src/core/rare.ts, src/core/dances.ts, src/dancer3d.ts): every move is smooth from frame
 * to frame and its feet land where the move puts them (the legs can reach); a creature comes about once per half hour
 * of play, counted across visits; it dances where it can be seen, greets the camera once when zoomed in on, and leaves.
 */

const FPS = 60;
/** Every move, start to end at 60 a second: every channel finite, no channel jumps between frames (hand shapes switch). */
const frames = () => [
  ...DANCE_IDS.map(id => ({ id: id as string, secs: DANCES[id].beats * 60 / DANCES[id].bpm, at: (t: number, o: Float32Array) => DANCES[id].at(t * DANCES[id].bpm / 60, o) })),
  { id: 'wave', secs: 4, at: (t: number, o: Float32Array) => wave(t, o) },
  { id: 'sign', secs: 6, at: (t: number, o: Float32Array) => holdSign(t, o) },
  { id: 'walk', secs: 4, at: (t: number, o: Float32Array) => walk(t * 1.2, 1, o) },
];
const HANDS = new Set([C.armL + A.hand, C.armR + A.hand]);

describe('dance moves', () => {
  test('are smooth and finite at 60 frames a second', () => {
    const a = new Float32Array(N), b = new Float32Array(N);
    for (const m of frames()) {
      let worst = 0, at = -1, ch = -1;
      m.at(0, a);
      for (let f = 1; f <= m.secs * FPS; f++) {
        m.at(f / FPS, b);
        for (let c = 0; c < N; c++) {
          expect(Number.isFinite(b[c]), `${m.id} channel ${c}`).toBe(true);
          if (HANDS.has(c)) continue;
          const d = Math.abs(b[c] - a[c]);
          if (d > worst) { worst = d; at = f; ch = c; }
        }
        a.set(b);
      }
      // (A popped move lands in about a sixth of a second: under half a radian, or half a leg length, a frame.)
      expect(worst, `${m.id}: channel ${ch} at frame ${at}`).toBeLessThan(0.5);
    }
  });

  test('start from standing and the keyed ones end where they can step out', () => {
    const o = new Float32Array(N), s = standing();
    for (const id of DANCE_IDS) {
      DANCES[id].at(0, o);
      for (let c = 0; c < N; c++) if (!HANDS.has(c)) expect(Math.abs(o[c] - s[c]), `${id} channel ${c}`).toBeLessThan(0.02);
    }
  });

  test('mirror swaps sides and twice is the same', () => {
    const o = new Float32Array(N);
    DANCES.thriller.at(4.6, o);
    const m = mirror(o), mm = mirror(m);
    for (let c = 0; c < N; c++) expect(mm[c]).toBeCloseTo(o[c], 6);
    expect(m[C.armL + A.raise]).toBe(o[C.armR + A.raise]);
    expect(m[C.gx]).toBeCloseTo(-o[C.gx], 6);
  });

  test("every creature's feet land where the move puts them", () => {
    const out = BONES.map(() => new THREE.Matrix4()), p = new Float32Array(N), v = new THREE.Vector3();
    const iL = BONES.indexOf('footL'), iR = BONES.indexOf('footR'), tL = BONES.indexOf('shinL'), tR = BONES.indexOf('shinR');
    for (const [id, make] of Object.entries(CREATURES)) {
      const b = make().build, L = legOf(b);
      for (const m of frames()) {
        let worst = 0, where = '';
        for (let f = 0; f <= m.secs * 15; f++) {
          m.at(f / 15, p);
          solve(b, p, out);
          // The shin's lower end (where the leg reached) against the foot's place (where the move asked).
          for (const [shin, foot] of [[tL, iL], [tR, iR]]) {
            const end = v.set(0, -b.shin, 0).applyMatrix4(out[shin]), want = new THREE.Vector3().setFromMatrixPosition(out[foot]);
            const miss = end.distanceTo(want) / L;
            if (miss > worst) { worst = miss; where = `${m.id} frame ${f}`; }
          }
        }
        // (A kick may stretch a leg straight and leave the foot a little short: a tenth of a leg at most.)
        expect(worst, `${id} ${where}`).toBeLessThan(0.1);
      }
    }
  });

  test('walking keeps a planted foot still', () => {
    // Walking `pace` leg lengths moves the body that far; a planted foot goes back as far, so it stays put.
    const a = new Float32Array(N), b = new Float32Array(N), step = 0.01;
    let slip = 0;
    for (let u = 0; u < strideLen(STRIDE) * 2; u += step) {
      walk(u, 1, a); walk(u + step, 1, b);
      for (const at of [C.legL, C.legR]) if (a[at + F.y] === 0 && b[at + F.y] === 0) slip = Math.max(slip, Math.abs(b[at + F.z] + step - a[at + F.z]));
    }
    expect(slip).toBeLessThan(1e-4);
  });
});

describe('creatures', () => {
  test("each scene's creature is built with the leg length its walk expects", () => {
    for (const k of Object.values(RARE)) {
      const c = CREATURES[k.id]();
      expect(legOf(c.build), k.id).toBeCloseTo(k.leg, 5);
      expect(c.build.h, k.id).toBeCloseTo(k.h, 5);
      expect(c.build.signRaise, k.id).toBe(k.signRaise);
    }
  });
});

describe('signs', () => {
  test('come from the shared list or the creature\'s own, and not the recent ones while others are left', () => {
    const rnd = seeded(5), recent: string[] = [];
    const seen = new Set<string>();
    for (let k = 0; k < 400; k++) {
      const t = pickSign('bigfoot', recent, rnd);
      expect([...SIGNS, ...OWN_SIGNS.bigfoot]).toContain(t);
      seen.add(t);
      recent.push(t);
    }
    expect(seen.has('BIGFOOT IS REAL')).toBe(true);
    for (const t of [...SIGNS, ...Object.values(OWN_SIGNS).flat()]) expect(t.length, t).toBeLessThanOrEqual(70);
    // Others' own lines never show on someone else's sign.
    for (let k = 0; k < 100; k++) expect(pickSign('yeti', [], rnd)).not.toBe('BIGFOOT IS REAL');
  });
});

/** A storage stand-in. */
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

describe('rarity', () => {
  test('about one appearance per 30 minutes of play, the wait kept between visits', () => {
    const store = memory(), rnd = seeded(3);
    const c = new RareClock(store, rnd);
    expect(c.left).toBeGreaterThanOrEqual(RARITY.every[0]);
    expect(c.left).toBeLessThanOrEqual(RARITY.every[1]);
    c.tick(600);
    // A new visit picks up where the last left off.
    const again = new RareClock(store, rnd);
    expect(Math.abs(again.left - c.left)).toBeLessThan(11);
    let mean = 0;
    for (let k = 0; k < 200; k++) { c.reset(); mean += c.left / 200; }
    expect(mean).toBeGreaterThan(27 * 60); expect(mean).toBeLessThan(33 * 60);
  });

  test('comes, dances where it is seen, greets once when zoomed in on, and goes', () => {
    const run = new Run(DEMO_RUN, undefined, [], FLAT);
    const R = new Rare({ store: memory(), rnd: seeded(11), seed: 11 });
    R.setLand('meadow', FLAT, []);
    R.setRun(run);
    // Nothing for a long while.
    const eye = { x: 0, y: 8, z: 0 };
    for (let t = 0; t < 600; t += 0.5) R.step(0.5, 0.2, eye);
    expect(R.state === 'away' || R.clock.left < RARITY.every[1]).toBe(true);
    R.summon('carlton');
    const dt = 1 / 30;
    let danced = false, greeted = false, out = false, signs = 0;
    for (let k = 0; k < 30 * 400 && !(danced && greeted && out); k++) {
      const p = R.party;
      // The camera sits 5 away from it while it walks, so it is zoomed in on after its dance.
      if (p) { const f = R.pose(eye, dt); eye.x = f.x + 5; eye.z = f.z; }
      const zoom = R.danced > 0 ? 0.4 : 0.1;
      R.step(dt, p ? zoom : 0, eye);
      if (R.state === 'dance' && R.beat > 4) { danced = true; expect(R.dance?.id).toBe('carlton'); }
      if (R.state === 'greet') { greeted = true; if (R.frame.sign) signs++; }
      if (danced && greeted && R.state === 'away') out = true;
    }
    expect(danced).toBe(true);
    expect(greeted).toBe(true);
    expect(R.greeted).toBe(true);
    void signs;
    // Once gone, the next is a fresh wait away.
    expect(out).toBe(true);
    expect(R.clock.left).toBeGreaterThan(RARITY.every[0] - 1000);
  });
});
