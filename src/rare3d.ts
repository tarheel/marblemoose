import * as THREE from 'three';
import { Rare } from './core/rare';
import { DANCE_IDS, type DanceId } from './core/dances';
import { placeProps, type Built, type SkinId } from './core/scenery';
import { FLAT, type Terrain } from './core/terrain';
import { DancerView } from './dancer3d';

/**
 * The rare dancing creature in the view: src/core/rare.ts decides, src/dancer3d.ts draws. Each frame it works out how
 * big the creature looks on the screen (so it dances where it can be seen, and knows when the player has zoomed in on
 * it), moves it on and poses it. One-line hooks in view.ts, beside the passers-by's.
 *
 * `?rare` in the address brings it at once (`?rare=floss` and so on to choose its first move), for trying it out.
 */
export class RareView {
  readonly rare: Rare;
  readonly dancer = new DancerView();
  get group() { return this.dancer.group; }
  /** The ground drawn now (as the passers-by's): its feet find it. */
  ground: Terrain = FLAT;
  private skin: SkinId | null = null;
  private terrain: Terrain | null = null;
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private size = 1;
  private feet = (x: number, z: number) => {
    // (A point of its own frame, to the world and back: how far the ground there is above where it stands, in its own units.)
    const p = this.v.set(x, 0, z).applyMatrix4(this.dancer.root.matrixWorld);
    return (this.ground.height(p.x, p.z) - this.dancer.root.position.y) / this.size;
  };

  constructor(store: Pick<Storage, 'getItem' | 'setItem'> | null = safeStore()) {
    this.rare = new Rare({ store });
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    if (q?.has('rare')) {
      const m = q.get('rare') as DanceId;
      this.rare.summon(DANCE_IDS.includes(m) ? m : undefined);
    }
  }

  /** The skin and the run (as LifeView.update). */
  update(skin: SkinId, run: Built & { terrain: Terrain }) {
    if (skin !== this.skin || run.terrain !== this.terrain) {
      this.skin = skin; this.terrain = run.terrain;
      this.rare.setLand(skin, run.terrain, placeProps(skin, run.terrain));
      // Its model is built now, while the land is being built anyway, not when it first comes by.
      if (this.rare.kind) this.dancer.prepare(this.rare.kind.id);
    }
    this.rare.setRun(run);
  }

  /** Brings it now, to dance `move` first (the debug button). */
  summon(move?: DanceId) { this.rare.summon(move); }

  /** Moves it on by `dt` seconds and poses it for `camera`. */
  tick(dt: number, camera: THREE.Camera) {
    const R = this.rare, eye = camera.position;
    R.step(dt, this.seen(camera), eye);
    const f = R.pose(eye, dt);
    if (!f.on) { this.dancer.show(null); return; }
    this.dancer.show(f.id);
    this.size = Math.max(0.001, f.size);
    this.dancer.place(f.x, f.y, f.z, f.heading, f.size);
    this.dancer.sign(f.sign, f.signSeed);
    this.dancer.pose(f.pose, this.feet);
  }

  /** How tall it looks on the screen (a fraction of the screen's height), 0 when it is out of the picture. */
  private seen(camera: THREE.Camera): number {
    const p = this.rare.party, k = this.rare.kind;
    if (!p || !k || !this.dancer.group.visible) return 0;
    const r = this.dancer.root.position, h = k.h * this.size;
    const a = this.v.set(r.x, r.y, r.z).project(camera), b = this.w.set(r.x, r.y + h, r.z).project(camera);
    // Behind the camera, or off the picture's sides.
    if (a.z > 1 || b.z > 1 || a.z < -1) return 0;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if (Math.abs(mx) > 0.95 || my < -1.1 || my > 1.1) return 0;
    return Math.abs(b.y - a.y) / 2;
  }
}

function safeStore(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
