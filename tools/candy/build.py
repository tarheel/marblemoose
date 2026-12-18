"""
Builds the realistic Candy trial's images (public/candy/) from CC0 sources mirrored on GitHub (Poly Haven and ambientCG,
both CC0; the mirror is github.com/zuujis-cc0), plus pictures drawn here (the swirls, sugar, cotton candy fluff).
Build-time only: Python 3 with numpy and Pillow (WebP support). Reuses the Meadow build's download and checking.

  python3 tools/candy/build.py            # downloads the sources once into ~/.cache/marblemoose-meadow, writes public/candy/

Every source file is checked against the SHA-256 the mirror lists in its MANIFEST.tsv. Sources and licenses:
docs/handoffs/CANDY.md. The atlas layout must match CANDY_ATLAS in src/candy3d.ts.

The idea is "a real table of sweets": a pastel sunset sky, mint icing for the ground (with sprinkles), chocolate where
today's Candy has lilac rock, brown sugar by the water and powdered sugar up high.
"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'meadow'))
import build as mb                                      # the Meadow build: fetch (checked), save, srgb
from rgbe import read_hdr

mb.OUT = os.path.join(HERE, '..', '..', 'public', 'candy')
mb.SOURCES.update({
    'csky': ('polyhaven-hdris-pure-skies', 'belfast_sunset_puresky/belfast_sunset_puresky_2k.hdr'),
    'icing': ('ambientcg-materials-more-5', 'Plaster003/1K-JPG/Plaster003_1K-JPG_Color.jpg'),
    'icing_n': ('ambientcg-materials-more-5', 'Plaster003/1K-JPG/Plaster003_1K-JPG_NormalGL.jpg'),
    'cane': ('ambientcg-materials-more', 'Candy001/1K-JPG/Candy001_1K-JPG_Color.jpg'),
})
img, save = mb.img, mb.save

def lum(a): return a[..., :3] @ np.array([0.2126, 0.7152, 0.0722])

def recolor(im, lo, hi, contrast=1.0, gamma=1.0):
    """A photo's light and shade, between two colors: keeps its texture, throws away its own colors."""
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255
    l = lum(a); l = (l - l.mean()) * contrast + 0.5
    l = np.clip(l, 0, 1) ** gamma
    lo, hi = np.array(lo, np.float32) / 255, np.array(hi, np.float32) / 255
    return Image.fromarray((np.clip(lo + (hi - lo) * l[..., None], 0, 1) * 255 + 0.5).astype(np.uint8))

# ---------- The sky: a pastel sunset, packed toward the horizon as the Meadow sky is ----------
SKY_W, SKY_H, SKY_EXPOSURE, SKY_ROWS = 1024, 512, 1.15, 0.68
SKY_GRADE = np.array([1.06, 0.97, 1.04])               # a touch pinker and more lilac: cotton candy light

def sky():
    a = read_hdr(mb.fetch('csky')); H, W, _ = a.shape
    l = a @ [0.2126, 0.7152, 0.0722]
    iy, ix = np.unravel_index(np.argmax(l), l.shape)
    print(f'sky: sun at u {ix / W:.4f}, {90 - (iy + 0.5) / H * 180:.1f} degrees up')
    out = np.zeros((SKY_H, SKY_W, 3))
    for r in range(SKY_H):
        t = 1 - (r + 0.5) / SKY_H
        el = 90 * (SKY_ROWS * t + (1 - SKY_ROWS) * t * t)
        y = (90 - el) / 180 * H - 0.5
        y0 = int(np.clip(math.floor(y), 0, H - 1)); y1 = min(H - 1, y0 + 1); f = np.clip(y - y0, 0, 1)
        row = a[y0] * (1 - f) + a[y1] * f
        k = W // SKY_W
        out[r] = row[:k * SKY_W].reshape(SKY_W, k, 3).mean(1)
    x = out * SKY_EXPOSURE * SKY_GRADE
    l = x @ [0.2126, 0.7152, 0.0722]
    x = x * ((1 + l / 4) / (1 + l))[..., None]
    # Lift the grey undersides of the clouds toward pastel lilac (a sunset seen through cotton candy, not a storm).
    x = 0.18 * np.array([0.95, 0.85, 1.0]) + 0.82 * x
    save(Image.fromarray((mb.srgb(x) * 255 + 0.5).astype(np.uint8)), 'sky.webp', 90)
    hz = (mb.srgb(x[-6:].reshape(-1, 3).mean(0)) * 255).round().astype(int)
    print('sky: horizon color #%02x%02x%02x' % tuple(hz))

# ---------- Ground ----------
SPRINKLES = [(255, 92, 140), (255, 214, 64), (90, 190, 255), (255, 255, 250), (160, 110, 255), (255, 150, 60), (110, 220, 140)]

def sprinkle(base, n, seed, size):
    """Rainbow sprinkles (little rods with rounded ends, lit from above) scattered on a tile that repeats."""
    R = random.Random(seed); S = base.size[0]; k = 4
    big = base.resize((S * k, S * k), Image.BICUBIC).convert('RGBA')
    layer = Image.new('RGBA', big.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    shadow = Image.new('L', big.size, 0); ds = ImageDraw.Draw(shadow)
    for _ in range(n):
        c = R.choice(SPRINKLES); L = size * k * R.uniform(0.8, 1.2); w = L * 0.3; a = R.uniform(0, math.pi)
        x, y = R.uniform(0, S * k), R.uniform(0, S * k)
        for ox in (-S * k, 0, S * k):
            for oy in (-S * k, 0, S * k):
                cx, cy = x + ox, y + oy
                if -L < cx < S * k + L and -L < cy < S * k + L:
                    dx, dy = math.cos(a) * L / 2, math.sin(a) * L / 2
                    ds.line([(cx - dx + w * 0.3, cy - dy + w * 0.4), (cx + dx + w * 0.3, cy + dy + w * 0.4)], fill=110, width=int(w))
                    d.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=c + (255,), width=int(w))
                    for e in (-1, 1): d.ellipse([cx + e * dx - w / 2, cy + e * dy - w / 2, cx + e * dx + w / 2, cy + e * dy + w / 2], fill=c + (255,))
                    hl = tuple(min(255, int(v * 0.35 + 255 * 0.65)) for v in c)
                    d.line([(cx - dx * 0.8 - w * 0.12, cy - dy * 0.8 - w * 0.18), (cx + dx * 0.8 - w * 0.12, cy + dy * 0.8 - w * 0.18)], fill=hl + (200,), width=max(1, int(w * 0.25)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(k * 1.2))
    dark = Image.new('RGBA', big.size, (60, 40, 50, 255)); dark.putalpha(shadow)
    big.alpha_composite(dark); big.alpha_composite(layer)
    return big.resize((S, S), Image.LANCZOS).convert('RGB')

def beans(base, n, seed):
    """Loose sweets dropped on the icing: jelly beans and candy-coated buttons, glossy, each with a soft shadow."""
    R = random.Random(seed); S = base.size[0]; k = 4
    big = base.resize((S * k, S * k), Image.BICUBIC).convert('RGBA')
    shadow = Image.new('L', big.size, 0); ds = ImageDraw.Draw(shadow)
    layer = Image.new('RGBA', big.size, (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    for _ in range(n):
        c = R.choice(SPRINKLES[:3] + SPRINKLES[4:]); bean = R.random() < 0.55
        w = (48 if bean else 40) * k * R.uniform(0.85, 1.15); h = w * (0.6 if bean else 1.0); a = R.uniform(0, 180)
        x, y = R.uniform(0, S * k), R.uniform(0, S * k)
        sprite = Image.new('RGBA', (int(w * 1.6), int(w * 1.6)), (0, 0, 0, 0)); sd = ImageDraw.Draw(sprite)
        cx, cy = sprite.size[0] / 2, sprite.size[1] / 2
        dark = tuple(int(v * 0.72) for v in c)
        sd.ellipse([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], fill=dark + (255,))
        sd.ellipse([cx - w / 2 + w * 0.06, cy - h / 2 + h * 0.05, cx + w / 2 - w * 0.1, cy + h / 2 - h * 0.14], fill=c + (255,))
        sd.ellipse([cx - w * 0.28, cy - h * 0.34, cx - w * 0.02, cy - h * 0.14], fill=(255, 255, 255, 200))
        sprite = sprite.rotate(a, resample=Image.BICUBIC)
        for ox in (-S * k, 0, S * k):
            for oy in (-S * k, 0, S * k):
                px, py = int(x + ox - sprite.size[0] / 2), int(y + oy - sprite.size[1] / 2)
                if -sprite.size[0] < px < S * k and -sprite.size[1] < py < S * k:
                    ds.ellipse([px + sprite.size[0] / 2 - w * 0.45 + w * 0.12, py + sprite.size[1] / 2 - h * 0.45 + h * 0.2, px + sprite.size[0] / 2 + w * 0.45 + w * 0.12, py + sprite.size[1] / 2 + h * 0.45 + h * 0.2], fill=120)
                    layer.alpha_composite(sprite, (max(0, px), max(0, py)), (max(0, -px), max(0, -py)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(k * 2))
    dk = Image.new('RGBA', big.size, (60, 40, 50, 255)); dk.putalpha(shadow)
    big.alpha_composite(dk); big.alpha_composite(layer)
    return big.resize((S, S), Image.LANCZOS).convert('RGB')

def ground():
    icing = recolor(img('icing').resize((1024, 1024), Image.LANCZOS), (150, 226, 192), (226, 255, 238), contrast=2.0)
    save(beans(sprinkle(icing, 40, 1, 22), 16, 4), 'grass.webp', 82)
    # Chocolate: the rock photo softened (fudge, not stone) and turned dark brown.
    rock = recolor(img('rock').filter(ImageFilter.GaussianBlur(1.6)).resize((1024, 1024), Image.LANCZOS), (42, 20, 10), (138, 82, 50), contrast=1.2)
    save(rock, 'rock.webp', 80)
    save(recolor(img('sand').resize((512, 512), Image.LANCZOS), (236, 160, 186), (255, 226, 236), contrast=1.6), 'sand.webp', 80)
    save(recolor(img('snow').resize((512, 512), Image.LANCZOS), (226, 222, 230), (255, 253, 255), contrast=1.4), 'snow.webp', 80)
    save(img('icing_n').resize((512, 512), Image.LANCZOS), 'grass_n.webp', 85)
    # The chocolate's bumps are the Meadow rock's normal map (meadow/rock_n.webp), shared, not copied.

# ---------- The props' atlas ----------
# Channels: R how much of the prop's own color (its per-instance tint) shows, 0 white, 1 full color; G light and shade
# (0.5 is plain); B shine (1 glassy hard candy, 0 sugary or papery); A cut-out (cotton candy fluff only).
A = 1024

def pack(mask, detail, shine, alpha=None):
    ch = [np.clip(c, 0, 1) for c in (mask, detail, shine, alpha if alpha is not None else np.ones_like(mask))]
    return Image.fromarray((np.stack(ch, -1) * 255 + 0.5).astype(np.uint8), 'RGBA')

def grid(n):
    y, x = np.mgrid[0:n, 0:n] + 0.5
    return x / n, y / n

def noise(n, scale, seed):
    r = np.random.default_rng(seed).random((scale, scale))
    return np.asarray(Image.fromarray((r * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)).astype(np.float32) / 255

def cane_strip():
    """The candy cane's stripes, from ambientCG's Candy001 photo: its red is the mask (tinted red, green or blue)."""
    c = np.asarray(img('cane').resize((256, 256), Image.LANCZOS)).astype(np.float32) / 255
    mask = np.clip((c[..., 0] - c[..., 1]) * 2.2, 0, 1)
    detail = 0.42 + 0.16 * lum(c) / max(1e-3, lum(c).mean()) * 0.5 + 0.08
    tile = pack(mask, detail, np.full_like(mask, 0.9))
    out = Image.new('RGBA', (256, 1024))
    for k in range(4): out.paste(tile, (0, k * 256))
    return out

def swirl(n=256, arms=5, twist=2.4, seed=1):
    """A lollipop's face: bands winding out from the middle, glassy, with a few bubbles and a ring at the rim."""
    x, y = grid(n); dx, dy = x * 2 - 1, y * 2 - 1
    r = np.hypot(dx, dy); a = np.arctan2(dy, dx)
    t = (a / (2 * np.pi) * arms + r * twist * arms / 2) % 1
    mask = np.clip((np.abs(t - 0.5) - 0.18) * 9 + 0.5, 0, 1)
    detail = 0.5 + 0.08 * (1 - r) + 0.05 * (noise(n, 24, seed) - 0.5) - 0.12 * np.clip((r - 0.9) * 10, 0, 1)
    R = np.random.default_rng(seed)
    for _ in range(10):
        bx, by, br = R.uniform(-0.7, 0.7), R.uniform(-0.7, 0.7), R.uniform(0.012, 0.03)
        detail += 0.25 * np.exp(-((dx - bx) ** 2 + (dy - by) ** 2) / br ** 2)
    return pack(mask, detail, np.full_like(mask, 1.0))

def pinwheel(n=256, petals=8):
    """A peppermint's face: red wedges that widen outward, from white at the middle."""
    x, y = grid(n); dx, dy = x * 2 - 1, y * 2 - 1
    r = np.hypot(dx, dy); a = np.arctan2(dy, dx)
    w = (a / (2 * np.pi) * petals) % 1
    width = 0.08 + 0.32 * np.clip(r, 0, 1)
    mask = np.clip((width - np.abs(w - 0.5)) * 22, 0, 1) * np.clip((r - 0.12) * 12, 0, 1)
    detail = 0.52 + 0.04 * (noise(n, 32, 5) - 0.5) - 0.1 * np.clip((r - 0.92) * 12, 0, 1)
    return pack(mask, detail, np.full_like(mask, 0.85))

def sugar(n=256, seed=3):
    """Sugar crystals on a gumdrop: fine grain, a few bright glints."""
    R = np.random.default_rng(seed)
    g = R.random((n, n)).astype(np.float32)
    detail = 0.5 + 0.1 * (np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255 - 0.5) * 3
    detail += 0.35 * (g > 0.985)
    return pack(np.ones((n, n)), detail, np.full((n, n), 0.15))

def fluff(n=256, seed=11):
    """Cotton candy, a card's worth: thousands of thin sugar threads curling round, densest in the middle, frayed at the edge."""
    R = random.Random(seed); k = 2; S = n * k
    im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im)
    for _ in range(2600):
        r0 = abs(R.gauss(0, 0.32)); a0 = R.uniform(0, 2 * math.pi)
        x, y = 0.5 + r0 * math.cos(a0) * 0.9, 0.5 + r0 * math.sin(a0) * 0.9
        h = R.uniform(0, 2 * math.pi); turn = R.uniform(-0.5, 0.5); pts = []
        for _ in range(R.randint(6, 16)):
            pts.append((x * S, y * S)); h += turn; x += math.cos(h) * 0.012; y += math.sin(h) * 0.012
        d.line(pts, fill=R.randint(150, 255), width=1)
    im = im.filter(ImageFilter.GaussianBlur(1.2)).resize((n, n), Image.LANCZOS)
    a = np.asarray(im).astype(np.float32) / 255
    x, y = grid(n); r = np.hypot(x * 2 - 1, y * 2 - 1)
    a = np.clip(a * 3.2 * (1 - np.clip((r - 0.55) * 2.6, 0, 1)) + np.clip(0.5 - r, 0, 1) * 1.5, 0, 1)
    detail = 0.46 + 0.08 * a + 0.06 * (noise(n, 40, seed) - 0.5)
    return pack(np.ones((n, n)), detail, np.zeros((n, n)), a)

def paper(n=256, seed=7):
    """A lollipop or cotton candy stick: rolled white paper, faint fibres."""
    f = noise(n, 64, seed) * 0.6 + noise(n, 16, seed + 1) * 0.4
    return pack(np.zeros((n, n)), 0.5 + 0.05 * (f - 0.5), np.full((n, n), 0.1))

def gummy(n=256, seed=21):
    """A gummy's skin: smooth and glassy, faint sugar dust and a few tiny bubbles."""
    d = 0.5 + 0.04 * (noise(n, 20, seed) - 0.5)
    g = np.random.default_rng(seed).random((n, n)); d += 0.12 * (g > 0.996)
    return pack(np.ones((n, n)), d, np.full((n, n), 0.92))

def cookie(n=256, seed=31):
    """Baked gingerbread: a mottled crust, darker spots and fine pores (the cookie's color is the tint)."""
    f = noise(n, 12, seed) * 0.5 + noise(n, 48, seed + 1) * 0.35 + noise(n, 128, seed + 2) * 0.15
    pores = np.random.default_rng(seed).random((n, n)) > 0.985
    d = 0.44 + 0.16 * (f - 0.5) * 2 - 0.12 * pores
    return pack(np.ones((n, n)), d, np.full((n, n), 0.05))

def atlas():
    im = Image.new('RGBA', (A, A), (0, 128, 0, 255))
    im.paste(cane_strip(), (0, 0))
    im.paste(swirl(seed=1), (256, 0)); im.paste(pinwheel(), (512, 0)); im.paste(sugar(), (768, 0))
    im.paste(fluff(seed=11), (256, 256)); im.paste(fluff(seed=12), (512, 256)); im.paste(paper(), (768, 256))
    im.paste(gummy(), (256, 512)); im.paste(cookie(), (512, 512))
    # Cut-out cells: their color under a transparent edge must not be black (mipmaps would darken the fringe).
    a = np.asarray(im).copy(); m = a[..., 3] < 8; a[m, 0] = 255; a[m, 1] = 128; a[m, 2] = 0
    im = Image.fromarray(a, 'RGBA')
    save(im, 'props.webp', 90)
    im.save('/tmp/candy-atlas.png')

if __name__ == '__main__':
    what = sys.argv[1:] or ['sky', 'ground', 'atlas']
    if 'sky' in what: sky()
    if 'ground' in what: ground()
    if 'atlas' in what: atlas()
