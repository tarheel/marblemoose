/** What each creature wears: its body with its materials, fur and eyes (model.ts makes them; tools/creatures the shapes). */
import * as THREE from 'three';
import type { Quality } from '../perf';
import { Rig, body, eye, hide, shells, type EyeLook, type Hide } from './model';

/** The sculpted bodies (the storm jellyfish and the rival robot are built in code: jelly.ts, robot.ts). */
export type BodyName = 'mossback' | 'icecrab' | 'serpent' | 'crater' | 'tentacle' | 'gummy' | 'cat';

const WEAR: Record<BodyName, { hide: Hide; fur?: [len: number, density: number, droop: number]; eyes?: Record<string, EyeLook> }> = {
  mossback: { hide: { rough: 0.95, grain: 5, bump: 0.05, mottle: 0.22 }, fur: [0.5, 7, 0.35], eyes: { eyeL: AMBER(), eyeR: AMBER() } },
  icecrab: { hide: { rough: 0.16, grain: 2.2, bump: 0.05, mottle: 0.1, rim: 0xd6f3ff, rimK: 0.75, clearcoat: 0.7, glow: 0x1c5f8c, glowK: 0.22 }, eyes: { eyeL: BLACK(), eyeR: BLACK() } },
  serpent: { hide: { rough: 0.72, grain: 9, bump: 0.025, mottle: 0.2 }, eyes: { eyeL: SNAKE(), eyeR: SNAKE() } },
  crater: { hide: { rough: 0.62, grain: 4, bump: 0.05, mottle: 0.16, glow: 0x3fffd0, glowK: 1.1 }, eyes: { eyeM: ALIEN(), eyeL: ALIEN(), eyeR: ALIEN() } },
  tentacle: { hide: { rough: 0.55, grain: 5, bump: 0.035, mottle: 0.16, glow: 0x3fffd0, glowK: 1.1 } },
  gummy: { hide: { rough: 0.2, grain: 1.4, bump: 0.012, rim: 0xff5a50, rimK: 0.35, through: 0.78, clearcoat: 1, glow: 0xc80a18, glowK: 0.16 }, eyes: { eyeL: CANDY(), eyeR: CANDY() } },
  cat: { hide: { rough: 0.9, grain: 9, bump: 0.02, mottle: 0.2 }, fur: [0.42, 15, 0.9], eyes: { eyeL: CAT(), eyeR: CAT() } },
};
function AMBER(): EyeLook { return { iris: 0xe89a1c, iris2: 0xffd45a, rim: 0x5a2c06, white: 0x2a1c10, pupil: 'round', size: 0.62, glow: 0.7 }; }
function BLACK(): EyeLook { return { iris: 0x10141c, rim: 0x05070a, white: 0x0a0d14, pupil: 'round', size: 0.6 }; }
function SNAKE(): EyeLook { return { iris: 0xf0b428, iris2: 0xffe27a, rim: 0x6a2a08, white: 0x3a2410, pupil: 'slit', size: 0.62, glow: 0.35 }; }
function ALIEN(): EyeLook { return { iris: 0x23c9a4, iris2: 0xb8ffe6, rim: 0x0a3a40, white: 0xd8d2dc, pupil: 'bar', size: 0.46, glow: 0.3 }; }
function CANDY(): EyeLook { return { iris: 0x4a0712, rim: 0x2c030a, white: 0x5c0a18, pupil: 'round', size: 0.6 }; }
function CAT(): EyeLook { return { iris: 0xa9b832, iris2: 0xdccb58, rim: 0x3c4a10, white: 0x26220f, pupil: 'slit', size: 0.55 }; }

/** Makes a creature's body, ready to pose. */
export async function looks(name: BodyName, q: Quality): Promise<Rig> {
  const w = WEAR[name], rig = new Rig(await body(name), [hide(w.hide), ...(w.fur ? shells(q, ...w.fur) : [])]);
  for (const [mark, look] of Object.entries(w.eyes ?? {})) rig.hang(mark, eye(rig.body.marks[mark].r, look));
  if (name === 'cat') whiskers(rig);
  return rig;
}

function whiskers(rig: Rig) {
  const pos: number[] = [], m = rig.body.marks.mouth, k = 0.42;
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
    const a = [31.6 * k - m.at[0] + 0.0, (28.7 + (i % 3) * 0.35) * k - m.at[1], s * (1.7 + (i % 2) * 0.25) * k], up = (i - 3) * 0.13;
    let p = a; for (let j = 1; j <= 4; j++) { const t = j / 4, q = [a[0] + (-1.6 * t * t + 0.5 * t) * k, a[1] + (up * 7 * t - 1.6 * t * t) * k, a[2] + s * 7.5 * t * k]; pos.push(...p, ...q); p = q; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rig.hang('mouth', new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xf4f0e8, transparent: true, opacity: 0.55 })));
}
