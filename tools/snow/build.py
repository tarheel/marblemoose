"""
Builds the realistic Snow's images (public/snow/) from CC0 sources mirrored on GitHub (Poly Haven and ambientCG, both
CC0; mirror github.com/zuujis-cc0), with the realistic Meadow's tools (tools/meadow/build.py: fetching with SHA-256
checks, the sky's row packing, sprite cutting, the fir branch painter, edge bleeding). Build-time only: Python 3 with
numpy and Pillow (WebP support).

  python3 tools/snow/build.py            # downloads the sources once into ~/.cache/marblemoose-meadow, writes public/snow/

Sources and licenses: docs/handoffs/SCENERY.md, "The realistic Snow". The atlas layout must match Snow's atlas in src/.
"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'meadow'))
import build as M   # the Meadow's build script, used as a library

M.OUT = os.path.join(HERE, '..', '..', 'public', 'snow')
M.SOURCES.update({
    # A low winter sun through thin cloud over a snowfield (Poly Haven, "Snow Field (Pure Sky)").
    'sky': ('polyhaven-hdris-pure-skies', 'snow_field_puresky/snow_field_puresky_2k.hdr'),
    # Snow photographed from above, a few weeds showing (ambientCG Snow014), and its normal map for Best.
    'snowground': ('ambientcg-materials-snow', 'Snow014/1K-JPG/Snow014_1K-JPG_Color.jpg'),
    'snowground_n': ('ambientcg-materials-snow', 'Snow014/1K-JPG/Snow014_1K-JPG_NormalGL.jpg'),
    # Thawing snow over earth, for the low ground by water (ambientCG Snow012).
    'thaw': ('ambientcg-materials-snow', 'Snow012/1K-JPG/Snow012_1K-JPG_Color.jpg'),
    # Cool gray creased rock for cliffs and steep slopes (ambientCG Rock013), and its normal map for Best.
    'srock': ('ambientcg-materials-rock', 'Rock013/1K-JPG/Rock013_1K-JPG_Color.jpg'),
    'srock_n': ('ambientcg-materials-rock', 'Rock013/1K-JPG/Rock013_1K-JPG_NormalGL.jpg'),
    # Clean wind-smoothed snow, for the high ground (ambientCG Snow004).
    'deep': ('ambientcg-materials-snow', 'Snow004/1K-JPG/Snow004_1K-JPG_Color.jpg'),
})
M.SKY_EXPOSURE = 1.5

A = 1024
def save(im, name, q): M.save(im, name, q)

def ground():
    # The snow photo's weeds and dark grains repeat visibly across a field: soften them (a median filter takes the
    # specks, then the contrast is halved about the mean), keeping the photo's gentle unevenness.
    g = M.img('snowground')
    a = np.asarray(g).astype(np.float32)
    # The weeds and grit: anything clearly darker or greener than the snow round it is filled from its surroundings
    # (a wide blur of the snow alone), so no dark speck is left to repeat across a field.
    lum = a @ [0.3, 0.59, 0.11]
    loc = np.asarray(Image.fromarray(np.clip(lum, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(12)), np.float32)
    bad = (lum < loc - 14) | (a[..., 1] - a[..., 2] > 4)
    bad = np.asarray(Image.fromarray((bad * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)), np.float32) > 0
    keep = (~bad).astype(np.float32)
    def blur(x, r): return np.asarray(Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32)
    w = blur(keep * 255, 16) / 255 + 1e-3
    fill = np.stack([blur(a[..., c] * keep, 16) for c in range(3)], -1) / w[..., None]
    a = np.where(bad[..., None], fill, a)
    g = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)).resize((1024, 1024), Image.LANCZOS)
    a = np.asarray(g).astype(np.float32); mean = a.reshape(-1, 3).mean(0)
    a = mean + (a - mean) * 0.55
    # A fine grain of crystals, so the cleaned snow does not look like plaster up close.
    a = a + np.random.default_rng(5).normal(0, 2.2, a.shape[:2])[..., None]
    save(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), 'snow.webp', 80)
    save(M.img('srock').resize((1024, 1024), Image.LANCZOS), 'rock.webp', 78)
    save(M.img('srock_n').resize((512, 512), Image.LANCZOS), 'rock_n.webp', 85)
    save(M.img('thaw').resize((512, 512), Image.LANCZOS), 'thaw.webp', 78)
    save(M.img('deep').resize((512, 512), Image.LANCZOS), 'deep.webp', 78)
    save(M.img('snowground_n').resize((512, 512), Image.LANCZOS), 'snow_n.webp', 85)

def noise(w, h, scale, seed):
    """Smooth value noise 0..1 (a few octaves of upscaled random grids)."""
    R = np.random.default_rng(seed); out = np.zeros((h, w), np.float32); amp = 1; tot = 0
    for o in range(3):
        s = max(2, int(scale * 2 ** o))
        g = Image.fromarray((R.random((s, s)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        out += amp * np.asarray(g, np.float32) / 255; tot += amp; amp *= 0.5
    return out / tot

SNOW = np.array([236, 241, 248], np.float32)

def snow_on(sprite, up_rows, cover, seed, edge=5):
    """Lays snow on a painted branch or twig (RGBA): along every edge that faces `up_rows` (+1: image down is up in the
    world, -1: image up), and in soft clumps over `cover` of the rest. Keeps the alpha."""
    a = np.asarray(sprite).astype(np.float32); al = a[..., 3] > 100; h, w = al.shape
    shifted = np.zeros_like(al)
    if up_rows > 0: shifted[:-edge] = al[edge:]
    else: shifted[edge:] = al[:-edge]
    top = al & ~shifted
    top = np.asarray(Image.fromarray((top * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3)), np.float32) / 255 > 0.5
    n = noise(w, h, 10, seed)
    clump = al & (n > np.quantile(n[al], 1 - cover) if al.any() else al)
    m = (top | clump) & al
    soft = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    shade = 0.86 + 0.14 * noise(w, h, 24, seed + 1)
    rgb = a[..., :3] * (1 - soft[..., None]) + (SNOW * shade[..., None]) * soft[..., None]
    return Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), a[..., 3:4]], -1).astype(np.uint8), 'RGBA')

def twigs(size=256, seed=0, color=(74, 64, 58)):
    """Bare twigs seen from any side: a few stems from the bottom middle, forking again and again, thinning out."""
    R = random.Random(seed); S = 4; W = size * S
    im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    def grow(x, y, ang, L, wdt, depth):
        if depth == 0 or L < S * 6: return
        n = 4
        px, py = x, y
        for k in range(n):
            ang += R.uniform(-0.25, 0.25)
            nx, ny = px + math.cos(ang) * L / n, py + math.sin(ang) * L / n
            ww = max(S * 1.6, wdt * (1 - 0.5 * (k + 1) / n))
            c = tuple(int(v * R.uniform(0.85, 1.1)) for v in color)
            d.line([(px, py), (nx, ny)], fill=c + (255,), width=int(ww))
            px, py = nx, ny
            if k in (1, 2) and R.random() < 0.8:
                grow(px, py, ang + R.choice((-1, 1)) * R.uniform(0.4, 0.9), L * R.uniform(0.45, 0.65), ww * 0.65, depth - 1)
        grow(px, py, ang + R.uniform(-0.3, 0.3), L * 0.6, wdt * 0.55, depth - 1)
    for k in range(3):
        grow(W * 0.5, W * 0.99, math.radians(-90 + (k - 1) * 28 + R.uniform(-8, 8)), W * R.uniform(0.42, 0.52), S * 7, 5)
    return im.resize((size, size), Image.LANCZOS)

def carrot(size=128):
    """A carrot's skin, unrolled: orange with darker rings across it."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    base = np.array([226, 112, 26], np.float32)
    ring = 0.85 + 0.15 * np.sin(yy / size * 2 * np.pi * 9 + np.sin(xx / size * 2 * np.pi) * 0.8) ** 8
    n = 0.85 + 0.25 * noise(size, size, 8, 5)
    return Image.fromarray(np.clip(base * (ring * n)[..., None], 0, 255).astype(np.uint8)).convert('RGBA')

def coal(size=128):
    n = noise(size, size, 16, 6)
    v = 22 + 40 * n ** 2
    return Image.fromarray(np.clip(np.stack([v, v, v * 1.05], -1), 0, 255).astype(np.uint8)).convert('RGBA')

def scarf(size=256):
    """Red knitted wool with a white stripe band: knit V's across, a little fuzz."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    k = 16  # stitches across
    u = (xx / size * k) % 1; v = (yy / size * k * 1.4) % 1
    vee = 1 - np.clip(np.abs(np.abs(u - 0.5) * 2 - v) * 2.2, 0, 1)
    col = np.where(((yy / size * 4) % 1 > 0.78)[..., None], np.array([236, 232, 222], np.float32), np.array([176, 28, 34], np.float32))
    shade = 0.7 + 0.3 * vee + 0.12 * (noise(size, size, 40, 7) - 0.5)
    return Image.fromarray(np.clip(col * shade[..., None], 0, 255).astype(np.uint8)).convert('RGBA')

def snowpatch(size=256):
    """Packed snow for the snowman and drifts: the ground's snow photo, brightened a little, seamless (it wraps)."""
    s = M.img('snowground').resize((size, size), Image.LANCZOS)
    a = np.asarray(s).astype(np.float32)
    a = a * 1.08 + 6
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('RGBA')

def fur(size=256, seed=0):
    """Long shaggy white fur, its strands hanging down the picture (the yeti's): thousands of thin curved strokes, light
    on top of darker ones, over a shadowed undercoat. Seamless across (it wraps round the body)."""
    R = random.Random(seed); S = 2; W = size * S
    im = Image.new('RGB', (W, W), (150, 158, 172)); d = ImageDraw.Draw(im)
    for layer, (n, lo, hi) in enumerate([(1400, 170, 205), (1600, 200, 235), (1100, 228, 252)]):
        for _ in range(n):
            x = R.uniform(0, W); y = R.uniform(-W * 0.1, W); L = R.uniform(0.08, 0.2) * W; bend = R.uniform(-0.25, 0.25)
            v = R.randint(lo, hi); col = (v - 6, v - 3, min(255, v + 4))
            pts = [(x + math.sin(t * 1.6) * bend * L * 0.4, y + t * L) for t in (0, 0.33, 0.66, 1)]
            for dx in (-W, 0, W):
                d.line([(px + dx, py) for px, py in pts], fill=col, width=max(1, int(S * R.uniform(0.6, 1.4))))
    return im.filter(ImageFilter.GaussianBlur(0.6)).resize((size, size), Image.LANCZOS).convert('RGBA')

def feathers(size, base, var, seed):
    """Short overlapping feathers, a fine scaly pattern in one color (the penguins')."""
    R = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    k = 34.0
    u = xx / size * k; v = yy / size * k * 1.6
    row = np.floor(v); u = u + (row % 2) * 0.5
    fu = u % 1 - 0.5; fv = v % 1
    scale = np.clip(1 - (fu ** 2 * 3 + (1 - fv) ** 2 * 0.8), 0, 1)
    n = noise(size, size, 12, seed)
    t = 0.95 + 0.05 * scale + var * (n - 0.5)
    return Image.fromarray(np.clip(np.array(base, np.float32) * t[..., None], 0, 255).astype(np.uint8)).convert('RGBA')

def skin(size, seed):
    """Dark leathery skin (the yeti's face, hands and feet): blue-gray, wrinkled by noise."""
    n = noise(size, size, 10, seed); m = noise(size, size, 40, seed + 1)
    t = 0.8 + 0.25 * n + 0.15 * (m - 0.5)
    return Image.fromarray(np.clip(np.array([92, 98, 112], np.float32) * t[..., None], 0, 255).astype(np.uint8)).convert('RGBA')

def atlas():
    im = Image.new('RGBA', (A, A), (0, 0, 0, 0))
    im.paste(M.tile_strip('bark', 128, 1024, tint=(0.78, 0.78, 0.8)), (0, 0))
    im.paste(M.tile_strip('pinebark', 128, 1024, tint=(0.62, 0.58, 0.56)), (128, 0))   # darker, grayer: a winter trunk in the shade of its branches
    fir = M.sprites('fir', 'fir_a')
    for k, (x, y) in enumerate([(256, 0), (512, 0), (768, 0)]):
        # Two painted branches laid over each other, the second a little turned and shorter: a fuller winter fir branch.
        br = M.fir_branch(fir, seed=k + 1)
        b2 = M.fir_branch(fir, seed=k + 7).resize((236, 236), Image.LANCZOS).rotate(4 - 8 * (k % 2), resample=Image.BICUBIC)
        full = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); full.alpha_composite(b2, (0, 10)); full.alpha_composite(br)
        br = full
        br = M.shade(br, 0.82)                           # a winter fir: darker, bluer needles under the snow
        im.alpha_composite(snow_on(br, +1, 0.36 + 0.06 * k, seed=11 + k, edge=6), (x, y))
    for k, (x, y) in enumerate([(256, 256), (512, 256), (768, 256)]):
        im.alpha_composite(snow_on(twigs(seed=k + 3), -1, 0.08, seed=21 + k, edge=3), (x, y))
    im.paste(snowpatch(), (256, 512))
    im.paste(scarf(), (512, 512))
    im.paste(carrot(), (768, 512))
    im.paste(coal(), (896, 512))
    # Rock for the icy rocks' sides (their tops take the snow patch): the ground's rock photo, a little lighter.
    rk = np.asarray(M.img('srock').resize((256, 256), Image.LANCZOS)).astype(np.float32) * 1.15
    im.paste(Image.fromarray(np.clip(rk, 0, 255).astype(np.uint8)).convert('RGBA'), (256, 768))
    # The passers-by: the yeti's fur and skin; the penguins' dark back, white front and yellow neck feathers.
    im.paste(fur(), (512, 768))
    im.paste(feathers(128, (34, 38, 48), 0.3, 31), (768, 768))
    im.paste(feathers(128, (238, 238, 232), 0.12, 32), (896, 768))
    im.paste(feathers(128, (246, 186, 52), 0.2, 33), (768, 896))
    im.paste(skin(128, 34), (896, 896))
    im = M.bleed(im)
    save(im, 'props.webp', 86)
    im.save('/tmp/snow-atlas.png')

def outlines():
    """The cut-out cards' outlines (as tools/meadow/outlines.py measures them), for Snow's OUTLINES table."""
    import outlines as O
    O.ATLAS = os.path.join(M.OUT, 'props.webp')
    O.CELLS = {'fir0': (256, 0, 256, 256), 'fir1': (512, 0, 256, 256), 'fir2': (768, 0, 256, 256),
               'twigs0': (256, 256, 256, 256), 'twigs1': (512, 256, 256, 256), 'twigs2': (768, 256, 256, 256)}
    O.main()

if __name__ == '__main__':
    what = sys.argv[1:] or ['sky', 'ground', 'atlas']
    if 'sky' in what: M.sky()
    if 'ground' in what: ground()
    if 'atlas' in what: atlas()
    if 'atlas' in what or 'outlines' in what: outlines()
