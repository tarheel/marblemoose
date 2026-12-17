"""
Builds the realistic Meadow's images (public/meadow/) from CC0 sources mirrored on GitHub (Poly Haven and ambientCG,
both CC0; the mirror is github.com/zuujis-cc0). Build-time only: Python 3 with numpy and Pillow (WebP support).

  python3 tools/meadow/build.py            # downloads the sources once into ~/.cache/marblemoose-meadow, writes public/meadow/

Every source file is checked against the SHA-256 the mirror lists in its MANIFEST.tsv. Sources, licenses and what is made
from them: docs/handoffs/SCENERY.md, "The realistic Meadow". The atlas layout must match ATLAS in src/meadowAssets.ts.
"""
import hashlib, io, math, os, random, sys, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rgbe import read_hdr

MIRROR = 'https://raw.githubusercontent.com/zuujis-cc0'
CACHE = os.environ.get('MEADOW_CACHE', os.path.expanduser('~/.cache/marblemoose-meadow'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'meadow')

# name: (mirror repository, path). Poly Haven (polyhaven.com/license) and ambientCG (docs.ambientcg.com/license): CC0.
SOURCES = {
    'sky': ('polyhaven-hdris-pure-skies', 'kloofendal_48d_partly_cloudy_puresky/kloofendal_48d_partly_cloudy_puresky_2k.hdr'),
    'grass': ('ambientcg-materials-grass', 'Grass001/1K-JPG/Grass001_1K-JPG_Color.jpg'),
    'grass_n': ('ambientcg-materials-grass', 'Grass001/1K-JPG/Grass001_1K-JPG_NormalGL.jpg'),
    'rock': ('ambientcg-materials-rock-2', 'Rock044/1K-JPG/Rock044_1K-JPG_Color.jpg'),
    'rock_n': ('ambientcg-materials-rock-2', 'Rock044/1K-JPG/Rock044_1K-JPG_NormalGL.jpg'),
    'sand': ('ambientcg-materials-ground-3', 'Ground054/1K-JPG/Ground054_1K-JPG_Color.jpg'),
    'snow': ('ambientcg-materials-snow', 'Snow010A/1K-JPG/Snow010A_1K-JPG_Color.jpg'),
    'leafA': ('ambientcg-atlases', 'LeafSet024/1K-JPG/LeafSet024_1K-JPG_Color.jpg'),
    'leafA_a': ('ambientcg-atlases', 'LeafSet024/1K-JPG/LeafSet024_1K-JPG_Opacity.jpg'),
    'leafB': ('ambientcg-atlases', 'LeafSet004/1K-JPG/LeafSet004_1K-JPG_Color.jpg'),
    'leafB_a': ('ambientcg-atlases', 'LeafSet004/1K-JPG/LeafSet004_1K-JPG_Opacity.jpg'),
    'fir': ('ambientcg-atlases', 'LeafSet019/1K-JPG/LeafSet019_1K-JPG_Color.jpg'),
    'fir_a': ('ambientcg-atlases', 'LeafSet019/1K-JPG/LeafSet019_1K-JPG_Opacity.jpg'),
    'blades': ('ambientcg-atlases', 'Foliage001/1K-JPG/Foliage001_1K-JPG_Color.jpg'),
    'blades_a': ('ambientcg-atlases', 'Foliage001/1K-JPG/Foliage001_1K-JPG_Opacity.jpg'),
    'bark': ('polyhaven-textures-wood', 'bark_brown_02/1k/bark_brown_02_diff_1k.jpg'),
    'pinebark': ('polyhaven-textures-wood-3', 'pine_bark/1k/pine_bark_diff_1k.jpg'),
    'wood': ('polyhaven-textures-wood-3', 'rough_wood/1k/rough_wood_diff_1k.jpg'),
    'straw': ('polyhaven-textures-organic', 'riet_01/1k/riet_01_diff_1k.jpg'),
}

_manifests = {}
def manifest(repo):
    if repo not in _manifests:
        p = os.path.join(CACHE, repo + '.MANIFEST.tsv')
        if not os.path.exists(p):
            os.makedirs(CACHE, exist_ok=True)
            urllib.request.urlretrieve(f'{MIRROR}/{repo}/main/MANIFEST.tsv', p)
        rows = [l.split('\t') for l in open(p, encoding='utf-8').read().splitlines()[1:]]
        _manifests[repo] = {r[0]: r[2] for r in rows if len(r) > 2}
    return _manifests[repo]

def fetch(name):
    repo, path = SOURCES[name]
    want = manifest(repo).get(path)
    if not want: raise SystemExit(f'{path} is not in {repo}/MANIFEST.tsv')
    p = os.path.join(CACHE, repo, path)
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        print('fetch', repo, path)
        urllib.request.urlretrieve(f'{MIRROR}/{repo}/main/{path}', p)
    if hashlib.sha256(open(p, 'rb').read()).hexdigest() != want: raise SystemExit(f'{path}: SHA-256 does not match the manifest')
    return p

def img(name, mode='RGB'): return Image.open(fetch(name)).convert(mode)

def save(im, name, q):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name)
    im.save(p, 'WEBP', quality=q, method=6)
    print(f'{name}: {im.size[0]}x{im.size[1]}, {os.path.getsize(p)} bytes')

def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)

# ---------- The sky: the upper half of the HDR, its rows closer near the horizon (SKY_PHOTO.rows in src/meadowAssets.ts) ----------
SKY_W, SKY_H, SKY_EXPOSURE, SKY_ROWS = 1024, 512, 0.85, 0.68

def sky():
    a = read_hdr(fetch('sky')); H, W, _ = a.shape
    lum = a @ [0.2126, 0.7152, 0.0722]
    iy, ix = np.unravel_index(np.argmax(lum), lum.shape)
    print(f'sky: sun at u {ix / W:.4f}, {90 - (iy + 0.5) / H * 180:.1f} degrees up')
    out = np.zeros((SKY_H, SKY_W, 3))
    for r in range(SKY_H):
        t = 1 - (r + 0.5) / SKY_H                       # 0 at the bottom row (horizon), 1 at the top
        el = 90 * (SKY_ROWS * t + (1 - SKY_ROWS) * t * t)
        y = (90 - el) / 180 * H - 0.5
        y0 = int(np.clip(math.floor(y), 0, H - 1)); y1 = min(H - 1, y0 + 1); f = np.clip(y - y0, 0, 1)
        row = a[y0] * (1 - f) + a[y1] * f
        k = W // SKY_W                                  # whole source columns per output column, averaged
        out[r] = row[:k * SKY_W].reshape(SKY_W, k, 3).mean(1)
    x = out * SKY_EXPOSURE
    l = x @ [0.2126, 0.7152, 0.0722]
    k = (1 + l / 4) / (1 + l)                            # a soft shoulder on bright clouds and the sun's glow
    x = x * k[..., None]
    im = Image.fromarray((srgb(x) * 255 + 0.5).astype(np.uint8))
    save(im, 'sky.webp', 90)
    hz = (srgb(x[-6:].reshape(-1, 3).mean(0)) * 255).round().astype(int)
    print('sky: horizon color #%02x%02x%02x' % tuple(hz))

# ---------- Ground ----------
def ground():
    save(img('grass').resize((1024, 1024), Image.LANCZOS), 'grass.webp', 80)
    save(img('rock').resize((1024, 1024), Image.LANCZOS), 'rock.webp', 80)
    save(img('sand').resize((512, 512), Image.LANCZOS), 'sand.webp', 80)
    save(img('snow').resize((512, 512), Image.LANCZOS), 'snow.webp', 80)
    save(img('grass_n').resize((512, 512), Image.LANCZOS), 'grass_n.webp', 85)
    save(img('rock_n').resize((512, 512), Image.LANCZOS), 'rock_n.webp', 85)

# ---------- The props' atlas ----------
A = 1024
rnd = random.Random(7)

def sprites(color, alpha, min_px=400):
    """Cuts an ambientCG atlas into its pieces (connected parts of the opacity map): RGBA images, cropped."""
    c = img(color); m = img(alpha, 'L'); s = 4
    small = (np.asarray(m.resize((A // s, A // s))) > 60)
    lab = np.zeros(small.shape, int); n = 0; out = []
    for y in range(small.shape[0]):
        for x in range(small.shape[1]):
            if small[y, x] and not lab[y, x]:
                n += 1; stack = [(y, x)]; lab[y, x] = n; ys = []; xs = []
                while stack:
                    cy, cx = stack.pop(); ys.append(cy); xs.append(cx)
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < small.shape[0] and 0 <= nx < small.shape[1] and small[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = n; stack.append((ny, nx))
                if len(ys) * s * s < min_px: continue
                box = (max(0, min(xs) * s - 4), max(0, min(ys) * s - 4), min(A, (max(xs) + 1) * s + 4), min(A, (max(ys) + 1) * s + 4))
                rgba = c.crop(box).convert('RGBA'); rgba.putalpha(m.crop(box)); out.append(rgba)
    return out

def shade(sprite, k):
    """Darker or lighter, keeping alpha."""
    r, g, b, a = sprite.split()
    rgb = Image.merge('RGB', (r, g, b)).point(lambda v: min(255, int(v * k)))
    out = rgb.convert('RGBA'); out.putalpha(a); return out

def leaf_cluster(leaves, size=256, n=34, twig=(92, 70, 52), dark=0.62, spread=0.46, leaf_len=(54, 78), seed=0):
    """A leafy twig seen from any side: a few brown stems from the bottom middle and leaves along them, the ones behind darker."""
    R = random.Random(seed); S = 4; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    base = (W * 0.5, W * 0.98); tips = []
    for k in range(5):
        ang = math.radians(-90 + (k - 2) * 26 + R.uniform(-8, 8)); L = W * R.uniform(0.38, 0.5)
        tip = (base[0] + math.cos(ang) * L, base[1] + math.sin(ang) * L - W * 0.08); tips.append((tip, ang))
        d.line([base, tip], fill=twig + (255,), width=int(S * 3))
    for i in range(n):
        # Back leaves first, darker; front ones last, lighter.
        depth = i / (n - 1)
        tip, ang = tips[R.randrange(len(tips))]; t = R.uniform(0.25, 1.0)
        px = base[0] + (tip[0] - base[0]) * t + R.uniform(-1, 1) * W * 0.07; py = base[1] + (tip[1] - base[1]) * t + R.uniform(-1, 1) * W * 0.07
        cx, cy = W * 0.5, W * 0.5
        if math.hypot(px - cx, py - cy) > W * spread: continue
        leaf = leaves[R.randrange(len(leaves))]
        L = R.uniform(*leaf_len) * S; sc = L / leaf.size[1]
        lf = leaf.resize((max(1, int(leaf.size[0] * sc)), max(1, int(leaf.size[1] * sc))), Image.LANCZOS)
        lf = shade(lf, dark + (1.05 - dark) * depth + R.uniform(-0.06, 0.06))
        out_ang = math.degrees(math.atan2(py - base[1], px - base[0])) + R.uniform(-40, 40)
        lf = lf.rotate(-(out_ang + 90), expand=True, resample=Image.BICUBIC)
        im.alpha_composite(lf, (int(px - lf.size[0] / 2), int(py - lf.size[1] / 2)))
    return im.resize((size, size), Image.LANCZOS)

def fir_branch(sprigs, size=256, seed=0):
    """A fir branch seen from above or the side: a twig from the left edge (the trunk end) with sprigs along both sides."""
    R = random.Random(seed); S = 4; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    y0 = W * 0.5
    d.line([(0, y0), (W * 0.94, y0 + W * 0.02)], fill=(70, 52, 38, 255), width=int(S * 4))
    for i in range(26):
        depth = i / 25
        t = R.uniform(0.05, 0.9); x = t * W * 0.95; y = y0 + t * W * 0.02
        sp = sprigs[R.randrange(len(sprigs))]
        L = W * (0.42 - 0.22 * t) * R.uniform(0.8, 1.1); sc = L / sp.size[0]
        s2 = sp.resize((max(1, int(sp.size[0] * sc)), max(1, int(sp.size[1] * sc))), Image.LANCZOS)
        s2 = shade(s2, 0.62 + 0.45 * depth + R.uniform(-0.05, 0.05))
        side = 1 if i % 2 else -1
        ang = side * R.uniform(30, 65)                          # sprigs point forward and out, to either side
        s2 = s2.rotate(-ang, expand=True, resample=Image.BICUBIC)
        im.alpha_composite(s2, (int(x - s2.size[0] * 0.12), int(y - s2.size[1] / 2 + side * s2.size[1] * 0.18)))
    # A sprig at the tip.
    sp = sprigs[0]; sc = W * 0.3 / sp.size[0]
    s2 = sp.resize((int(sp.size[0] * sc), int(sp.size[1] * sc)), Image.LANCZOS)
    im.alpha_composite(s2, (int(W * 0.68), int(y0 - s2.size[1] / 2)))
    return im.resize((size, size), Image.LANCZOS)

def tuft(blades, size=256, n=26, seed=0):
    """A clump of grass blades fanning up from the bottom middle."""
    R = random.Random(seed); S = 2; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    for i in range(n):
        b = blades[R.randrange(len(blades))]
        L = W * R.uniform(0.55, 0.98); sc = L / b.size[1]
        bl = b.resize((max(1, int(b.size[0] * sc)), int(b.size[1] * sc)), Image.LANCZOS)
        bl = shade(bl, R.uniform(0.95, 1.35))
        ang = R.uniform(-22, 22)
        bl = bl.rotate(ang, expand=True, resample=Image.BICUBIC)
        x = W / 2 + R.uniform(-0.12, 0.12) * W - bl.size[0] / 2 - math.sin(math.radians(ang)) * L / 2
        im.alpha_composite(bl, (int(x), int(W - bl.size[1])))
    return im.resize((size, size), Image.LANCZOS)

def flowers(blades, kinds, w=128, h=256, seed=0):
    """A few wild flowers on thin stems among blades, painted: daisies, buttercups, poppies, cornflowers."""
    R = random.Random(seed); S = 4; W, H = w * S, h * S
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    heads = []
    for k, kind in enumerate(kinds):
        x = W * (0.25 + 0.5 * k / max(1, len(kinds) - 1)) + R.uniform(-0.08, 0.08) * W; top = H * R.uniform(0.22, 0.42)
        bend = R.uniform(-0.1, 0.1) * W
        d.line([(x + bend * 0.2, H), (x + bend * 0.6, (H + top) / 2), (x + bend, top)], fill=(64, 104, 46, 255), width=int(S * 2.2), joint='curve')
        heads.append((x + bend, top, kind))
    for i in range(6):   # blades in front of and behind the stems
        b = blades[R.randrange(len(blades))]; L = H * R.uniform(0.3, 0.6); sc = L / b.size[1]
        bl = shade(b.resize((max(1, int(b.size[0] * sc)), int(L)), Image.LANCZOS), R.uniform(0.75, 1.1)).rotate(R.uniform(-15, 15), expand=True, resample=Image.BICUBIC)
        im.alpha_composite(bl, (int(R.uniform(0.1, 0.9) * W - bl.size[0] / 2), H - bl.size[1]))
    for x, y, kind in heads:
        r = W * 0.2
        if kind == 'daisy':
            for p in range(14):
                a = p / 14 * 2 * math.pi; ex, ey = x + math.cos(a) * r * 0.62, y + math.sin(a) * r * 0.45
                d.ellipse([ex - r * 0.36, ey - r * 0.16, ex + r * 0.36, ey + r * 0.16], fill=(246, 244, 236, 255))
            d.ellipse([x - r * 0.3, y - r * 0.24, x + r * 0.3, y + r * 0.24], fill=(232, 178, 34, 255))
        elif kind == 'buttercup':
            for p in range(5):
                a = p / 5 * 2 * math.pi; ex, ey = x + math.cos(a) * r * 0.34, y + math.sin(a) * r * 0.26
                d.ellipse([ex - r * 0.34, ey - r * 0.3, ex + r * 0.34, ey + r * 0.3], fill=(250, 208, 30, 255))
            d.ellipse([x - r * 0.14, y - r * 0.12, x + r * 0.14, y + r * 0.12], fill=(196, 150, 20, 255))
        elif kind == 'poppy':
            for p in range(4):
                a = p / 4 * 2 * math.pi + 0.4; ex, ey = x + math.cos(a) * r * 0.36, y + math.sin(a) * r * 0.28
                d.ellipse([ex - r * 0.46, ey - r * 0.4, ex + r * 0.46, ey + r * 0.4], fill=(214, 40, 28, 255))
            d.ellipse([x - r * 0.15, y - r * 0.13, x + r * 0.15, y + r * 0.13], fill=(30, 26, 30, 255))
        else:   # cornflower: a ragged blue head
            for p in range(11):
                a = p / 11 * 2 * math.pi; ex, ey = x + math.cos(a) * r * 0.42, y + math.sin(a) * r * 0.34
                d.polygon([(x, y), (ex + math.cos(a + 0.4) * r * 0.2, ey + math.sin(a + 0.4) * r * 0.2), (ex + math.cos(a - 0.4) * r * 0.2, ey + math.sin(a - 0.4) * r * 0.2)], fill=(64, 96, 214, 255))
            d.ellipse([x - r * 0.14, y - r * 0.12, x + r * 0.14, y + r * 0.12], fill=(54, 44, 120, 255))
    im = im.filter(ImageFilter.GaussianBlur(S * 0.35))
    return im.resize((w, h), Image.LANCZOS)

def bleed(im):
    """Spreads the color of opaque pixels into the see-through ones, so mipmaps and filtering show no dark fringe."""
    a = np.asarray(im).astype(np.float32); rgb = a[..., :3].copy(); alpha = a[..., 3] / 255
    acc = rgb * alpha[..., None]; w = alpha.copy()
    for r in (2, 4, 8, 16, 32, 64):
        b = Image.fromarray(np.clip(acc / np.maximum(w, 1e-4)[..., None], 0, 255).astype(np.uint8))
        bl = np.asarray(b.filter(ImageFilter.BoxBlur(r))).astype(np.float32)
        wb = np.asarray(Image.fromarray((np.clip(w, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r))).astype(np.float32) / 255
        fill = (w < 0.01) & (wb > 0.01)
        acc[fill] = bl[fill]; w[fill] = 1
    rgb = np.where(alpha[..., None] > 0.5, rgb, acc)
    out = np.concatenate([np.clip(rgb, 0, 255), a[..., 3:4]], -1).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')

def tile_strip(name, w, h, repeat_v=2, tint=None):
    """A seamless texture squeezed into a strip w by h, repeated `repeat_v` times down it (so it still wraps across)."""
    t = img(name)
    if tint is not None:
        t = Image.fromarray(np.clip(np.asarray(t).astype(np.float32) * np.array(tint), 0, 255).astype(np.uint8))
    tall = Image.new('RGB', (t.size[0], t.size[1] * repeat_v))
    for k in range(repeat_v): tall.paste(t, (0, k * t.size[1]))
    return tall.resize((w, h), Image.LANCZOS).convert('RGBA')

def bale_end(straw, size=256):
    """The end of a round bale: straw rolled in a spiral, a little darker in the grooves."""
    s = np.asarray(straw.resize((512, 512))).astype(np.float32)
    yy, xx = np.mgrid[0:size, 0:size]; cx = cy = (size - 1) / 2
    r = np.hypot(xx - cx, yy - cy) / (size / 2); th = np.arctan2(yy - cy, xx - cx)
    u = ((th / (2 * np.pi)) % 1 * 511).astype(int); v = ((r * 6 + th / (2 * np.pi)) % 1 * 511).astype(int)
    col = s[v, u]
    groove = 0.8 + 0.2 * np.cos((r * 6 + th / (2 * np.pi)) * 2 * np.pi)
    col = col * groove[..., None] * (1 - 0.25 * np.clip(r - 0.85, 0, 1) * 6)[..., None]
    return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).convert('RGBA')

def atlas():
    im = Image.new('RGBA', (A, A), (0, 0, 0, 0))
    im.paste(tile_strip('bark', 128, 1024), (0, 0))
    im.paste(tile_strip('pinebark', 128, 1024), (128, 0))
    leafA = [s for s in sprites('leafA', 'leafA_a')]; leafB = [s for s in sprites('leafB', 'leafB_a')]
    fir = sprites('fir', 'fir_a'); blades = sprites('blades', 'blades_a')
    fir = [s.rotate(0, expand=True) for s in fir]
    print('sprites: leaves', len(leafA), len(leafB), 'fir', len(fir), 'blades', len(blades))
    cells = [(256, 0), (512, 0), (768, 0), (256, 256)]
    for k, (x, y) in enumerate(cells):
        leaves = leafA if k != 2 else leafA + leafB
        im.alpha_composite(leaf_cluster(leaves, n=72, leaf_len=(30, 46), dark=0.6, spread=0.47, seed=k + 1), (x, y))
    im.alpha_composite(fir_branch(fir, seed=1), (512, 256)); im.alpha_composite(fir_branch(fir, seed=2), (768, 256))
    im.alpha_composite(leaf_cluster(leafA + leafB, n=80, dark=0.62, spread=0.48, leaf_len=(26, 40), seed=9), (256, 512))
    im.alpha_composite(tuft(blades, seed=3), (512, 512))
    im.alpha_composite(flowers(blades, ['daisy', 'daisy', 'buttercup'], seed=4), (768, 512))
    im.alpha_composite(flowers(blades, ['poppy', 'cornflower', 'daisy'], seed=5), (896, 512))
    straw = img('straw')
    gold = Image.fromarray(np.clip(np.asarray(straw).astype(np.float32) * [1.25, 1.02, 0.55] + [30, 20, 0], 0, 255).astype(np.uint8))
    im.paste(gold.rotate(90).resize((256, 256), Image.LANCZOS).convert('RGBA'), (256, 768))
    im.paste(bale_end(gold), (512, 768))
    im.paste(img('wood').resize((256, 256), Image.LANCZOS).convert('RGBA'), (768, 768))
    im = bleed(im)
    save(im, 'props.webp', 86)
    im.save('/tmp/meadow-atlas.png')

if __name__ == '__main__':
    what = sys.argv[1:] or ['sky', 'ground', 'atlas']
    if 'sky' in what: sky()
    if 'ground' in what: ground()
    if 'atlas' in what: atlas()
