"""
Builds the realistic Desert's images (public/desert/) from CC0 sources mirrored on GitHub (Poly Haven and ambientCG,
both CC0; the mirror is github.com/zuujis-cc0), with the same helpers as tools/meadow/build.py. Build-time only:
Python 3 with numpy and Pillow (WebP support).

  python3 tools/desert/build.py [sky] [ground] [atlas]

The decimated rock and log meshes are made by tools/desert/meshes.mjs, which reads the atlas layout from layout.json
(this script places their photos there). Sources and licenses: docs/handoffs/SCENERY.md, "The realistic Desert".
"""
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'meadow'))
import build as mb  # noqa: E402  (fetch, save, srgb, bleed, the sky's row spacing)
from rgbe import read_hdr  # noqa: E402

mb.OUT = os.path.join(HERE, '..', '..', 'public', 'desert')
L = json.load(open(os.path.join(HERE, 'layout.json')))
A = L['size']

SKY = os.environ.get('DESERT_SKY', 'syferfontein_18d_clear_puresky')
mb.SOURCES.update({
    'dsky': ('polyhaven-hdris-pure-skies', f'{SKY}/{SKY}_2k.hdr'),
    'dsand': ('ambientcg-materials-ground-2', 'Ground026/1K-JPG/Ground026_1K-JPG_Color.jpg'),
    'dsand_n': ('ambientcg-materials-ground-2', 'Ground026/1K-JPG/Ground026_1K-JPG_NormalGL.jpg'),
    'drock': ('ambientcg-materials-rock-2', 'Rock029/1K-JPG/Rock029_1K-JPG_Color.jpg'),
    'drock_n': ('ambientcg-materials-rock-2', 'Rock029/1K-JPG/Rock029_1K-JPG_NormalGL.jpg'),
    'ddune': ('ambientcg-materials-ground-4', 'Ground080/1K-JPG/Ground080_1K-JPG_Color.jpg'),
    'dgravel': ('ambientcg-materials-ground-4', 'Ground079L/1K-JPG/Ground079L_1K-JPG_Color.jpg'),
    'boulderA': ('polyhaven-models-nature-3', 'namaqualand_boulder_03/1k/textures/namaqualand_boulder_03_diff_1k.jpg'),
    'boulderB': ('polyhaven-models-nature-3', 'namaqualand_boulder_04/1k/textures/namaqualand_boulder_04_diff_1k.jpg'),
    'boulderC': ('polyhaven-models-nature-3', 'namaqualand_boulder_06/1k/textures/namaqualand_boulder_06_diff_1k.jpg'),
    'boulderD': ('polyhaven-models-nature-3', 'namaqualand_boulder_02/1k/textures/namaqualand_boulder_02_diff_1k.jpg'),
    'log': ('polyhaven-models-nature', 'dead_tree_trunk/1k/textures/dead_tree_trunk_diff_1k.jpg'),
})
img = mb.img


def sky():
    """As the Meadow's sky (same row spacing, so the same dome shader), from a clear afternoon sky."""
    a = read_hdr(mb.fetch('dsky')); H, W, _ = a.shape
    lum = a @ [0.2126, 0.7152, 0.0722]
    iy, ix = np.unravel_index(np.argmax(lum), lum.shape)
    print(f'sky {SKY}: sun at u {ix / W:.4f}, {90 - (iy + 0.5) / H * 180:.1f} degrees up')
    SW, SH, rows, exposure = 1024, 512, mb.SKY_ROWS, float(os.environ.get('DESERT_EXPOSURE', '1.3'))
    out = np.zeros((SH, SW, 3))
    for r in range(SH):
        t = 1 - (r + 0.5) / SH
        el = 90 * (rows * t + (1 - rows) * t * t)
        y = (90 - el) / 180 * H - 0.5
        y0 = int(np.clip(math.floor(y), 0, H - 1)); y1 = min(H - 1, y0 + 1); f = np.clip(y - y0, 0, 1)
        row = a[y0] * (1 - f) + a[y1] * f
        k = W // SW
        out[r] = row[:k * SW].reshape(SW, k, 3).mean(1)
    x = out * exposure
    l = x @ [0.2126, 0.7152, 0.0722]
    x = x * ((1 + l / 4) / (1 + l))[..., None]
    im = Image.fromarray((mb.srgb(x) * 255 + 0.5).astype(np.uint8))
    mb.save(im, 'sky.webp', 90)
    hz = (mb.srgb(x[-6:].reshape(-1, 3).mean(0)) * 255).round().astype(int)
    print('sky: horizon color #%02x%02x%02x' % tuple(hz))


def ground():
    mb.save(img('dsand').resize((1024, 1024), Image.LANCZOS), 'sand.webp', 80)
    mb.save(img('drock').resize((1024, 1024), Image.LANCZOS), 'rock.webp', 80)
    mb.save(img('ddune').resize((512, 512), Image.LANCZOS), 'dune.webp', 80)
    mb.save(img('dgravel').resize((512, 512), Image.LANCZOS), 'gravel.webp', 80)
    mb.save(img('dsand_n').resize((512, 512), Image.LANCZOS), 'sand_n.webp', 85)
    mb.save(img('drock_n').resize((512, 512), Image.LANCZOS), 'rock_n.webp', 85)


# ---------- Painted parts of the atlas ----------
def noise(w, h, scale, seed, octaves=3):
    """Smooth value noise, 0 to 1, wrapping across (so a cactus skin has no seam round its ribs)."""
    R = np.random.default_rng(seed); out = np.zeros((h, w)); amp = 1; tot = 0
    for o in range(octaves):
        gx, gy = max(1, int(w / scale * 2 ** o)), max(1, int(h / scale * 2 ** o))
        g = R.random((gy + 1, gx + 1)); g[:, -1] = g[:, 0]
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += np.asarray(im) / 255 * amp; tot += amp; amp *= 0.5
    return out / tot


def cactus_skin(w, h, seed, base, ridge, spine, areole_step, spine_len, spines=7):
    """
    One rib of a cactus, groove (u 0) to ridge (u 0.5) to groove (u 1), seen face on: a waxy green skin, mottled and
    faintly striped along its length, a paler ridge with felted areoles every `areole_step` pixels, each with a star of
    spines. The geometry maps each rib's two faces onto this strip, and v runs up and down it (mirrored), so it never
    needs to wrap in the atlas.
    """
    S = 4; W, H = w * S, h * S
    u = (np.arange(W) + 0.5) / W
    ridge_k = np.exp(-((u - 0.5) / 0.16) ** 2)                      # 1 on the ridge
    groove_k = np.exp(-(np.minimum(u, 1 - u) / 0.1) ** 2)            # 1 in the groove
    n = noise(W, H, 90 * S / 4, seed)
    streak = noise(W, H // 8, 40, seed + 1, 2)
    streak = np.asarray(Image.fromarray((streak * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)) / 255
    col = np.array(base, float)[None, None, :] * (0.82 + 0.3 * n[..., None]) * (0.9 + 0.16 * streak[..., None])
    col = col * (1 - 0.32 * groove_k)[None, :, None] + (np.array(ridge, float) - np.array(base, float))[None, None, :] * 0.5 * ridge_k[None, :, None]
    im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).convert('RGBA'); d = ImageDraw.Draw(im)
    R = random.Random(seed); cx = W / 2
    for y in np.arange(areole_step * S / 2, H, areole_step * S):
        y = y + R.uniform(-0.12, 0.12) * areole_step * S
        a = 3.2 * S
        d.ellipse([cx - a, y - a * 1.2, cx + a, y + a * 1.2], fill=(214, 204, 178, 255))
        for k in range(spines):
            ang = math.radians(R.uniform(0, 360)); Ln = spine_len * S * R.uniform(0.6, 1.0)
            c = tuple(int(v * R.uniform(0.85, 1.1)) for v in spine)
            d.line([(cx, y), (cx + math.cos(ang) * Ln, y + math.sin(ang) * Ln * 0.8)], fill=c + (255,), width=max(1, int(S * 0.8)))
    im = im.filter(ImageFilter.GaussianBlur(S * 0.3))
    return im.resize((w, h), Image.LANCZOS)


def scrub_card(size=256, seed=0, n_branch=16):
    """
    A dry desert shrub seen from the side (creosote or brittlebush): many thin crooked gray-brown twigs rising from the
    foot in a rounded clump, small dusty olive and straw-colored leaves scattered along their upper parts, some twigs bare.
    """
    R = random.Random(seed); S = 4; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    base = (W * 0.5, W * 0.995); spots = []
    leafy = [(118, 122, 80), (134, 132, 88), (104, 110, 74), (160, 146, 98), (146, 124, 82), (122, 116, 86)]

    def twig(p, ang, L, wdt, depth, bare):
        pts = [p]; x, y = p
        for k in range(3):                                   # crooked: three bits, each a little turned
            a = ang + R.uniform(-0.35, 0.35); x += math.cos(a) * L / 3; y += math.sin(a) * L / 3
            # keep inside a dome: the card's edges are not crossed
            x = min(W * 0.97, max(W * 0.03, x)); y = max(W * 0.12, y); pts.append((x, y))
        g = R.randint(88, 118); d.line(pts, fill=(g, int(g * 0.9), int(g * 0.78), 255), width=max(1, int(wdt)), joint='curve')
        if not bare:
            for q in pts[1:]: spots.append(q)
        if depth == 0: return
        for k in range(R.choice([2, 2, 3])):
            twig(pts[-1], ang + R.uniform(-0.55, 0.55), L * R.uniform(0.55, 0.72), wdt * 0.68, depth - 1, bare or R.random() < 0.12)
    for k in range(n_branch):
        spread = (k - (n_branch - 1) / 2) / ((n_branch - 1) / 2)          # -1 to 1
        ang = math.radians(-90 + spread * 62 + R.uniform(-6, 6))
        L = W * (0.3 - 0.12 * abs(spread)) * R.uniform(0.85, 1.1)
        twig(base, ang, L, S * 2.4, 2, R.random() < 0.15)
    for (x, y) in spots:
        for k in range(R.randint(4, 8)):
            c = leafy[R.randrange(len(leafy))]; sh = R.uniform(0.7, 1.12)
            c = tuple(int(min(255, v * sh)) for v in c) + (255,)
            ax, ay = x + R.uniform(-1, 1) * W * 0.04, y + R.uniform(-1, 1) * W * 0.035
            r = W * R.uniform(0.006, 0.012); a = R.uniform(0, math.pi)
            pts = [(ax + math.cos(a) * r * 1.9, ay + math.sin(a) * r * 1.9), (ax + math.cos(a + 1.57) * r * 0.7, ay + math.sin(a + 1.57) * r * 0.7),
                   (ax - math.cos(a) * r * 1.9, ay - math.sin(a) * r * 1.9), (ax - math.cos(a + 1.57) * r * 0.7, ay - math.sin(a + 1.57) * r * 0.7)]
            d.polygon(pts, fill=c)
    im = im.filter(ImageFilter.GaussianBlur(S * 0.25))
    return im.resize((size, size), Image.LANCZOS)


def bloom(size=128, seed=0):
    """A barrel cactus's crown of flowers from above: a ring of yellow and orange cups round a tuft of wool."""
    R = random.Random(seed); S = 4; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im); c = W / 2
    d.ellipse([c - W * 0.2, c - W * 0.2, c + W * 0.2, c + W * 0.2], fill=(206, 190, 150, 255))
    for k in range(9):
        a = k / 9 * 2 * math.pi + R.uniform(-0.2, 0.2); x, y = c + math.cos(a) * W * 0.3, c + math.sin(a) * W * 0.3
        col = R.choice([(242, 190, 40), (236, 160, 36), (226, 120, 40)])
        for p in range(6):
            b = a + p / 6 * 2 * math.pi; ex, ey = x + math.cos(b) * W * 0.06, y + math.sin(b) * W * 0.06
            d.ellipse([ex - W * 0.06, ey - W * 0.06, ex + W * 0.06, ey + W * 0.06], fill=col + (255,))
        d.ellipse([x - W * 0.03, y - W * 0.03, x + W * 0.03, y + W * 0.03], fill=(150, 80, 30, 255))
    im = im.filter(ImageFilter.GaussianBlur(S * 0.4))
    return im.resize((size, size), Image.LANCZOS)


def put(im, part, rect):
    x, y, w, h = rect
    im.paste(part.resize((w, h), Image.LANCZOS).convert('RGBA'), (x, y))


def atlas():
    im = Image.new('RGBA', (A, A), (0, 0, 0, 0))
    sx, sy, sw, sh = L['saguaro']
    im.paste(cactus_skin(sw, sh, 1, base=(124, 148, 92), ridge=(160, 172, 122), spine=(170, 160, 140), areole_step=36, spine_len=7), (sx, sy))
    bx, by, bw, bh = L['barrel']
    im.paste(cactus_skin(bw, bh, 2, base=(108, 138, 84), ridge=(140, 160, 104), spine=(196, 110, 70), areole_step=26, spine_len=22, spines=9), (bx, by))
    for k, r in enumerate(L['bush']):
        im.alpha_composite(scrub_card(r[2], seed=k + 3), (r[0], r[1]))
    im.alpha_composite(bloom(L['bloom'][2]), (L['bloom'][0], L['bloom'][1]))
    for name in ('boulderA', 'boulderB', 'boulderC', 'boulderD', 'log'):
        put(im, img(name), L[name])
    im = mb.bleed(im)
    mb.save(im, 'props.webp', 86)
    im.save('/tmp/desert-atlas.png')


if __name__ == '__main__':
    what = sys.argv[1:] or ['sky', 'ground', 'atlas']
    if 'sky' in what: sky()
    if 'ground' in what: ground()
    if 'atlas' in what: atlas()
