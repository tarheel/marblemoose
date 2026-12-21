import * as THREE from 'three';

/* Small shared pieces for the toys' secrets (src/secrets3d.ts, src/secretsToys.ts): shapes, textures, floating signs. */

/** Something playing out over time; false from update when it is over. */
export interface Act { update(dt: number): boolean; done?(): void }

export const ease = (u: number) => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
export const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
export const sphere = (r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  const b = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m); b.position.set(x, y, z); b.scale.set(sx, sy, sz); b.castShadow = true; return b;
};
export const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; return b;
};
/** Frees the shapes and materials under `o` (everything here is made for one act, never shared). */
export function free(o: THREE.Object3D) {
  o.traverse(c => {
    const m = c as THREE.Mesh; m.geometry?.dispose();
    for (const x of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as (THREE.Material & { map?: THREE.Texture | null })[]) { if (!x.map?.userData.shared) x.map?.dispose(); x.dispose(); }
  });
}
/** A canvas drawn by `draw` as a texture (null without a page, as in tests). */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return null;
  draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}


/** A word on a sign, always facing the camera: bold letters in `fg` with a dark outline on a rounded `bg` card (none if null). */
export function wordSprite(text: string, fg = '#ffd23f', bg: string | null = '#1b2238', height = 0.7): THREE.Sprite {
  const W = Math.max(128, 40 + text.length * 44), H = 96;
  const tex = canvasTexture(W, H, c => {
    if (bg) { c.fillStyle = bg; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 22); c.fill(); }
    c.font = '900 62px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 10; c.strokeStyle = '#1b2238'; c.lineJoin = 'round'; c.strokeText(text, W / 2, H / 2 + 4);
    c.fillStyle = fg; c.fillText(text, W / 2, H / 2 + 4);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: tex ? 0xffffff : 0xffd23f, transparent: true, depthWrite: false, depthTest: false }));
  s.scale.set(height * W / H, height, 1); s.renderOrder = 6; return s;
}

/** A sign that pops up at `at`, bobs for `secs` and fades: returns the object and its act. */
export function popSign(at: THREE.Vector3, text: string, secs = 2.2, fg?: string, bg?: string | null, height?: number): { obj: THREE.Object3D; act: Act } {
  const s = wordSprite(text, fg, bg, height); s.position.copy(at); const h = s.scale.clone();
  let t = 0;
  return {
    obj: s, act: {
      update(dt) {
        t += dt;
        const pop = t < 0.25 ? 0.6 + 0.4 * Math.sin((t / 0.25) * Math.PI / 2) * 1.15 : 1;
        s.scale.set(h.x * pop, h.y * pop, 1); s.position.y = at.y + 0.3 * Math.min(1, t / 0.4) + 0.06 * Math.sin(t * 5);
        s.material.opacity = t < secs ? 1 : Math.max(0, 1 - (t - secs) * 3);
        return t < secs + 0.35;
      },
    },
  };
}

let glow: THREE.Texture | null | undefined;
/** A soft round dot (bulbs, sparkles): shared, never freed. */
export function glowTexture(): THREE.Texture | null {
  if (glow !== undefined) return glow;
  glow = canvasTexture(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  if (glow) glow.userData.shared = true;
  return glow;
}

/** A toy cow: white with black patches, pink nose, little horns. About 1.6 long. */
export function cow(): THREE.Group {
  const g = new THREE.Group(), white = mat(0xf6f3ee), black = mat(0x22201e), pink = mat(0xf2a7b0), horn = mat(0xe8dcc0);
  g.add(sphere(0.5, white, 0, 0.75, 0, 1.45, 0.85, 0.85));
  for (const [x, y, z, r] of [[0.25, 0.95, 0.33, 0.22], [-0.35, 0.8, -0.36, 0.25], [-0.1, 1.05, 0.1, 0.2], [0.45, 0.7, -0.3, 0.16]]) g.add(sphere(r, black, x, y, z, 1.2, 0.8, 0.5));
  g.add(sphere(0.28, white, 0.78, 1.0, 0, 1.15, 1, 0.95));
  g.add(sphere(0.16, pink, 1.02, 0.92, 0, 0.9, 0.75, 1.2));
  for (const z of [-1, 1]) {
    g.add(sphere(0.045, black, 0.92, 1.12, z * 0.14));
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.18, 8), horn); h.position.set(0.72, 1.3, z * 0.15); h.rotation.x = z * -0.5; g.add(h);
    g.add(sphere(0.1, white, 0.7, 1.13, z * 0.27, 0.5, 0.6, 1.2));                      // ears
    for (const x of [-0.45, 0.45]) { const leg = box(0.15, 0.55, 0.15, white, x, 0.28, z * 0.25); g.add(leg); g.add(box(0.16, 0.1, 0.16, black, x, 0.03, z * 0.25)); }
  }
  const tail = box(0.05, 0.45, 0.05, white, -0.75, 0.6, 0); tail.rotation.z = -0.4; g.add(tail);
  return g;
}

