/**
 * Dev page for the rare dancing creatures (not part of the game build): /marblemoose/tools/dev/dance/?c=bigfoot&d=floss
 * Params: c creature (or "all": a line-up), d dance (floss, runningman, elaine, carlton, prisiadka, thriller, wave, sign,
 * walk, stand), b fixed beat (else it plays), cam: front | side | three | close, text: sign text.
 * window.at(beat) poses everything at a beat and draws one frame (for screenshots).
 */
import * as THREE from 'three';
import { DancerView, CREATURES } from '../../../src/dancer3d';
import { DANCES, wave, holdSign, walk, standing, type DanceId, N } from '../../../src/core/dances';

const q = new URLSearchParams(location.search);
const ids = q.get('c') === 'all' || !q.get('c') ? Object.keys(CREATURES) : q.get('c')!.split(',');
const move = q.get('d') ?? 'floss';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3e6);
scene.add(new THREE.HemisphereLight(0xdfefff, 0x6a7a4a, 1.6));
const sun = new THREE.DirectionalLight(0xfff2dd, 2.6); sun.position.set(4, 8, 6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x7fae5a, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const views = ids.map((id, i) => {
  const v = new DancerView(); v.show(id); scene.add(v.group);
  const x = (i - (ids.length - 1) / 2) * 2.4;
  v.place(x, 0, 0, 0, 1);
  return v;
});
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 200);
const cam = q.get('cam') ?? 'three', far = ids.length > 1 ? 13 : (views[0].build?.h ?? 2) * 2.3, H = ids.length > 1 ? 1.4 : (views[0].build?.h ?? 2) * 0.55;
const look = new THREE.Vector3(0, H, 0);
if (cam === 'front') camera.position.set(0, H + 0.3, far);
else if (cam === 'side') camera.position.set(far, H + 0.3, 0);
else if (cam === 'close') { const h = views[0].build!.h; look.set(0, h * 0.85, 0); camera.position.set(0.2, h * 0.9, h * 0.9); }
else if (cam === 'back') camera.position.set(-far * 0.4, H + 0.8, -far * 0.9);
else camera.position.set(far * 0.55, H + 1.2, far * 0.85);
camera.lookAt(look);
const p = new Float32Array(N);
if (q.get('text')) views.forEach((v, i) => v.sign(q.get('text')!, i + 1));
function at(beat: number) {
  views.forEach(v => {
    const t = beat * 60 / 110;
    if (move === 'wave') wave(t, p);
    else if (move === 'sign') { holdSign(t, p, v.build?.signRaise); v.sign(q.get('text') ?? 'HELP I\'M TRAPPED IN THIS GAME', 3); }
    else if (move === 'walk') walk(beat * 0.5, 1, p);
    else if (move === 'stand') p.set(standing());
    else DANCES[move as DanceId].at(beat, p);
    v.pose(p);
  });
  renderer.render(scene, camera);
}
(window as any).at = at;
(window as any).views = views;
const fixed = q.get('b');
if (fixed !== null) at(Number(fixed));
else {
  const t0 = performance.now();
  const bpm = (DANCES as any)[move]?.bpm ?? 110;
  const loop = () => { at((performance.now() - t0) / 1000 * bpm / 60); requestAnimationFrame(loop); };
  loop();
}
