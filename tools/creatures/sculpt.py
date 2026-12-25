"""
Sculpts the giant creatures' bodies (docs/handoffs/CREATURES.md). A body is a list of simple solids (ellipsoids, tapered
limbs, boxes), each on a bone, melted together into one smooth skin (a signed distance field with smooth unions), cut into
triangles, thinned, painted by a function, shaded with baked ambient shade, and weighted to its bones. Everything here is
our own shapes: no downloaded models. bake.py runs it and writes public/creatures/<name>.bin for src/creatures/model.ts.
Forward is +x, up is +y, the creature's right is +z. Needs numpy, scikit-image and fast-simplification.
"""
import json, struct
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

F = np.float32

def rot(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]); Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]); Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)

def _h(ix, iy, iz):
    n = (ix.astype(np.uint32) * np.uint32(374761393) + iy.astype(np.uint32) * np.uint32(668265263) + iz.astype(np.uint32) * np.uint32(2147483647 - 1274126177))
    n = (n ^ (n >> np.uint32(13))) * np.uint32(1274126177)
    return ((n ^ (n >> np.uint32(16))) & np.uint32(0xffff)).astype(F) / 65535

def noise(p, f=1.0, seed=0):
    """Smooth value noise, 0..1."""
    q = p * f + 137.31 + seed * 17.7
    i = np.floor(q).astype(np.int64); t = (q - i).astype(F); t = t * t * (3 - 2 * t)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[..., 0] if dx else 1 - t[..., 0]) * (t[..., 1] if dy else 1 - t[..., 1]) * (t[..., 2] if dz else 1 - t[..., 2])
                out = out + w * _h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)
    return out

def fbm(p, f=1.0, oct=4, seed=0):
    s, a, t = 0, 0.5, 0
    for k in range(oct):
        s = s + a * noise(p, f * 2 ** k, seed + k); t += a; a *= 0.5
    return s / t

def worley(p, f=1.0, seed=0):
    """(distance to the nearest cell point, to the second nearest, the cell's own random number)."""
    q = p * f + 91.7 + seed * 13.1
    i = np.floor(q).astype(np.int64); t = (q - i).astype(F)
    d1 = np.full(p.shape[:-1], 9, F); d2 = d1.copy(); cid = np.zeros_like(d1)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                a, b, c = i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz
                ox, oy, oz = _h(a, b, c), _h(a + 57, b + 113, c + 7), _h(a + 11, b + 41, c + 211)
                d = np.sqrt((dx + ox - t[..., 0]) ** 2 + (dy + oy - t[..., 1]) ** 2 + (dz + oz - t[..., 2]) ** 2)
                near = d < d1
                d2 = np.where(near, d1, np.minimum(d2, d)); cid = np.where(near, ox, cid); d1 = np.where(near, d, d1)
    return d1, d2, cid

def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def mix(a, b, k):
    return np.asarray(a, F) * (1 - k[..., None]) + np.asarray(b, F) * k[..., None]

def hexc(h):
    return np.array([(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255], F)


class Model:
    def __init__(self, name, k=0.5, soft=0.25):
        self.name, self.k, self.soft = name, k, soft
        self.bones, self.prims, self.cuts, self.marks = [], [], [], {}
        self.displace = None      # f(p, d) -> added to the distance
        self.paint = None         # f(info) -> (n, 4): sRGB 0..1 and the free channel
        self.flow = None          # f(p, bone weights) -> (n, 3): which way its fur lies
        self.dim = 0.65           # how much the baked shade darkens it
        self.coats = {}           # name -> paint: other colors for the same body, each saved as <name of file>-<coat>.bin
        self.fine = None          # (middle, radius, how many times finer): a place the thinning goes easy on (a face)

    def bone(self, name, parent, at):
        self.bones.append((name, parent, tuple(map(float, at))))
    def index(self, name): return [b[0] for b in self.bones].index(name)
    def mark(self, name, bone, at, r=0.0):
        """A place on a bone the game needs (an eye, the mouth), with a size."""
        self.marks[name] = dict(bone=bone, at=list(map(float, at)), r=float(r))

    def _add(self, f, lo, hi, bone, k, tag, cut):
        (self.cuts if cut else self.prims).append(dict(f=f, lo=np.asarray(lo, F), hi=np.asarray(hi, F), bone=bone, k=self.k if k is None else k, tag=tag))

    def ell(self, bone, c, r, turn=(0, 0, 0), k=None, tag=0, cut=False):
        c = np.asarray(c, F); r = np.asarray(r if np.ndim(r) else (r, r, r), F); M = rot(*turn)
        def f(p):
            q = (p - c) @ M; a = np.linalg.norm(q / r, axis=-1); b = np.linalg.norm(q / (r * r), axis=-1)
            return a * (a - 1) / np.maximum(b, 1e-6)
        m = float(r.max()); self._add(f, c - m, c + m, bone, k, tag, cut)

    def limb(self, bone, a, b, ra, rb, k=None, tag=0, cut=False, flat=None):
        """A tapered round limb. flat=(axis, factor): squashed along a world axis."""
        a = np.asarray(a, F); b = np.asarray(b, F); s = np.ones(3, F)
        if flat: s[flat[0]] = 1 / flat[1]
        A, B = a * s, b * s; ba = B - A; L = float(ba @ ba) or 1e-6
        def f(p):
            q = p * s - A; h = np.clip(q @ ba / L, 0, 1)
            return (np.linalg.norm(q - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)) * (flat[1] if flat else 1)
        m = max(ra, rb); self._add(f, np.minimum(a, b) - m, np.maximum(a, b) + m, bone, k, tag, cut)

    def box(self, bone, c, half, r=0.2, turn=(0, 0, 0), k=None, tag=0, cut=False):
        c = np.asarray(c, F); h = np.asarray(half, F) - r; M = rot(*turn)
        def f(p):
            q = np.abs((p - c) @ M) - h
            return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
        m = float(np.linalg.norm(half)); self._add(f, c - m, c + m, bone, k, tag, cut)

    def spike(self, bone, a, b, r, sides=6, k=None, tag=0, twist=0.0):
        """A crystal: a sharp many-sided point from a to b."""
        a = np.asarray(a, F); b = np.asarray(b, F); L = float(np.linalg.norm(b - a)); y = (b - a) / L
        x = np.cross(y, [0.3, 0.1, 0.95]); x /= np.linalg.norm(x); z = np.cross(x, y); M = np.stack([x, y, z], 1).astype(F)
        slope = r / L; cs = 1 / np.sqrt(1 + slope * slope)
        def f(p):
            q = (p - a) @ M; e = np.full(q.shape[:-1], -9, F)
            for i in range(sides):
                t = twist + 2 * np.pi * i / sides; e = np.maximum(e, q[..., 0] * np.cos(t) + q[..., 2] * np.sin(t))
            return np.maximum((e - r * (1 - q[..., 1] / L)) * cs, -q[..., 1] - r * 0.6)
        self._add(f, np.minimum(a, b) - r, np.maximum(a, b) + r, bone, k, tag, False)

    # ---- the field ----
    def dist(self, p):
        d = None
        for pr in self.prims:
            e = pr['f'](p).astype(F)
            if d is None: d = e; continue
            k = max(pr['k'], 1e-3); h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.minimum(d, e) - h * h * k * 0.25
        for pr in self.cuts:
            e = -pr['f'](p).astype(F); k = max(pr['k'], 1e-3); h = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + h * h * k * 0.25
        if self.displace is not None: d = d + self.displace(p, d)
        return d

    def mesh(self, cell, tris, pad=1.0):
        lo = np.min([q['lo'] for q in self.prims], 0) - pad; hi = np.max([q['hi'] for q in self.prims], 0) + pad
        n = np.ceil((hi - lo) / cell).astype(int) + 1; B = 24
        vol = np.full(n, 1.0, F)
        # Only blocks the surface may pass through are worked out finely.
        for x in range(0, n[0], B):
            for y in range(0, n[1], B):
                for z in range(0, n[2], B):
                    e = np.minimum([x + B, y + B, z + B], n); c = lo + (np.array([x, y, z]) + e) / 2 * cell
                    half = np.linalg.norm(e - np.array([x, y, z])) / 2 * cell + pad * 0.6
                    dc = float(self.dist(c[None].astype(F))[0])
                    if abs(dc) > half * 1.7: vol[x:e[0], y:e[1], z:e[2]] = np.sign(dc); continue
                    g = np.stack(np.meshgrid(*[np.arange(a, b) for a, b in zip((x, y, z), e)], indexing='ij'), -1).astype(F) * cell + lo.astype(F)
                    vol[x:e[0], y:e[1], z:e[2]] = self.dist(g)
        v, f, _, _ = marching_cubes(vol, 0.0, spacing=(cell,) * 3)
        v = (v + lo).astype(F)
        # Loose crumbs are dropped: only the largest joined part stays, and any part over 2% of it.
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        nc, lab = connected_components(coo_matrix((np.ones(len(f)), (f[:, 0], f[:, 1])), shape=(len(v),) * 2) + coo_matrix((np.ones(len(f)), (f[:, 1], f[:, 2])), shape=(len(v),) * 2), directed=False)
        size = np.bincount(lab, minlength=nc); f = f[(size[lab] > 0.004 * size.max())[f[:, 0]]]
        if self.fine:                                                 # swollen round its middle while it is thinned, then put back
            c, R, k = np.asarray(self.fine[0], F), *self.fine[1:]; r0 = np.linspace(0, 200, 4000); r1 = np.concatenate([[0], np.cumsum(1 + (k - 1) * (1 - step(R, R * 1.7, r0[1:])))]) * (r0[1] - r0[0])
            def warp(q, a, b): r = np.linalg.norm(q - c, axis=-1, keepdims=True); return (c + (q - c) * (np.interp(r, a, b) / np.maximum(r, 1e-6))).astype(F)
            v = warp(v, r0, r1)
        for agg in (3, 6, 9):                                         # gently first; harder only if it stops short
            if len(f) > tris * 1.05: v, f = fast_simplification.simplify(v, f.astype(np.int32), target_reduction=1 - tris / len(f), agg=agg)
        if self.fine: v = warp(np.asarray(v, F), r1, r0)
        used = np.unique(f); re = np.full(len(v), -1); re[used] = np.arange(len(used)); return v[used].astype(F), re[f]

    def normals(self, p, h=0.04):
        g = np.stack([self.dist(p + np.eye(3, dtype=F)[i] * h) - self.dist(p - np.eye(3, dtype=F)[i] * h) for i in range(3)], -1)
        return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-6)

    def shade(self, p, n, reach):
        """Ambient shade: how open the space is in front of the skin (1 open, 0 closed in)."""
        o = 0; t = 0
        for i, w in ((1, 1.0), (2, 0.8), (3, 0.6), (4, 0.45), (5, 0.35)):
            s = reach * i / 5; o = o + w * np.clip(self.dist(p + n * s) / s, 0, 1); t += w
        return np.clip(o / t, 0, 1)

    def weights(self, p):
        ds = np.stack([pr['f'](p) for pr in self.prims], -1); nb = max(4, len(self.bones)); W = np.zeros((len(p), nb), F)
        e = np.exp(-(ds - ds.min(-1, keepdims=True)) / self.soft)
        for i, pr in enumerate(self.prims): W[:, self.index(pr['bone'])] += e[:, i]
        self._ds = ds
        top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w[w < 0.02 * w[:, :1]] = 0; w /= w.sum(1, keepdims=True)
        return top, w

    def bake(self, path, cell, tris, reach=1.0, scale=1.0, verbose=True):
        v, f = self.mesh(cell, tris); n = self.normals(v); ao = self.shade(v, n, reach); ji, jw = self.weights(v)
        tag = np.array([pr['tag'] for pr in self.prims])[self._ds.argmin(1)]
        cutd = np.stack([np.abs(c['f'](v)) for c in self.cuts], -1) if self.cuts else np.full((len(v), 1), 9)
        ctag = np.where(cutd.min(1) < cell * 0.9, np.array([c['tag'] for c in self.cuts] or [0])[cutd.argmin(1)], 0)
        info = dict(p=v, n=n, ao=ao, tag=tag, cut=ctag, ds=self._ds, m=self)
        def painted(f): c = np.clip(f(info), 0, 1); c[:, :3] *= (1 - self.dim * (1 - ao))[:, None]; return c
        col = painted(self.paint); coats = {k: painted(f) for k, f in self.coats.items()}; flow = None
        if self.flow is not None:
            W = np.zeros((len(v), len(self.bones)), F); np.put_along_axis(W, ji, jw, 1); g = self.flow(v, W); g = g - n * (g * n).sum(-1, keepdims=True); flow = g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-4)
        v = v * scale; lo, hi = v.min(0), v.max(0); q = np.round((v - lo) / (hi - lo) * 65535).astype('<u2')
        wide = len(v) > 65535
        jq = np.round(jw * 255).astype(int); jq[:, 0] += 255 - jq.sum(1)
        parts = [q.tobytes() + b'\0' * (-(len(q) * 6) % 4), np.c_[np.round(n * 127), np.zeros(len(n))].astype('i1').tobytes(), np.round(col * 255).astype('u1').tobytes(),
                 ji.astype('u1').tobytes(), jq.astype('u1').tobytes(), f.astype('<u4' if wide else '<u2').tobytes()]
        if flow is not None: parts[-1] += b'\0' * (-len(parts[-1]) % 4); parts.append(np.c_[np.round(flow * 127), np.zeros(len(n))].astype('i1').tobytes())
        head = json.dumps(dict(verts=len(v), tris=len(f), wide=bool(wide), **(dict(flow=True) if flow is not None else {}), lo=lo.tolist(), hi=hi.tolist(),
            bones=[[b, p, [round(c * scale, 4) for c in a]] for b, p, a in self.bones],
            marks={k: dict(bone=m['bone'], at=[round(c * scale, 4) for c in m['at']], r=round(m['r'] * scale, 4)) for k, m in self.marks.items()}), separators=(',', ':')).encode()
        head += b' ' * (-len(head) % 4)
        with open(path, 'wb') as o: o.write(struct.pack('<4sI', b'CRT1', len(head)) + head + b''.join(parts))
        for k, c in coats.items():
            with open(path[:-4] + '-' + k + '.bin', 'wb') as o: o.write(np.round(c * 255).astype('u1').tobytes())
        if verbose: print(self.name, len(v), 'verts', len(f), 'tris', sum(map(len, parts)) // 1024, 'KB')
        return v, f, n, col
