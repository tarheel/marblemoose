import * as THREE from 'three';
import type { MachineView } from './machines3d';
import { Pinball, flipperOutline } from './core/pinball';
import { PINBALL, pinballSides } from './core/pieces';

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra });
/** A lamp: the color dimmed when off; lit, it glows in its color. */
const lamp = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.45), emissive: color, emissiveIntensity: 0.1, roughness: 0.25, ...extra });
const COLORS = [0xff3b30, 0x1e90ff, 0xffe14d, 0x2fd36b, 0xff7ad9, 0xff9f1a];

/** An upright prism over an outline in the board's plane ([along, across] pairs), from height v0 to v1 off the board, along stretched by `stretch`. */
function prismGeometry(outline: number[][], v0: number, v1: number, stretch = 1): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = outline.length;
  for (const [u, w] of outline) pos.push(u * stretch, v0, w, u * stretch, v1, w);
  for (let k = 0; k < n; k++) { const a = 2 * k, b = 2 * ((k + 1) % n); idx.push(a, a + 1, b, b, a + 1, b + 1); }
  for (let k = 1; k + 1 < n; k++) idx.push(1, 2 * k + 3, 2 * k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** The playfield's art: a night sky in purple and blue with stars, rays fanning up from the flippers, and a big star in the middle. */
function playfieldTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const P = PINBALL, c = document.createElement('canvas'), W = 256, H = Math.round((W * (P.flip.u + P.narrow)) / (2 * P.halfWide));
  c.width = W; c.height = H;
  const g = c.getContext('2d'); if (!g) return null;
  const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#2a1a6e'); sky.addColorStop(1, '#0f2f7a');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  // Rays from the bottom middle.
  for (let k = 0; k < 9; k++) {
    g.fillStyle = k % 2 ? 'rgba(255,120,200,0.18)' : 'rgba(120,200,255,0.16)';
    const a0 = Math.PI * (1.05 + (k / 9) * 0.9), a1 = a0 + Math.PI * 0.05;
    g.beginPath(); g.moveTo(W / 2, H * 0.72); g.lineTo(W / 2 + Math.cos(a0) * H, H * 0.72 + Math.sin(a0) * H); g.lineTo(W / 2 + Math.cos(a1) * H, H * 0.72 + Math.sin(a1) * H); g.fill();
  }
  // Stars, scattered the same way every time.
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 70; k++) { g.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * rnd()})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.6 + rnd() * 1.4, 0, Math.PI * 2); g.fill(); }
  const star = (x: number, y: number, r: number, color: string) => {
    g.fillStyle = color; g.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  };
  star(W * 0.5, H * 0.36, 22, '#ffd23f'); star(W * 0.18, H * 0.16, 9, '#ff7ad9'); star(W * 0.82, H * 0.55, 9, '#7fe0ff');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

/**
 * The pinball table's looks: the playfield's art; bumper caps that flash when hit; white flippers with red rubber;
 * glowing rubber on the slingshots; a lamp in each rollover lane that stays lit once a marble has rolled through it;
 * arrow lamps that chase up the table toward the bumpers; and when all three lanes are lit, everything flashes.
 */
export function pinballView(p: Pinball): MachineView {
  const P = PINBALL, F = P.flip, group = new THREE.Group(), q = p.boardTurn(), turn = new THREE.Quaternion(q.x, q.y, q.z, q.w);
  const stretch = 1 / Math.cos(Math.atan(p.spec.slope));
  /** A thing lying on the board at [along, height, across]. */
  const onBoard = <T extends THREE.Object3D>(o: T, u: number, h: number, w: number): T => { const at = p.world(u, h, w); o.position.set(at.x, at.y, at.z); o.quaternion.copy(turn); group.add(o); return o; };
  // The playfield's art, just over the board's floor, from the top of the slope down into the narrowing under the flippers.
  const tex = playfieldTexture();
  if (tex) {
    const long = F.u + P.narrow, outline = [[0, -P.halfWide], [F.u, -P.halfWide], [long, -0.5], [long, 0.5], [F.u, P.halfWide], [0, P.halfWide]];
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (const [u, w] of outline) { pos.push(u * stretch, 0, w); uv.push(w / (2 * P.halfWide) + 0.5, 1 - u / long); }
    for (let k = 1; k + 1 < outline.length; k++) idx.push(0, k + 1, k);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    onBoard(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide })), 0, 0.006, 0);
  }
  // Pop bumpers: a pink post with a colored rim and a lamp on top. They all slide together when the table shakes them.
  const pops = new THREE.Group(); group.add(pops);
  const sink = P.r * p.spec.slope + 0.05, post = new THREE.CylinderGeometry(P.r, P.r, P.high + sink, 24), pink = mat(0xff4f8b, { roughness: 0.35, metalness: 0.2 });
  const caps = P.at.map(([u, w], k) => {
    const cap = new THREE.Group();
    const body = new THREE.Mesh(post, pink); body.position.y = (P.high - sink) / 2; body.castShadow = true; cap.add(body);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(P.r + 0.03, P.r + 0.03, 0.1, 24), mat(COLORS[k % 6], { roughness: 0.3 })); rim.position.y = P.high - 0.02; cap.add(rim);
    const m = lamp(COLORS[k % 6], { roughness: 0.2 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(P.r * 0.75, P.r * 0.85, 0.08, 24), m); top.position.y = P.high + 0.06; cap.add(top);
    const at = p.world(u, 0, w); cap.position.set(at.x, at.y, at.z); pops.add(cap);
    return m;
  });
  // Flippers: white, with a red rubber band round them.
  const flippers = [-1, 1].map(side => {
    const f = new THREE.Group(), out = flipperOutline(side, 10);
    f.add(new THREE.Mesh(prismGeometry(out, 0.012, F.high, stretch), mat(0xfdfdfd, { roughness: 0.3 })));
    const rubber = new THREE.Mesh(prismGeometry(out.map(([u, w]) => [u * 1.03, w * 1.03]), 0.1, 0.2, stretch), mat(0xe63946, { roughness: 0.6 }));
    f.add(rubber);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(F.r0 * 0.55, F.r0 * 0.55, 0.04, 16), mat(0xffd23f, { metalness: 0.5, roughness: 0.3 })); cap.position.y = F.high + 0.02; f.add(cap);
    group.add(f);
    return f;
  });
  // Slingshot rubber: a glowing band along each face that marbles bounce off.
  const slings = [-1, 1].map(side => {
    const o = pinballSides(side).sling, [a, b] = side > 0 ? [o[0], o[1]] : [o[3], o[2]];
    const du = (b[0] - a[0]) * stretch, dw = b[1] - a[1], len = Math.hypot(du, dw), m = lamp(0xff4f8b);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.16, 0.05), m);
    const holder = onBoard(new THREE.Group(), (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    // Just off the face, toward the middle of the table.
    const nu = -dw / len, nw = du / len, s = nu * 0 + nw * -side > 0 ? 1 : -1;
    strip.position.set(s * nu * 0.03, 0.3, s * nw * 0.03); strip.rotation.y = -Math.atan2(dw, du);
    holder.add(strip);
    return m;
  });
  // Rollover lane lamps.
  const lanes = P.lanes.lights.map((w, k) => {
    const m = lamp(COLORS[(k * 2 + 1) % 6]);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 20), m);
    onBoard(disc, (P.lanes.u0 + P.lanes.u1) / 2, 0.012, w);
    return m;
  });
  // Arrow lamps pointing up the table: a row up the middle and one up each side, lit in a chase.
  const arrowShape = new THREE.Shape(); arrowShape.moveTo(0, 0.17); arrowShape.lineTo(0.15, -0.08); arrowShape.lineTo(0.05, -0.03); arrowShape.lineTo(0.05, -0.15); arrowShape.lineTo(-0.05, -0.15); arrowShape.lineTo(-0.05, -0.03); arrowShape.lineTo(-0.15, -0.08); arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  const spots = [[5.05, 0], [4.75, -0.85], [4.75, 0.85], [3.65, -1.25], [3.65, 1.25], [3.6, 0.15], [1.65, 0]];
  const arrows = spots.map(([u, w], k) => {
    const m = lamp(COLORS[k % 6], { side: THREE.DoubleSide });
    const a = new THREE.Mesh(arrowGeo, m); a.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + Math.atan2(w, 2.5) * 0.4);
    const holder = onBoard(new THREE.Group(), u, 0.01, w); holder.add(a);
    return { m, u };
  });
  return {
    group,
    update(clock: number) {
      const party = p.party > 0, flash = party && Math.floor(clock * 10) % 2 === 0;
      caps.forEach((m, k) => { m.emissiveIntensity = flash ? 1.4 : 0.15 + (1.4 * p.bumpers[k]) / Pinball.GLOW; });
      slings.forEach((m, k) => { m.emissiveIntensity = flash ? 1.4 : 0.2 + (1.4 * p.slings[k]) / Pinball.GLOW; });
      lanes.forEach((m, k) => { m.emissiveIntensity = flash ? 1.5 : p.lanes[k] ? 1.2 : 0.12; });
      // The chase: a pulse running up the table, about once a second.
      arrows.forEach(a => { const phase = (clock * 1.2 - (6 - a.u) / 5) % 1; a.m.emissiveIntensity = flash ? 1.5 : 0.1 + 1.1 * Math.max(0, 1 - Math.abs(phase - 0.5) * 6) });
      pops.position.set(-Math.sin(p.spec.yaw) * p.shift, 0, Math.cos(p.spec.yaw) * p.shift);
      flippers.forEach((f, k) => {
        const at = p.pivot(k ? 1 : -1), t = p.turned(k, p.flips[k]);
        f.position.set(at.x, at.y, at.z); f.quaternion.set(t.x, t.y, t.z, t.w);
      });
    },
  };
}
