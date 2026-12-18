"""
Builds the realistic Moon's files (public/moon/) from public-domain and CC0 sources. Build-time only: Python 3 with numpy
and Pillow (WebP support).

  python3 tools/moon/build.py            # downloads the sources once into ~/.cache/marblemoose-moon, writes public/moon/

Sources (each checked against the SHA-256 written here; record of licences in docs/handoffs/MOON.md):
  - ambientCG (docs.ambientcg.com/license, CC0), through the zuujis-cc0 GitHub mirror: Ground091 (fine sandy ground, made
    grey: the regolith), Rock016 (grey rock), Ground002 (fine gravel, made grey: rubble).
  - NASA, Apollo 17 crew, "The Blue Marble" (AS17-148-22727, 1972), public domain (a work of NASA), from Wikimedia Commons
    (File:The_Earth_seen_from_Apollo_17.jpg, its 960-pixel rendition).
  - The Yale Bright Star Catalogue, 5th revised edition (Hoffleit and Warren, 1991; NASA ADC / CDS catalogue V/50), in
    the JSON form of github.com/brettonw/YaleBrightStarCatalog (bsc5-short.json): star positions, magnitudes and colour
    temperatures, which are facts, not a creative work.

What is made (sizes in src/moonAssets.ts must match):
  regolith.webp   1024  the grey ground, with small craters baked in (brighter rims and ejecta, as fresh lunar craters have)
  regolith_n.webp  512  its normal map (Best), the photo's own bumps plus the small craters' bowls and rims
  rock.webp       1024  grey rock, for slopes and the boulders
  rock_n.webp      512  its normal map (Best)
  rubble.webp      512  fine grey gravel (the ground's fourth photo, low down)
  kit.webp     768x512  the props' and passers-by's surfaces: gold foil, dark foil, alien skin; grey panels, white paint, wire mesh (KIT in src/moonAssets.ts)
  earth.webp       512  the Earth, a disc on transparent black
  stars.bin             the stars to magnitude 6.5: per star 2 x uint16 (right ascension, declination), 1 byte
                        magnitude, 1 byte colour temperature (see src/moonAssets.ts, STARS)
"""
import hashlib, io, json, math, os, re, struct, sys, urllib.request
import numpy as np
from PIL import Image

CACHE = os.environ.get('MOON_CACHE', os.path.expanduser('~/.cache/marblemoose-moon'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'moon')
MIRROR = 'https://raw.githubusercontent.com/zuujis-cc0'
UA = {'User-Agent': 'marblemoose-asset-build/1.0'}

# name: (url, sha256)
SOURCES = {
    'regolith': (f'{MIRROR}/ambientcg-materials-ground-5/main/Ground091/1K-JPG/Ground091_1K-JPG_Color.jpg', None),
    'regolith_n': (f'{MIRROR}/ambientcg-materials-ground-5/main/Ground091/1K-JPG/Ground091_1K-JPG_NormalGL.jpg', None),
    'rock': (f'{MIRROR}/ambientcg-materials-rock/main/Rock016/1K-JPG/Rock016_1K-JPG_Color.jpg', None),
    'rock_n': (f'{MIRROR}/ambientcg-materials-rock/main/Rock016/1K-JPG/Rock016_1K-JPG_NormalGL.jpg', None),
    'rubble': (f'{MIRROR}/ambientcg-materials-ground/main/Ground002/1K-JPG/Ground002_1K-JPG_Color.jpg', None),
    'earth': ('https://upload.wikimedia.org/wikipedia/commons/thumb/9/97/The_Earth_seen_from_Apollo_17.jpg/960px-The_Earth_seen_from_Apollo_17.jpg', None),
    'stars': ('https://raw.githubusercontent.com/brettonw/YaleBrightStarCatalog/master/bsc5-short.json', None),
}
HASHES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sources.sha256')

def known():
    if not os.path.exists(HASHES): return {}
    return dict(l.split()[::-1] for l in open(HASHES).read().splitlines() if l.strip())

def fetch(name):
    url, _ = SOURCES[name]
    p = os.path.join(CACHE, name + os.path.splitext(url)[1])
    if not os.path.exists(p):
        os.makedirs(CACHE, exist_ok=True)
        print('fetch', url)
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r: data = r.read()
        open(p, 'wb').write(data)
    h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
    want = known().get(name)
    if want and want != h: raise SystemExit(f'{name}: SHA-256 {h} does not match tools/moon/sources.sha256')
    if not want:
        with open(HASHES, 'a') as f: f.write(f'{h}  {name}\n')
    return p

def img(name, mode='RGB'): return Image.open(fetch(name)).convert(mode)

def save(im, name, q, lossless=False):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', quality=q, method=6, lossless=lossless)
    print(f'{name}: {im.size[0]}x{im.size[1]}, {os.path.getsize(p)} bytes')

def gray(im, mean, contrast, warm=0.0):
    """A photo made grey (lunar soil is a near-neutral grey with the faintest warm cast), with its mean and contrast set."""
    a = np.asarray(im.convert('L'), dtype=np.float32) / 255
    a = (a - a.mean()) * contrast + mean
    rgb = np.stack([a * (1 + warm), a, a * (1 - warm * 0.8)], -1)
    return np.clip(rgb, 0, 1)

def to_img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))

# ---------- Small craters, tileable: a height field and an albedo change ----------
def craters(n, seed=11):
    """Heights (in pixels of the 1024 square) and an albedo multiplier of many small craters, wrapping at the edges."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    h = np.zeros((n, n), np.float32); alb = np.ones((n, n), np.float32)
    count = 170
    for k in range(count):
        # Sizes follow a power law: many tiny, few large (radius 3 to 25 pixels of 1024). Big ones are left to the crater
        # props: a big crater baked into the tile repeats every tile and gives the tiling away from high up.
        r = 3 + 22 * rng.random() ** 3
        cx, cy = rng.random() * n, rng.random() * n
        dx = (xx - cx + n / 2) % n - n / 2; dy = (yy - cy + n / 2) % n - n / 2
        d = np.sqrt(dx * dx + dy * dy) / r
        depth = r * (0.12 + 0.14 * rng.random())
        bowl = np.where(d < 1, -(1 - d * d) * depth, 0)
        rim = depth * 0.45 * np.exp(-((d - 1) / 0.18) ** 2)
        ejecta = np.where(d > 1, depth * 0.12 * np.exp(-(d - 1) / 0.5), 0)
        age = rng.random()      # old craters are worn soft, fresh ones crisp and bright
        soft = 0.35 + 0.65 * (1 - age)
        h += (bowl + rim + ejecta) * soft
        fresh = max(0.0, 1 - age * 1.6) * (0.4 if r > 12 else 1)     # bright halos only on small ones: a big bright ring is a landmark that repeats
        alb *= 1 + fresh * 0.25 * np.exp(-np.maximum(d - 0.85, 0) / 0.7) * (d < 4) - 0.05 * (d < 0.8) * soft
    return h, alb

def normal_from_height(h, strength):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    nrm = np.stack([-gx, gy, np.ones_like(h)], -1)          # OpenGL convention (green up), image rows go down
    return nrm / np.linalg.norm(nrm, axis=-1, keepdims=True)

def blend_normals(a, b):
    """Whiteout blend of two unit normal maps."""
    n = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def read_normal(im):
    a = np.asarray(im, dtype=np.float32) / 255 * 2 - 1
    return a / np.linalg.norm(a, axis=-1, keepdims=True)

def ground():
    h, alb = craters(1024)
    reg = gray(img("regolith").resize((1024, 1024), Image.LANCZOS), 0.5, 0.55, warm=0.025)
    # The small craters' shading baked in at half strength, lit from where the Moon's sun stands (src/sky3d.ts, SKY_LOOKS
    # moon.sunAt: (22, 60, 26), so from +x and +z; the ground photo is laid with +x to the right and +z up the picture),
    # so they read at Nice, which has no normal map; Best's normal map adds the rest.
    # Normals here are (across, up the picture, out) = world (x, z, y).
    L = np.array([22.0, 26.0, 60.0]) / math.sqrt(22 ** 2 + 26 ** 2 + 60 ** 2)
    nh = normal_from_height(h, 0.6)
    lit = np.clip((nh[..., 0] * L[0] + nh[..., 1] * L[1] + nh[..., 2] * L[2]) / L[2], 0.25, 1.6)
    reg = reg * alb[..., None] * (1 + (lit - 1) * 0.8)[..., None]
    save(to_img(reg), 'regolith.webp', 80)
    n = blend_normals(read_normal(img('regolith_n').resize((1024, 1024), Image.LANCZOS)), normal_from_height(h, 0.35))
    save(to_img(n * 0.5 + 0.5).resize((512, 512), Image.LANCZOS), 'regolith_n.webp', 85)
    save(to_img(gray(img('rock').resize((1024, 1024), Image.LANCZOS), 0.46, 1.1, warm=0.02)), 'rock.webp', 80)
    save(img('rock_n').resize((512, 512), Image.LANCZOS), 'rock_n.webp', 85)
    save(to_img(gray(img('rubble').resize((512, 512), Image.LANCZOS), 0.48, 0.9, warm=0.02)), 'rubble.webp', 80)

# ---------- The Earth: the Blue Marble cut out as a disc ----------
def earth():
    im = img('earth')
    a = np.asarray(im, dtype=np.float32) / 255
    lum = a.mean(-1)
    ys, xs = np.nonzero(lum > 0.12)
    # The disc's edge from the lit pixels: centre and radius of their extent.
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    S = 512
    box = (cx - r, cy - r, cx + r, cy + r)
    disc = im.resize((S, S), Image.LANCZOS, box=box)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    d = np.sqrt((xx - S / 2 + 0.5) ** 2 + (yy - S / 2 + 0.5) ** 2) / (S / 2)
    alpha = np.clip((1 - d) * S / 2 / 1.5, 0, 1)            # a 1.5-pixel soft edge
    rgba = np.dstack([np.asarray(disc), (alpha * 255).astype(np.uint8)])
    save(Image.fromarray(rgba, 'RGBA'), 'earth.webp', 85)

# ---------- The kit: the lander's and antenna's surfaces (a 512 square in four 256 squares) ----------
def foil(n, base, seed, cells=150, spread=0.55):
    """Crumpled foil: flat facets (Voronoi cells), each catching the light differently, with thin bright creases."""
    rng = np.random.default_rng(seed)
    pts = rng.random((cells, 2)) * n
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    best = np.full((n, n), 1e9, np.float32); second = np.full((n, n), 1e9, np.float32); idx = np.zeros((n, n), np.int32)
    for k, (px, py) in enumerate(pts):
        dx = (xx - px + n / 2) % n - n / 2; dy = (yy - py + n / 2) % n - n / 2
        d = dx * dx + dy * dy
        closer = d < best
        second = np.where(closer, best, np.minimum(second, d)); best = np.where(closer, d, best); idx = np.where(closer, k, idx)
    shade = (1 - spread / 2) + spread * rng.random(cells)[idx]
    crease = np.clip(1 - (np.sqrt(second) - np.sqrt(best)) / 1.6, 0, 1)
    return shade + crease * 0.12

def foil2(n, base, seed, spread=0.55):
    """Two sizes of crumple, multiplied, so the facets are of many sizes and the creases do not form a net."""
    s = foil(n, base, seed, cells=40, spread=spread) * foil(n, base, seed + 10, cells=260, spread=spread * 0.6)
    return np.clip(np.array(base)[None, None, :] * s[..., None], 0, 1)

def kit():
    q = 256
    gold = foil2(q, (0.9, 0.68, 0.27), 1)
    dark = foil2(q, (0.17, 0.16, 0.15), 2, spread=0.7)
    # Grey metal panels: a plate with seams every 64 pixels and rivets along them.
    yy, xx = np.mgrid[0:q, 0:q]
    panel = np.full((q, q), 0.62, np.float32) + (np.random.default_rng(3).random((q, q)) - 0.5) * 0.03
    seam = ((xx % 64) < 2) | ((yy % 64) < 2)
    panel[seam] = 0.38
    rivet = (((xx % 16) - 8) ** 2 + (((yy % 64) - 5) ** 2) < 3) | (((((xx % 64) - 5) ** 2) + ((yy % 16) - 8) ** 2) < 3)
    panel[rivet] = 0.78
    panel = np.repeat(panel[..., None], 3, -1)
    # White paint, faintly dusty toward the bottom of the square.
    white = np.full((q, q, 3), 0.9, np.float32) * (1 - 0.12 * (yy / q))[..., None]
    white += (np.random.default_rng(4).random((q, q, 1)) - 0.5) * 0.03
    # Alien skin: a cool grey-green, finely mottled, with faint darker wrinkles.
    rng = np.random.default_rng(5)
    noise = np.zeros((q, q), np.float32)
    for f, amp in ((8, 0.5), (16, 0.3), (32, 0.2), (64, 0.12)):
        g = rng.random((f, f)).astype(np.float32)
        noise += amp * np.asarray(Image.fromarray((g * 255).astype(np.uint8)).resize((q, q), Image.BICUBIC), np.float32) / 255
    noise = (noise - noise.mean()) / (noise.std() + 1e-6)
    wr = np.abs(np.sin(yy * 0.35 + noise * 2.0))
    shade = 0.78 + noise * 0.06 - (wr < 0.12) * 0.07
    skin = np.stack([0.56 * shade, 0.62 * shade, 0.56 * shade], -1)
    # Wire mesh (the buggy's wheels): a woven grid of thin bright wires over dark.
    mesh = np.full((q, q), 0.2, np.float32)
    mesh[((xx + yy) % 16 < 2) | ((xx - yy) % 16 < 2)] = 0.75
    mesh = np.repeat(mesh[..., None], 3, -1)
    a = np.zeros((512, 768, 3), np.float32)
    a[:q, :q] = gold; a[:q, q:2 * q] = dark; a[:q, 2 * q:] = skin
    a[q:, :q] = panel; a[q:, q:2 * q] = white; a[q:, 2 * q:] = mesh
    save(to_img(a), 'kit.webp', 82)

# ---------- Stars ----------
def stars():
    data = json.load(open(fetch('stars'), encoding='utf-8'))
    out = bytearray(); n = 0
    for s in data:
        try: v = float(s['V'])
        except (KeyError, ValueError): continue
        if v > 6.5: continue
        m = re.match(r'(\d+)h (\d+)m ([\d.]+)s', s['RA']); d = re.match(r'([+-])(\d+)° (\d+)′ ([\d.]+)″', s['Dec'])
        if not m or not d: continue
        ra = (int(m[1]) + int(m[2]) / 60 + float(m[3]) / 3600) / 24          # 0 to 1
        dec = (1 if d[1] == '+' else -1) * (int(d[2]) + int(d[3]) / 60 + float(d[4]) / 3600)
        k = float(s.get('K') or 6000)
        out += struct.pack('<HHBB', min(65535, round(ra * 65535)), round((dec + 90) / 180 * 65535),
                           max(0, min(255, round((v + 1.5) * 30))), max(0, min(255, round((k - 2000) / 100))))
        n += 1
    os.makedirs(OUT, exist_ok=True)
    open(os.path.join(OUT, 'stars.bin'), 'wb').write(out)
    print(f'stars.bin: {n} stars, {len(out)} bytes')

if __name__ == '__main__':
    which = sys.argv[1:] or ['ground', 'kit', 'earth', 'stars']
    for w in which: globals()[w]()
