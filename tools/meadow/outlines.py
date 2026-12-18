"""
Measures the outline of each foliage picture in the props atlas (public/meadow/props.webp): a convex polygon of at most
8 corners round every pixel the alpha test keeps, 5 pixels out, clipped to its square. Prints them as OUTLINES' table in
src/plants3d.ts (corners from the square's top left, 0 to 1). Run again whenever the atlas changes:

  python3 tools/meadow/outlines.py            # needs numpy and Pillow

The squares must match ATLAS in src/meadowAssets.ts. Each polygon is the pixels' convex hull with corners taken off one
at a time where that adds the least area (the two neighboring edges extended to meet), never cutting into the hull.
"""
import os
import numpy as np
from PIL import Image

ATLAS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'meadow', 'props.webp')
CELLS = {'leaves0': (256, 0, 256, 256), 'leaves1': (512, 0, 256, 256), 'leaves2': (768, 0, 256, 256), 'leaves3': (256, 256, 256, 256),
         'fir0': (512, 256, 256, 256), 'fir1': (768, 256, 256, 256), 'bush': (256, 512, 256, 256), 'tuft': (512, 512, 256, 256),
         'flowers0': (768, 512, 128, 256), 'flowers1': (896, 512, 128, 256)}
MARGIN = 5          # pixels: the small mipmaps blur the cut-out edge outward
KEEP = 100          # alpha (0 to 255) at or above which a pixel counts as kept (the material cuts at 0.42, about 107)
CORNERS = 6         # corners to reduce to before clipping to the square (clipping can add two)


def hull(pts):
    pts = sorted(set(pts))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def area(P):
    return 0.5 * abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))))


def meet(a, b, c, d):
    """Where line a-b meets line c-d, or None if they are parallel."""
    den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0])
    if abs(den) < 1e-9: return None
    t = ((a[0] - c[0]) * (c[1] - d[1]) - (a[1] - c[1]) * (c[0] - d[0])) / den
    return (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))


def inside(P, q):
    sign = 0
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        c = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])
        if abs(c) < 1e-6: continue
        s = 1 if c > 0 else -1
        if sign == 0: sign = s
        elif s != sign: return False
    return True


def reduce(P, k):
    P, H = list(P), list(P)
    while len(P) > k:
        best, n = None, len(P)
        for i in range(n):
            a, b, c, d = P[(i - 2) % n], P[(i - 1) % n], P[(i + 1) % n], P[(i + 2) % n]
            q = meet(a, b, d, c)
            if q is None: continue
            if (q[0] - b[0]) * (b[0] - a[0]) + (q[1] - b[1]) * (b[1] - a[1]) < 0: continue
            if (q[0] - c[0]) * (c[0] - d[0]) + (q[1] - c[1]) * (c[1] - d[1]) < 0: continue
            R = [q if j == (i - 1) % n else P[j] for j in range(n) if j not in (i % n, (i + 1) % n)]
            if not all(inside(R, h) for h in H): continue
            if best is None or area(R) < best[0]: best = (area(R), R)
        if best is None: break
        P = best[1]
    return P


def clip(P, axis, val, keep_less):
    out = []
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        ina, inb = (a[axis] <= val) == keep_less or a[axis] == val, (b[axis] <= val) == keep_less or b[axis] == val
        if ina: out.append(a)
        if ina != inb:
            t = (val - a[axis]) / (b[axis] - a[axis])
            out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
    res = []
    for p in out:
        if not res or abs(p[0] - res[-1][0]) + abs(p[1] - res[-1][1]) > 1e-6: res.append(p)
    if len(res) > 1 and abs(res[0][0] - res[-1][0]) + abs(res[0][1] - res[-1][1]) < 1e-6: res.pop()
    return res


def main():
    alpha = np.array(Image.open(ATLAS).convert('RGBA'))[:, :, 3]
    for name, (x, y, w, h) in CELLS.items():
        kept = alpha[y:y + h, x:x + w] >= KEEP
        ys, xs = np.nonzero(kept)
        pts = {(px + dx, py + dy) for px, py in zip(xs.tolist(), ys.tolist()) for dx in (-MARGIN, MARGIN + 1) for dy in (-MARGIN, MARGIN + 1)}
        P = reduce(hull(list(pts)), CORNERS)
        P = clip(clip(clip(clip(P, 0, 0, False), 0, w, True), 1, 0, False), 1, h, True)
        print(f"  {name}: [{', '.join(f'[{px / w:.3g}, {py / h:.3g}]' for px, py in P)}],   // {len(P)} corners, {area(P) / (w * h):.2f} of the square, {kept.sum() / area(P):.2f} kept")


if __name__ == '__main__':
    main()
