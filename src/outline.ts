import * as THREE from 'three';

/**
 * A glowing outline round whole things on the screen (owner, 2026-12-21: the chosen piece's yellow glow lay over only part
 * of it). The shapes are drawn flat white into a small picture of their own (a mask) with the view's camera, then a
 * full-screen pass lights the pixels just outside the mask: a crisp line and a soft glow round it. The shapes themselves
 * are never covered, so a piece's paint shows, and the line is whole even where something stands in front of it.
 *
 * The mask draws stand-ins that share the real shapes' geometry and follow them every frame (moving parts too), in a scene
 * of their own, so the game's own scene, lights and materials are untouched. Nothing is drawn while nothing is outlined.
 */
export class Outline {
  private scene = new THREE.Scene();
  private pairs: { src: THREE.Object3D; copy: THREE.Mesh }[] = [];
  /** Shapes made only for the mask (rails, a tube's cover), thrown away with it. */
  private own: THREE.BufferGeometry[] = [];
  private white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false, toneMapped: false });
  private target = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private flat = new THREE.Scene();
  private flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(line: number, glow: number) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { mask: { value: this.target.texture }, px: { value: new THREE.Vector2() }, line: { value: rgb(line) }, glow: { value: rgb(glow) }, amount: { value: 1 } },
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // How much of the shape is within reach, on rings of growing radius (in page pixels): near is the line, far the glow.
      fragmentShader: `uniform sampler2D mask; uniform vec2 px; uniform vec3 line, glow; uniform float amount; varying vec2 at;
        float ring(float r) { float m = 0.0; for (int i = 0; i < 16; i++) { float a = 0.3927 * float(i); m = max(m, texture2D(mask, at + r * px * vec2(cos(a), sin(a))).r); } return m; }
        float soft(float r) { float m = 0.0; for (int i = 0; i < 16; i++) { float a = 0.3927 * float(i) + r; m += texture2D(mask, at + r * px * vec2(cos(a), sin(a))).r; } return m / 16.0; }
        void main() {
          float inside = texture2D(mask, at).r;
          if (inside > 0.99) discard;
          float edge = max(ring(1.5), ring(3.0));
          float halo = min(1.0, 0.9 * soft(5.0) + 0.7 * soft(9.0) + 0.6 * soft(14.0));
          float a = max(edge, halo * amount) * (1.0 - inside);
          if (a < 0.01) discard;
          gl_FragColor = vec4(mix(glow, line, edge), a);
        }`,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Outlines these things (with everything in them) and these extra shapes in world coordinates, from now on. Nothing: no outline. */
  set(things: THREE.Object3D[], shapes: THREE.BufferGeometry[] = []) {
    this.scene.clear(); this.pairs = [];
    for (const g of this.own) g.dispose();
    this.own = shapes;
    for (const g of shapes) { const m = new THREE.Mesh(g, this.white); m.matrixAutoUpdate = false; this.scene.add(m); }
    for (const t of things) t.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !drawn(m)) return;
      const im = m as THREE.InstancedMesh;
      let copy: THREE.Mesh;
      // The copy borrows the instances' places (never dispose it: that would drop the real one's buffer).
      if (im.isInstancedMesh) { const c = new THREE.InstancedMesh(m.geometry, this.white, 0); c.instanceMatrix = im.instanceMatrix; copy = c; }
      else copy = new THREE.Mesh(m.geometry, this.white);
      copy.matrixAutoUpdate = false; copy.frustumCulled = false;
      this.scene.add(copy); this.pairs.push({ src: m, copy });
    });
  }
  get on() { return this.scene.children.length > 0; }

  /** Draws the outline over the picture just drawn. `amount`, 0 to 1, is how strong the soft glow is. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, amount: number) {
    if (!this.on) return;
    for (const { src, copy } of this.pairs) {
      copy.visible = shown(src);
      copy.matrixWorld.copy(src.matrixWorld);
      if ((src as THREE.InstancedMesh).isInstancedMesh) (copy as THREE.InstancedMesh).count = (src as THREE.InstancedMesh).count;
    }
    const size = renderer.getSize(new THREE.Vector2()), w = Math.max(1, Math.round(size.x)), h = Math.max(1, Math.round(size.y));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const u = this.quad.material.uniforms;
    u.px.value.set(1 / w, 1 / h); u.amount.value = amount;
    const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear, was = renderer.getRenderTarget(), info = renderer.info.autoReset;
    renderer.info.autoReset = false;                                // the frame readout counts the picture, and this on top of it
    renderer.setClearColor(0x000000, 0); renderer.autoClear = true;
    renderer.setRenderTarget(this.target); renderer.render(this.scene, camera);
    renderer.setRenderTarget(was); renderer.autoClear = false;
    renderer.render(this.flat, this.flatCam);
    renderer.autoClear = auto; renderer.setClearColor(color, alpha); renderer.info.autoReset = info;
  }
}

/** A color as it is written, for a shader that writes the screen's own (sRGB) numbers. */
const rgb = (hex: number) => new THREE.Vector3((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255);
/** A mesh that shows something: not one kept only for its shadow or for touches. */
function drawn(m: THREE.Mesh): boolean {
  const mats = Array.isArray(m.material) ? m.material : [m.material];
  return mats.some(x => x && x.visible && x.colorWrite && !(x.transparent && x.opacity < 0.05));
}
/** Whether it and everything it is in are shown now. */
function shown(o: THREE.Object3D | null): boolean { for (; o; o = o.parent) if (!o.visible) return false; return true; }
