// Makes public/desert/meshes.bin: Poly Haven's scanned Namaqualand boulders and a dead tree trunk (CC0), each cut down
// to a few hundred triangles (meshoptimizer, keeping the texture seams), set on the ground (lowest point at 0, centered
// across), with texture coordinates moved into the props atlas (layout.json; the photos are put there by build.py).
// Build-time only:
//
//   npm i --no-save meshoptimizer && node tools/desert/meshes.mjs
//
// Sources are fetched into the same cache as build.py (~/.cache/marblemoose-meadow) and checked against the mirror's
// SHA-256. File format (little-endian), read by src/real/desertProps.ts: for each mesh in MESHES order, uint32 vertex
// count, uint32 index count, then float32 x y z per vertex, int8 normal x y z (+1 pad) per vertex, uint16 u v per
// vertex (0 to 65535 across the atlas), uint16 indices (padded to 4 bytes).
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { MeshoptSimplifier as S } from 'meshoptimizer';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const L = JSON.parse(fs.readFileSync(path.join(HERE, 'layout.json')));
const CACHE = process.env.MEADOW_CACHE || path.join(os.homedir(), '.cache', 'marblemoose-meadow');
const MIRROR = 'https://raw.githubusercontent.com/zuujis-cc0';
const REPO3 = 'polyhaven-models-nature-3', REPO1 = 'polyhaven-models-nature';

/** name: [repository, model, atlas rect, triangles]. Order is the file's order (DESERT_MESHES in src/real/desertProps.ts). */
export const MESHES = [
  ['boulderA', REPO3, 'namaqualand_boulder_03', 'boulderA', 360],
  ['boulderB', REPO3, 'namaqualand_boulder_04', 'boulderB', 260],
  ['boulderC', REPO3, 'namaqualand_boulder_06', 'boulderC', 220],
  ['boulderD', REPO3, 'namaqualand_boulder_02', 'boulderD', 200],
  ['log', REPO1, 'dead_tree_trunk', 'log', 240],
];

async function fetchChecked(repo, file) {
  const mp = path.join(CACHE, repo + '.MANIFEST.tsv');
  if (!fs.existsSync(mp)) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(mp, Buffer.from(await (await fetch(`${MIRROR}/${repo}/main/MANIFEST.tsv`)).arrayBuffer())); }
  const want = fs.readFileSync(mp, 'utf8').split('\n').map(l => l.split('\t')).find(r => r[0] === file)?.[2];
  if (!want) throw new Error(`${file} is not in ${repo}/MANIFEST.tsv`);
  const p = path.join(CACHE, repo, file);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(path.dirname(p), { recursive: true }); console.log('fetch', repo, file);
    fs.writeFileSync(p, Buffer.from(await (await fetch(`${MIRROR}/${repo}/main/${file}`)).arrayBuffer()));
  }
  const buf = fs.readFileSync(p);
  if (crypto.createHash('sha256').update(buf).digest('hex') !== want) throw new Error(`${file}: SHA-256 does not match the manifest`);
  return buf;
}

async function load(repo, model) {
  const j = JSON.parse(await fetchChecked(repo, `${model}/1k/${model}_1k.gltf`));
  const bin = await fetchChecked(repo, `${model}/1k/${j.buffers[0].uri}`);
  const acc = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { VEC3: 3, VEC2: 2, SCALAR: 1 }[a.type];
    const C = a.componentType === 5126 ? Float32Array : a.componentType === 5125 ? Uint32Array : Uint16Array;
    const off = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
    return new C(bin.buffer.slice(off, off + a.count * n * C.BYTES_PER_ELEMENT));
  };
  // Every primitive of every mesh, merged (a model is usually one).
  const P = [], N = [], U = [], I = [];
  for (const m of j.meshes) for (const p of m.primitives) {
    const base = P.length / 3;
    for (const x of acc(p.attributes.POSITION)) P.push(x);
    for (const x of acc(p.attributes.NORMAL)) N.push(x);
    for (const x of acc(p.attributes.TEXCOORD_0)) U.push(x);
    for (const k of acc(p.indices)) I.push(k + base);
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), I: Uint32Array.from(I) };
}

await S.ready;
const parts = [];
for (const [name, repo, model, rectName, tris] of MESHES) {
  const { P, N, U, I } = await load(repo, model);
  const nv = P.length / 3, attrs = new Float32Array(nv * 2);
  for (let i = 0; i < nv * 2; i++) attrs[i] = U[i];
  const [idx, err] = S.simplifyWithAttributes(I, P, 3, attrs, 2, [0.5, 0.5], null, tris * 3, 0.3, []);
  // Only the vertices kept, renumbered.
  const map = new Map(), keep = [];
  for (const k of idx) if (!map.has(k)) { map.set(k, keep.length); keep.push(k); }
  let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const k of keep) for (let a = 0; a < 3; a++) { min[a] = Math.min(min[a], P[3 * k + a]); max[a] = Math.max(max[a], P[3 * k + a]); }
  const c = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const [rx, ry, rw, rh] = L[rectName], A = L.size;
  const pos = new Float32Array(keep.length * 3), nor = new Int8Array(keep.length * 4), uv = new Uint16Array(keep.length * 2);
  keep.forEach((k, i) => {
    for (let a = 0; a < 3; a++) { pos[3 * i + a] = P[3 * k + a] - c[a]; nor[4 * i + a] = Math.round(Math.max(-1, Math.min(1, N[3 * k + a])) * 127); }
    // glTF's v runs down the picture, as the atlas's y does; three.js flips pictures, so v = 1 - y / A there.
    const u = Math.min(1, Math.max(0, U[2 * k])), v = Math.min(1, Math.max(0, U[2 * k + 1]));
    const ax = (rx + 1 + u * (rw - 2)) / A, ay = (ry + 1 + v * (rh - 2)) / A;
    uv[2 * i] = Math.round(ax * 65535); uv[2 * i + 1] = Math.round((1 - ay) * 65535);
  });
  const ind = new Uint16Array(idx.length + (idx.length % 2)); idx.forEach((k, i) => { ind[i] = map.get(k); });
  console.log(`${name}: ${I.length / 3} -> ${idx.length / 3} triangles, ${keep.length} vertices, error ${err.toFixed(4)}, size ${(max[0] - min[0]).toFixed(2)} x ${(max[1] - min[1]).toFixed(2)} x ${(max[2] - min[2]).toFixed(2)}`);
  const head = new Uint32Array([keep.length, idx.length]);
  parts.push(Buffer.from(head.buffer), Buffer.from(pos.buffer), Buffer.from(nor.buffer), Buffer.from(uv.buffer), Buffer.from(ind.buffer));
}
const out = path.join(HERE, '..', '..', 'public', 'desert', 'meshes.bin');
fs.writeFileSync(out, Buffer.concat(parts));
console.log('meshes.bin', fs.statSync(out).size, 'bytes');
