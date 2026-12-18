"""
Builds the realistic Jupiter's files (public/jupiter/) from a public-domain NASA map. Build-time only: Python 3 with
numpy and Pillow (WebP support).

  python3 tools/jupiter/build.py      # downloads the source once into ~/.cache/marblemoose-jupiter, writes public/jupiter/

Source (checked against the SHA-256 in tools/jupiter/sources.sha256; licence record in docs/handoffs/JUPITER.md):
  - NASA/JPL/Space Science Institute, Cassini, "Jupiter Cylindrical Map" (PIA07782, December 2000), public domain (a
    work of NASA), from Wikimedia Commons (File:Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg, its 1920-pixel
    rendition). 360 degrees of longitude across, so it wraps left to right.

The game stands on the cloud tops, so the ground is cut from the map: square pieces made to tile (cut a little bigger, the
spare strip past each edge faded into the opposite edge), scaled up, and given fine made-up cloud grain
(several octaves of smooth noise) so they hold up close. Moons are painted (no photo needed at their size).

What is made (sizes in src/jupiterAssets.ts must match):
  zone.webp    1024  the cream, turbulent clouds of a zone (the ground's main cover)
  belt.webp    1024  the rusty brown of a belt (low ground, and steep sides): zone clouds coloured as the belts are
  ice.webp      512  the white-blue equatorial zone (high ground: the tallest cloud tops, ammonia ice)
  zone_n.webp   512  the zone's normal map (Best), from its brightness: brighter clouds stand higher
  oval.webp     512  the Great Red Spot, a disc fading to transparent at its rim (the storm oval prop)
  white.webp    256  a white oval, the same way (the small swirl prop)
  moons.webp  512x256  Io (left) and Europa (right), discs on transparent black
"""
import hashlib, os, sys, urllib.request
import numpy as np
from PIL import Image, ImageFilter

CACHE = os.environ.get('JUPITER_CACHE', os.path.expanduser('~/.cache/marblemoose-jupiter'))
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'jupiter')
UA = {'User-Agent': 'marblemoose-asset-build/1.0'}
SOURCES = {
    'map': 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1e/Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg/1920px-Jupiter_Cylindrical_Map_-_Dec_2000_PIA07782.jpg',
}
HASHES = os.path.join(HERE, 'sources.sha256')

def known():
    if not os.path.exists(HASHES): return {}
    return dict(l.split()[::-1] for l in open(HASHES).read().splitlines() if l.strip())

def fetch(name):
    url = SOURCES[name]
    p = os.path.join(CACHE, name + '1920.jpg')
    if not os.path.exists(p):
        os.makedirs(CACHE, exist_ok=True)
        print('fetch', url)
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r: open(p, 'wb').write(r.read())
    h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    want = known().get(name)
    if want and want != h: raise SystemExit(f'{name}: SHA-256 {h} does not match {HASHES}')
    if not want:
        with open(HASHES, 'a') as f: f.write(f'{h}  {name}\n')
    return p

def save(a, name, q=82, size=None, rgba=False):
    os.makedirs(OUT, exist_ok=True)
    im = Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8), 'RGBA' if rgba else 'RGB')
    if size: im = im.resize(size, Image.LANCZOS)
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', quality=q, method=6)
    print(f'{name}: {im.size[0]}x{im.size[1]}, {os.path.getsize(p)} bytes')

def crop(m, x, y, s):
    """A square piece of the map, wrapping left to right."""
    return np.take(m[y:y + s], np.arange(x, x + s) % m.shape[1], axis=1)

def seamless(m, x, y, s, o):
    """A square piece of side s made to tile: cut s + o across and down, then the o columns (rows) past its right
    (bottom) edge are faded into its first o columns (rows), so the right edge runs on into the left."""
    a = crop(m, x, y, s + o).copy()
    w = np.linspace(0, 1, o, endpoint=False)[None, :, None]
    a[:, :o] = a[:, :o] * w + a[:, s:s + o] * (1 - w)
    a = a[:, :s]
    w = w.transpose(1, 0, 2)
    a[:o] = a[:o] * w + a[s:s + o] * (1 - w)
    return a[:s]

def noise(n, seed, octaves=5, base=8):
    """Tiling smooth noise, -1..1: random grids scaled up with wrap, summed over octaves."""
    rng = np.random.default_rng(seed); out = np.zeros((n, n), np.float32); amp = 1; tot = 0
    for o in range(octaves):
        g = base * 2 ** o
        r = rng.standard_normal((g, g)).astype(np.float32)
        r = np.tile(r, (3, 3))
        im = Image.fromarray(r).resize((3 * n, 3 * n), Image.BICUBIC)
        out += np.asarray(im)[n:2 * n, n:2 * n] * amp; tot += amp; amp *= 0.55
    out /= tot
    return out / (np.abs(out).max() + 1e-6)

def tile(m, x, y, s, n, seed, grain=0.07, warm=(1, 1, 1), lift=0.0, contrast=1.0, sat=1.0):
    a = seamless(m, x, y, s, max(8, s // 4))
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC), np.float32) / 255
    mean = a.mean((0, 1))
    a = (a - mean) * contrast + mean + lift
    lum = a.mean(-1, keepdims=True)
    a = lum + (a - lum) * sat                # the map is a little washed out; seen close the colours are stronger
    g = noise(n, seed)
    a = a * (1 + grain * g[..., None]) * np.array(warm, np.float32)
    return np.clip(a, 0, 1)

def normal(a, strength):
    h = a.mean(-1)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    v = np.stack([-dx, dy, nz], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5

def disc(n, color_at, rim=0.92):
    y, x = np.mgrid[0:n, 0:n] + 0.5
    u, v = (x / n) * 2 - 1, (y / n) * 2 - 1
    r = np.hypot(u, v)
    rgb = color_at(u, v, r)
    alpha = np.clip((1 - r) * n / 3, 0, 1)
    shade = np.sqrt(np.clip(1 - r * r, 0, 1)) ** 0.35        # a little limb darkening
    return np.concatenate([rgb * shade[..., None], alpha[..., None]], -1)

def main():
    m = np.asarray(Image.open(fetch('map')).convert('RGB'), np.float32) / 255     # 1920 x 960
    # Zone: the turbulent cream north temperate region; belt: the north equatorial belt; ice: the equatorial zone.
    zone = tile(m, 1010, 132, 150, 1024, 1, grain=0.09, lift=0.08, sat=1.9, contrast=1.15)
    save(zone, 'zone.webp')
    # The belts are too narrow on the map to cut a sharp tile from, so the belt is the zone's own clouds turned rusty
    # brown (the belts' colour on the map), a little darker and more contrasty, from a different corner of the map.
    b = tile(m, 1500, 140, 150, 1024, 2, grain=0.1, contrast=1.35)
    lum = b.mean(-1, keepdims=True)
    belt = np.clip(lum * np.array([1.32, 0.86, 0.6], np.float32) * 0.95 + (b - lum) * 0.5, 0, 1)
    save(belt, 'belt.webp')
    ice = tile(m, 1150, 448, 64, 512, 3, grain=0.06, lift=0.04)
    save(ice, 'ice.webp')
    save(normal(np.asarray(Image.fromarray((zone * 255).astype(np.uint8)).resize((512, 512)), np.float32) / 255, 6.0), 'zone_n.webp', q=88)

    # The Great Red Spot: a square around it, the corners fading out.
    g = m[512:652, 618:778]                                                       # 160 x 140 around the spot
    g = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).resize((512, 512), Image.BICUBIC), np.float32) / 255
    y, x = np.mgrid[0:512, 0:512] + 0.5
    r = np.hypot((x - 256) / 256, (y - 256) / 256)
    a = np.clip((1 - r) / 0.25, 0, 1) ** 1.5
    save(np.concatenate([g, a[..., None]], -1), 'oval.webp', q=85, rgba=True)

    # A white oval (the long-lived white storms of the south temperate belt): the same way, smaller.
    w = m[652:700, 436:488]
    w = np.asarray(Image.fromarray((w * 255).astype(np.uint8)).resize((256, 256), Image.BICUBIC), np.float32) / 255
    lum = w.mean(-1, keepdims=True)
    w = np.clip(lum + (w - lum) * 0.4 + 0.08, 0, 1) * np.array([1.04, 1.0, 0.95], np.float32)    # whiter, warmer: reads as cloud, not water
    y, x = np.mgrid[0:256, 0:256] + 0.5
    r = np.hypot((x - 128) / 128, (y - 128) / 128)
    save(np.concatenate([w, (np.clip((1 - r) / 0.35, 0, 1) ** 1.5)[..., None]], -1), 'white.webp', q=85, rgba=True)

    # Moons, painted: Io sulphur yellow with orange and dark volcanic spots; Europa cream ice crossed by brown lines.
    rng = np.random.default_rng(7)
    def io(u, v, r):
        c = np.zeros(u.shape + (3,), np.float32) + np.array([0.86, 0.78, 0.42])
        for _ in range(40):
            cx, cy, s = rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(0.03, 0.14)
            k = np.exp(-((u - cx) ** 2 + (v - cy) ** 2) / (2 * s * s))[..., None]
            col = np.array([[0.75, 0.42, 0.18], [0.25, 0.18, 0.12], [0.95, 0.92, 0.7], [0.7, 0.55, 0.25]][rng.integers(4)])
            c = c * (1 - k * 0.8) + col * k * 0.8
        return c
    def europa(u, v, r):
        c = np.zeros(u.shape + (3,), np.float32) + np.array([0.86, 0.82, 0.74])
        for _ in range(26):
            a, b = rng.uniform(0, np.pi), rng.uniform(-0.9, 0.9)
            d = np.abs(u * np.sin(a) - v * np.cos(a) - b + 0.15 * np.sin(u * 5 + rng.uniform(0, 6)))
            k = np.exp(-(d / rng.uniform(0.006, 0.02)) ** 2)[..., None] * rng.uniform(0.3, 0.8)
            c = c * (1 - k) + np.array([0.55, 0.38, 0.25]) * k
        return c
    moons = np.concatenate([disc(256, io), disc(256, europa)], 1)
    save(moons, 'moons.webp', q=85, rgba=True)

if __name__ == '__main__':
    main()
