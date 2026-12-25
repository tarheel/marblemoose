import * as THREE from 'three';

/** A + between two pieces: where it is in the world, the place in the run a new piece would take, and whether it is chosen. */
export interface Joint { at: THREE.Vector3; gap: number; on: boolean }

/** Half a + button and the room kept between two of them, in pixels. */
const HALF = 26, APART = 60;
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>';

/**
 * The buttons that stand on the chosen piece in the 3D view (owner, 2026-12-24, option A of the piece editing mock): a +
 * at each end, to put a piece there, and Remove under it. They follow the piece on screen as the camera moves.
 */
export class PieceHandles {
  private pluses: { b: HTMLButtonElement; at: THREE.Vector3 }[] = [];
  private box: THREE.Box3 | null = null;
  readonly remove: HTMLButtonElement;
  private v = new THREE.Vector3();

  constructor(private o: { put(gap: number): void; remove(): void }) {
    const r = this.remove = document.createElement('button');
    r.type = 'button'; r.id = 'ed-delete'; r.className = 'toy on-piece remove'; r.hidden = true;
    r.innerHTML = `${TRASH}<span>Remove</span>`;
    r.addEventListener('click', () => o.remove());
    document.body.appendChild(r);
  }

  /** Shows the handles of a piece: its joints, and Remove (under `box`, the piece's place in the world) if it may go. */
  show(joints: Joint[], box: THREE.Box3 | null) {
    for (const p of this.pluses) p.b.remove();
    this.pluses = joints.map(j => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'on-piece plus' + (j.on ? ' on' : ''); b.dataset.gap = String(j.gap);
      b.setAttribute('aria-label', 'Put a piece here'); b.setAttribute('aria-pressed', String(j.on)); b.innerHTML = PLUS;
      b.addEventListener('click', () => this.o.put(j.gap));
      document.body.appendChild(b);
      return { b, at: j.at };
    });
    this.box = box; this.remove.hidden = !box;
  }
  hide() { this.show([], null); }

  /** Places the buttons as `camera` sees the piece, inside `room` (the screen left free by the other controls). */
  update(camera: THREE.Camera, room: { left: number; right: number; top: number; bottom: number }) {
    if (!this.pluses.length && !this.box) return;
    const seen = (at: THREE.Vector3) => { const v = this.v.copy(at).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, front: v.z < 1 }; };
    const at = this.pluses.map(p => seen(p.at));
    // Seen from far away or end on, the two would lie on top of each other: move them apart.
    if (at.length === 2) {
      const [a, b] = at, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < APART) { const ux = d > 1 ? dx / d : 1, uy = d > 1 ? dy / d : 0, k = (APART - d) / 2; a.x -= ux * k; a.y -= uy * k; b.x += ux * k; b.y += uy * k; }
    }
    this.pluses.forEach((p, i) => {
      const { x, y, front } = at[i];
      p.b.hidden = !front || x < room.left || x > room.right || y < room.top || y > room.bottom;
      p.b.style.transform = `translate(${Math.round(x - HALF)}px, ${Math.round(y - HALF)}px)`;
    });
    if (!this.box) return;
    const { min, max } = this.box;
    let left = Infinity, right = -Infinity, low = -Infinity, front = false;
    for (let k = 0; k < 8; k++) {
      const c = seen(new THREE.Vector3(k & 1 ? max.x : min.x, k & 2 ? max.y : min.y, k & 4 ? max.z : min.z));
      if (!c.front) continue;
      front = true; left = Math.min(left, c.x); right = Math.max(right, c.x); low = Math.max(low, c.y);
    }
    const w = this.remove.offsetWidth, h = this.remove.offsetHeight;
    let x = Math.max(room.left, Math.min(room.right - w, (left + right - w) / 2));
    // Under the piece and clear of any + it would cover, but always above the bar.
    let y = low + 18;
    for (const p of at) if (p.x > x - HALF && p.x < x + w + HALF && p.y > y - HALF - 8) y = Math.max(y, p.y + HALF + 10);
    y = Math.max(room.top, Math.min(room.bottom - h, y));
    // No room under them: beside them, on the side with more space.
    const near = at.filter(p => p.y > y - HALF - 8 && p.y < y + h + HALF + 8);
    if (near.some(p => p.x > x - HALF - 8 && p.x < x + w + HALF + 8)) {
      const l = Math.min(...near.map(p => p.x)) - HALF - 12 - w, r = Math.max(...near.map(p => p.x)) + HALF + 12;
      x = l - room.left > room.right - w - r ? Math.max(room.left, l) : Math.min(room.right - w, r);
    }
    this.remove.hidden = !front;
    this.remove.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}
