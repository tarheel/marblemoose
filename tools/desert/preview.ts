// Dev only: the realistic Desert's props on its sand under its sky, without the game (npx vite, then open
// /marblemoose/tools/desert/preview.html?cam=near). Used to judge models and textures before they go into the game.
import * as THREE from 'three';
import { DESERT_LIFE, DESERT_VULTURE } from '../../src/real/desertLife';
import { readDesertMeshes, desertPlants, DESERT_CUT_OUT, DESERT_COLOR } from '../../src/real/desertProps';

const q = new URLSearchParams(location.search);
const W = +(q.get('w') || 1280), H = +(q.get('h') || 800);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, W / H, 0.1, 3000);
const base = '/marblemoose/desert/';
const load = (f: string, srgb = true) => new THREE.TextureLoader().loadAsync(base + f).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; });
const SUN_U = +(q.get('sunU') || 0.6001), LIFT = 4, ROWS = 0.68, GAIN = +(q.get('gain') || 1.6), EXPO = +(q.get('expo') || 1);
const horizon = new THREE.Color(q.get('horizon') || '#c9c3b8'), groundCol = new THREE.Color(q.get('ground') || '#b08a5a');
const sunAt = new THREE.Vector3(40, 34, 46);

function skyMat(mode: 'dome' | 'env') {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, turn: { value: Math.atan2(sunAt.z, sunAt.x) }, horizon: { value: horizon }, ground: { value: groundCol }, gain: { value: 1 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float turn; uniform vec3 horizon; uniform vec3 ground; uniform float gain; varying vec3 vDir;
      void main() { vec3 d = normalize(vDir); float el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, A = ${ROWS};
        float e = 1.0 - pow(1.0 - max(el, 0.0), ${LIFT.toFixed(1)}); float t = (-A + sqrt(A * A + 4.0 * (1.0 - A) * e)) / (2.0 * (1.0 - A));
        float u = fract((atan(d.z, d.x) - turn) / 6.2831853 + ${SUN_U}); vec3 col = texture2D(map, vec2(u, clamp(t, 0.002, 0.998))).rgb * ${EXPO.toFixed(3)};
        ${mode === 'dome' ? 'col = mix(horizon, col, smoothstep(0.0, 0.035, el));' : 'col = el >= 0.0 ? mix(horizon, col, smoothstep(0.0, 0.03, el)) : mix(horizon, ground, smoothstep(0.0, 0.12, -el));'}
        gl_FragColor = vec4(col * gain, 1.0);
        #include <colorspace_fragment>
      }`, side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

(async () => {
  const [sky, atlas, sand, buf] = await Promise.all([load(q.get('sky') || 'sky.webp'), load('props.webp'), load('sand.webp'), fetch(base + 'meshes.bin').then(r => r.arrayBuffer())]);
  sky.wrapS = THREE.RepeatWrapping; sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  sand.wrapS = sand.wrapT = THREE.RepeatWrapping; sand.repeat.set(16, 16);
  const env = skyMat('env'); env.uniforms.map.value = sky; env.uniforms.gain.value = GAIN;
  const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), env));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02).texture; scene.environmentIntensity = 0.35;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 48, 24), skyMat('dome')); (dome.material as THREE.ShaderMaterial).uniforms.map.value = sky; scene.add(dome);
  scene.fog = new THREE.Fog(horizon, 60, 400);
  const hemi = new THREE.HemisphereLight(0xfff1dc, 0xe2b27c, 0.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(new THREE.Color(q.get('sun') || '#fff0d8'), 2.3); sun.position.copy(sunAt); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -30; sc.right = sc.top = 30; sc.far = 200; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: sand, roughness: 1 }));
  sand.repeat.set(100, 100); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const plants = desertPlants(readDesertMeshes(buf));
  const order = ['saguaro', 'barrel', 'drybush', 'mesa', 'redrock', 'log'];
  order.forEach((k, i) => {
    const cut = DESERT_CUT_OUT.has(k);
    const mat = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: cut ? 0.85 : k === 'saguaro' || k === 'barrel' ? 0.6 : 0.9, alphaTest: cut ? 0.42 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide });
    const c = DESERT_COLOR[k]; if (c) mat.color.setRGB(c[0], c[1], c[2]);
    const g = plants[k]();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
    m.position.set((i - 2.5) * 4, 0, 0); scene.add(m);
    (window as any).tris = ((window as any).tris || '') + `${k} ${g.index!.count / 3}; `;
  });
  // The passers-by, in a row in front (z 6), and the vulture above them.
  const life = await load('life.webp');
  const lm = (cut: boolean) => new THREE.MeshStandardMaterial({ map: life, vertexColors: true, roughness: 0.8, alphaTest: cut ? 0.42 : 0, side: THREE.DoubleSide });
  const put = (g: THREE.BufferGeometry, cut: boolean, x: number, y: number, z: number, ry = 0.6, s = 1) => { const o = new THREE.Mesh(g, lm(cut)); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); o.castShadow = true; scene.add(o); return o; };
  put(DESERT_LIFE.tumbleweed.parts[0](), true, -3, 0.62, 6, 0.3);
  put(DESERT_LIFE.lizard.parts[0](), false, 0, 0, 6, 0.9);
  const tz = 3, tx = 3; put(DESERT_LIFE.tortoise.parts[0](), false, tx, 0.08, tz + 3, 0.6);
  const head = put(DESERT_LIFE.tortoise.parts[1](), false, 0, 0, 0); head.removeFromParent();
  const tort = new THREE.Group(); tort.position.set(tx, 0.08, tz + 3); tort.rotation.y = 0.6; scene.add(tort);
  head.position.set(0, 0.2, 0.55); head.rotation.y = 0; tort.add(head);
  for (const at of [[0.3, 0.18, 0.32], [-0.3, 0.18, 0.32], [0.3, 0.18, -0.32], [-0.3, 0.18, -0.32]]) { const l = new THREE.Mesh(DESERT_LIFE.tortoise.parts[2](), lm(false)); l.position.set(at[0], at[1], at[2]); tort.add(l); }
  const v = put(DESERT_VULTURE(), true, 1, q.get('cam') === 'bird' ? 1.6 : 4.6, 4, 0.4, 1.4); v.rotation.x = -0.35;
  (window as any).tris = ((window as any).tris || '') + ` life: tumble ${DESERT_LIFE.tumbleweed.parts[0]().index!.count / 3} lizard ${DESERT_LIFE.lizard.parts[0]().index!.count / 3} vulture ${DESERT_VULTURE().index!.count / 3}`;
  const near = q.get('cam') !== 'far';
  if (q.get('cam') === 'top') { const x = (+(q.get('i') || 0) - 2.5) * 4; cam.position.set(x + 1.5, 3.5, 3); cam.lookAt(x, 0.3, 0); } else if (q.get('cam') === 'bird') { cam.position.set(1.5, 0.3, 8); cam.lookAt(1, 1.6, 4); } else if (q.get('cam') === 'life') { cam.position.set(1.5, 2.2, 11.5); cam.lookAt(0.5, 0.9, 5.5); } else if (q.get('cam') === 'close') { const x = (+(q.get('i') || 0) - 2.5) * 4; cam.position.set(x + 2.5, 2.2, 5.5); cam.lookAt(x, 1.3, 0); } else if (q.get('cam') === 'low') { cam.position.set(2, 2.2, 18); cam.lookAt(0, 4.5, -10); } else if (near) { cam.position.set(4, 4.5, 16); cam.lookAt(0, 1.2, 0); } else { cam.position.set(-20, 26, 36); cam.lookAt(0, 0, 0); }
  renderer.render(scene, cam);
  (window as any).done = true;
})();
