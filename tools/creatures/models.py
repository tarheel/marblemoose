"""The creatures' bodies, each our own design (see sculpt.py). Sizes are board units unless a scale is given."""
import numpy as np
from sculpt import Model, fbm, noise, worley, step, mix, hexc
from cat import cat, tiger

SIDES = (('L', -1), ('R', 1))
def rgba(c, a=0.0):
    a = np.broadcast_to(np.asarray(a, np.float32), c.shape[:1]); return np.c_[c, a]

# ---------------------------------------------------------------- Mossback, the Meadow's giant of boulders and moss
def mossback():
    m = Model('mossback', k=0.55, soft=0.22); B = m.bone
    B('hips', None, (-0.2, 5.6, 0)); B('spine', 'hips', (-0.1, 7.4, 0)); B('chest', 'spine', (-0.2, 9.8, 0)); B('head', 'chest', (2.0, 12.9, 0)); B('jaw', 'head', (2.7, 12.2, 0))
    m.ell('hips', (-0.2, 5.6, 0), (2.5, 1.9, 2.7), tag=1); m.ell('spine', (0.5, 7.6, 0), (2.9, 2.5, 3.1), tag=1)
    m.ell('chest', (0.2, 10.9, 0), (3.1, 2.9, 3.9), tag=1); m.ell('chest', (-1.9, 12.3, 0), (3.0, 2.7, 3.7), tag=2)
    m.ell('chest', (1.9, 11.0, 1.7), (1.5, 1.6, 1.8), tag=1); m.ell('chest', (1.9, 11.0, -1.7), (1.5, 1.6, 1.8), tag=1)
    # Head: low between the shoulders, a heavy brow over deep eyes, a broad jaw like a cracked boulder.
    m.ell('head', (3.1, 13.5, 0), (1.9, 1.75, 1.8), tag=3); m.box('head', (4.35, 14.05, 0), (0.75, 0.42, 1.65), 0.3, (0, 0, -0.25), tag=3)
    m.box('head', (4.5, 12.95, 0), (0.65, 0.5, 0.62), 0.3, (0, 0, -0.1), tag=3); m.ell('head', (3.9, 12.8, 1.15), (0.9, 0.6, 0.6), tag=3); m.ell('head', (3.9, 12.8, -1.15), (0.9, 0.6, 0.6), tag=3)
    m.box('jaw', (4.0, 11.65, 0), (1.35, 0.55, 1.45), 0.35, (0, 0, 0.05), k=0.2, tag=3)
    for s in (-1, 1):
        m.ell('head', (4.75, 13.45, s * 0.85), (0.62, 0.42, 0.5), k=0.15, cut=True, tag=9)
        for x in (0.35, 0.95): m.spike('jaw', (4.95 - abs(x) * 0.25, 11.9, s * x), (5.1 - abs(x) * 0.25, 12.75, s * x), 0.25, 5, k=0.05, tag=8)
        m.mark('eyeL' if s < 0 else 'eyeR', 'head', (4.55, 13.42, s * 0.85), 0.36)
    m.box('head', (4.3, 12.28, 0), (1.5, 0.13, 1.35), 0.1, k=0.15, cut=True, tag=7)
    m.mark('mouth', 'head', (5.2, 12.2, 0), 1.0)
    for S, s in SIDES:
        B('arm' + S, 'chest', (0.2, 12.0, s * 4.0)); B('fore' + S, 'arm' + S, (0.0, 8.0, s * 5.6)); B('hand' + S, 'fore' + S, (1.2, 4.0, s * 5.7)); B('grip' + S, 'hand' + S, (2.0, 2.9, s * 5.7)); B('thumb' + S, 'hand' + S, (1.5, 3.2, s * 4.6))
        m.ell('arm' + S, (0.0, 12.3, s * 4.3), (2.0, 1.9, 1.9), tag=2); m.limb('arm' + S, (0.1, 11.6, s * 4.6), (0.0, 8.3, s * 5.6), 1.5, 1.15, tag=1)
        m.ell('fore' + S, (0.0, 8.0, s * 5.6), (1.25, 1.2, 1.2), tag=1); m.limb('fore' + S, (0.1, 7.4, s * 5.7), (1.1, 4.4, s * 5.7), 1.5, 1.4, tag=1)
        m.ell('hand' + S, (1.4, 3.6, s * 5.7), (1.35, 1.2, 1.35), tag=1)
        for z in (-0.95, 0, 0.95): m.limb('grip' + S, (2.1, 3.1, s * 5.7 + z), (2.35, 1.6, s * 5.7 + z), 0.55, 0.42, k=0.25, tag=1)
        m.limb('thumb' + S, (1.6, 3.2, s * 4.55), (2.2, 2.0, s * 4.4), 0.5, 0.4, k=0.25, tag=1)
        B('thigh' + S, 'hips', (0, 5.4, s * 1.7)); B('shin' + S, 'thigh' + S, (0.7, 3.2, s * 2.1)); B('foot' + S, 'shin' + S, (0.0, 1.0, s * 2.1))
        m.limb('thigh' + S, (0, 5.2, s * 1.8), (0.6, 3.4, s * 2.1), 1.7, 1.35, tag=1); m.limb('shin' + S, (0.6, 3.1, s * 2.1), (0.0, 1.2, s * 2.1), 1.4, 1.35, tag=1)
        m.ell('foot' + S, (0.5, 0.75, s * 2.15), (1.9, 0.8, 1.45), tag=1)
        for z in (-0.9, 0, 0.9): m.ell('foot' + S, (2.1, 0.55, s * 2.15 + z), (0.62, 0.52, 0.5), k=0.2, tag=1)
        m.box('chest', (-1.2, 14.4, s * 2.0), (1.0, 0.8, 0.9), 0.3, (0.3 * s, 0.6, 0.4), k=0.3, tag=2)
    m.box('chest', (-3.6, 13.6, 0.4), (1.1, 1.2, 1.2), 0.3, (0.3, 0.4, 0.5), k=0.3, tag=2)
    def disp(p, d):
        a, b, c = worley(p, 0.62, 3); crack = 1 - step(0.0, 0.16, b - a); a2, b2, _ = worley(p, 1.7, 5)
        return np.where(np.abs(d) < 1.2, crack * 0.24 - (c - 0.5) * 0.34 + (1 - step(0, 0.1, b2 - a2)) * 0.05 - (fbm(p, 2.2, 3) - 0.5) * 0.22, 0)
    m.displace = disp
    def paint(o):
        p, n = o['p'], o['n']; a, b, c = worley(p, 0.62, 3); crack = 1 - step(0.0, 0.2, b - a); g = fbm(p, 1.3, 4, 2); fine = fbm(p, 6, 3, 8)
        rock = mix(hexc(0x7d776c), hexc(0xa79f90), g); rock = mix(rock, hexc(0x8f7f69), step(0.55, 0.9, c) * 0.6); rock = rock * (0.8 + 0.4 * fine)[:, None]
        rock = mix(rock, hexc(0x3a332b), crack * 0.75)
        lich = step(0.6, 0.68, fbm(p, 2.4, 3, 21)); rock = mix(rock, hexc(0xb9bd97), lich * 0.55)
        up = n[:, 1] * 0.8 + (g - 0.5) * 1.5 + (o['tag'] == 2) * 0.55 - (o['tag'] == 3) * 0.12 + step(8, 14, p[:, 1]) * 0.2
        moss = step(0.42, 0.62, up); mc = mix(hexc(0x42602a), hexc(0x86a443), fbm(p, 3.1, 3, 5)); mc = mix(mc, hexc(0xa9b25a), step(0.62, 0.75, fbm(p, 1.1, 3, 44)) * 0.5)
        col = mix(rock, mc, moss); fur = moss * (0.35 + 0.65 * fbm(p, 1.6, 2, 9))
        col = mix(col, hexc(0x16110d), (o['cut'] > 0) * 0.85); col = mix(col, hexc(0xcfc6b2), (o['tag'] == 8) * 0.8); fur = fur * (o['cut'] == 0) * (o['tag'] != 8)
        return rgba(col, fur)
    m.paint = paint
    return m, dict(cell=0.11, tris=46000, reach=2.2, scale=1.05)

# ---------------------------------------------------------------- the Snow's ice crab
def icecrab():
    m = Model('icecrab', k=0.4, soft=0.16); B = m.bone
    B('body', None, (0, 4.4, 0)); B('jaw', 'body', (4.0, 3.9, 0))
    m.ell('body', (0, 4.4, 0), (4.3, 1.9, 5.9), k=0.8, tag=1); m.ell('body', (-0.4, 5.1, 0), (3.5, 1.7, 4.7), k=0.9, tag=1); m.ell('body', (1.2, 3.6, 0), (3.2, 1.3, 4.4), k=0.6, tag=2)
    for z in np.linspace(-4.6, 4.6, 9): m.spike('body', (3.0 - 0.09 * z * z, 4.7, z), (4.9 - 0.13 * z * z, 5.0, z * 1.1), 0.42, 5, k=0.15, tag=3)
    rng = np.random.default_rng(5)
    for i in range(30):                                                          # a crown of ice crystals growing out of its shell
        a, r = rng.uniform(0, 6.28), rng.uniform(0, 1) ** 0.6; x, z = -0.9 + 2.9 * r * np.cos(a), 4.3 * r * np.sin(a)
        L = rng.uniform(1.0, 1.9) + 2.6 * (1 - r) * rng.uniform(0.5, 1); lean = np.array([-0.35 + 0.25 * np.cos(a) * r, 1, 0.45 * np.sin(a) * r]) + rng.normal(0, 0.12, 3); lean /= np.linalg.norm(lean)
        q = np.array([x, 5.5 + 0.9 * (1 - r * r), z]); m.spike('body', q, q + lean * L, 0.3 + 0.13 * L, 6, k=0.1, tag=3, twist=i)
    for s in (-1, 1):
        S = 'L' if s < 0 else 'R'; B('stalk' + S, 'body', (3.6, 5.3, s * 1.2))
        m.limb('stalk' + S, (3.5, 5.0, s * 1.2), (4.4, 6.9, s * 1.5), 0.38, 0.3, k=0.3, tag=2); m.ell('stalk' + S, (4.45, 7.1, s * 1.52), 0.52, k=0.15, tag=2); m.mark('eye' + S, 'stalk' + S, (4.62, 7.18, s * 1.55), 0.5)
        m.limb('jaw', (4.0, 4.0, s * 0.9), (4.9, 3.2, s * 0.35), 0.45, 0.28, k=0.15, tag=2); m.limb('jaw', (4.2, 4.3, s * 0.5), (5.0, 3.6, s * 0.15), 0.3, 0.2, k=0.1, tag=2)
        for i, x in enumerate((2.5, 0.8, -1.0, -2.7)):
            h, e, w, t = (x * 0.95, 4.0, s * 4.7), (x * 1.25, 6.7, s * 8.2), (x * 1.6, 3.5, s * 10.6), (x * 1.75, 0.0, s * 11.4); n = f'leg{S}{i}'
            B(n + 'a', 'body', h); B(n + 'b', n + 'a', e); B(n + 'c', n + 'b', w)
            m.limb(n + 'a', h, e, 0.8, 0.66, tag=1, flat=(0, 0.75)); m.limb(n + 'b', e, w, 0.66, 0.5, tag=1, flat=(0, 0.75)); m.limb(n + 'c', w, t, 0.5, 0.08, k=0.3, tag=3)
            m.spike(n + 'a', (e[0], e[1] + 0.2, e[2]), (e[0] - 0.2, e[1] + 1.5, e[2] + s * 0.2), 0.4, 5, k=0.15, tag=3)
        # The great claws: a thick arm, a palm, one fixed finger and one that closes on it.
        B('arm' + S, 'body', (3.3, 4.1, s * 4.0)); B('fore' + S, 'arm' + S, (6.0, 5.6, s * 7.2)); B('hand' + S, 'fore' + S, (8.8, 4.6, s * 6.6)); B('grip' + S, 'hand' + S, (11.4, 5.4, s * 5.7))
        m.limb('arm' + S, (3.3, 4.1, s * 4.0), (6.0, 5.6, s * 7.2), 0.95, 0.95, tag=1); m.limb('fore' + S, (6.0, 5.6, s * 7.2), (8.8, 4.6, s * 6.6), 1.0, 0.85, tag=1)
        m.ell('hand' + S, (10.6, 4.6, s * 6.0), (2.5, 1.75, 1.35), (0, s * 0.25, 0), k=0.5, tag=1)
        m.limb('hand' + S, (12.2, 3.9, s * 5.5), (15.9, 4.5, s * 4.5), 0.95, 0.16, k=0.4, tag=3); m.limb('grip' + S, (11.6, 5.6, s * 5.7), (14.0, 6.7, s * 5.0), 0.8, 0.6, k=0.25, tag=3); m.limb('grip' + S, (14.0, 6.7, s * 5.0), (16.1, 5.2, s * 4.4), 0.6, 0.12, k=0.3, tag=3)
        for j in range(5):
            u = 0.12 + j * 0.17; q = np.array([12.2, 4.6, s * 5.5]) * (1 - u) + np.array([15.9, 4.7, s * 4.5]) * u; m.spike('hand' + S, q, q + [0.05, 0.62, 0], 0.3, 5, k=0.05, tag=3)
        for j in range(4): m.spike('hand' + S, (9.6 + j * 0.8, 6.1, s * (6.3 - j * 0.15)), (9.4 + j * 0.8, 7.2, s * (6.6 - j * 0.15)), 0.36, 5, k=0.1, tag=3)
        m.mark('palm' + S, 'hand' + S, (13.6, 5.0, s * 5.2), 1.0)
    m.mark('mouth', 'body', (4.8, 3.6, 0), 0.6)
    m.displace = lambda p, d: np.where(np.abs(d) < 0.6, (1 - step(0, 0.12, (lambda w: w[1] - w[0])(worley(p, 0.75, 2)))) * 0.05 - (worley(p, 1.3, 4)[2] - 0.5) * 0.09 - (fbm(p, 3, 2) - 0.5) * 0.06, 0)
    def paint(o):
        p, n = o['p'], o['n']; g = fbm(p, 0.9, 4, 3); deep = mix(hexc(0x2f6f9c), hexc(0x79b9d8), g); ice = mix(hexc(0x8fd0e8), hexc(0xdff5ff), g)
        col = mix(deep, ice, (o['tag'] == 3) * 0.75); col = mix(col, hexc(0xa8cfe0), (o['tag'] == 2) * 0.5)
        w = worley(p, 0.75, 2); col = mix(col, hexc(0xd9f4ff), (1 - step(0, 0.09, w[1] - w[0])) * 0.55)
        frost = step(0.35, 0.8, n[:, 1] + (fbm(p, 1.8, 3, 7) - 0.5) * 1.3) * (o['tag'] != 3); col = mix(col, hexc(0xf6fbff), frost * 0.92)
        return rgba(col, 1 - frost)                                             # free channel: how clear the ice is
    m.paint = paint
    return m, dict(cell=0.1, tris=44000, reach=1.4, scale=1.0)

# ---------------------------------------------------------------- the Desert's sand serpent (straight; the game bends it along its path)
SER = dict(n=30, gap=1.6)
def serpent():
    m = Model('serpent', k=0.5, soft=0.6); B = m.bone; n, gap = SER['n'], SER['gap']
    rad = lambda x: 1.55 + 0.75 * step(0, 9, -x) - 2.0 * step(20, 46.4, -x) if np.ndim(x) else float(1.55 + 0.75 * step(0, 9, np.float32(-x)) - 2.0 * step(20, 46.4, np.float32(-x)))
    B('head', None, (0, 0, 0)); B('jaw', 'head', (0.3, -0.5, 0))
    for i in range(n): B(f's{i}', 'head' if i == 0 else f's{i-1}', (-gap * i - 0.4, 0, 0))
    for i in range(n - 1): x = -gap * i - 0.4; m.limb(f's{i}', (x, 0, 0), (x - gap, 0, 0), rad(x), rad(x - gap), k=0.1, tag=1)
    # Head: a broad arrow of plated snout, brow horns swept back, a fanned frill, and a big jaw.
    m.ell('head', (1.4, 0.45, 0), (2.6, 1.25, 1.9), tag=2); m.ell('head', (3.5, 0.35, 0), (1.7, 0.75, 1.15), tag=2); m.ell('head', (0.6, 0.9, 1.25), (1.5, 0.75, 0.75), tag=2); m.ell('head', (0.6, 0.9, -1.25), (1.5, 0.75, 0.75), tag=2)
    m.ell('jaw', (1.9, -0.75, 0), (2.7, 0.62, 1.45), k=0.25, tag=2); m.ell('jaw', (3.6, -0.65, 0), (1.2, 0.45, 0.85), k=0.3, tag=2)
    m.ell('head', (3.1, -0.22, 0), (2.7, 0.2, 1.45), k=0.12, cut=True, tag=7); m.spike('head', (4.6, 0.9, 0), (5.2, 2.1, 0), 0.42, 6, k=0.2, tag=3)
    for s in (-1, 1):
        S = 'L' if s < 0 else 'R'
        m.ell('head', (2.05, 1.05, s * 1.5), (0.62, 0.5, 0.42), k=0.12, cut=True, tag=9); m.mark('eye' + S, 'head', (1.98, 1.02, s * 1.3), 0.5)
        m.limb('head', (1.0, 1.5, s * 1.2), (-1.6, 2.7, s * 1.9), 0.42, 0.26, k=0.3, tag=3); m.limb('head', (-1.6, 2.7, s * 1.9), (-3.6, 2.6, s * 2.3), 0.26, 0.05, k=0.2, tag=3)
        B('frill' + S, 'head', (-0.7, 0.2, s * 1.5))
        for j, a in enumerate((-0.95, -0.45, 0.05, 0.55, 1.0)):
            e = np.array([-2.2 - 0.25 * j * (4 - j) * 0.2, 0.2 + 3.1 * np.sin(a), s * (1.6 + 2.9 * np.cos(a))]); m.limb('frill' + S, (-0.8, 0.2 + 0.7 * np.sin(a), s * 1.5), e, 0.3, 0.09, k=0.15, tag=3)
        m.ell('frill' + S, (-1.55, 0.3, s * 2.6), (0.16, 2.6, 2.0), (0, s * 0.45, 0), k=0.35, tag=4)
        for j in range(5): m.spike('head', (4.6 - j * 0.75, -0.02, s * (0.62 + j * 0.2)), (4.65 - j * 0.75, -0.75 + j * 0.06, s * (0.6 + j * 0.2)), 0.17, 5, k=0.04, tag=8)
        for j in range(4): m.spike('jaw', (4.2 - j * 0.75, -0.55, s * (0.5 + j * 0.2)), (4.25 - j * 0.75, 0.05, s * (0.5 + j * 0.2)), 0.15, 5, k=0.04, tag=8)
    for i in range(1, n - 3):
        x = -gap * i - 0.4; r = rad(x); m.spike(f's{i}', (x + 0.3, r * 0.8, 0), (x - 1.0, r + 0.5 + 0.75 * r * (0.7 + 0.3 * np.sin(i * 1.3)), 0), 0.36 * r ** 0.6, 4, k=0.2, tag=3)
    m.mark('mouth', 'head', (3.4, -0.2, 0), 1.2)
    def scales(p):
        a = np.arctan2(p[:, 2] if p.ndim == 2 else p[..., 2], p[..., 1]); u = -p[..., 0] / 0.8; k = np.floor(u); v = a / (2 * np.pi) * 22 + (k % 2) * 0.5
        return u - k, np.abs(v - np.floor(v) - 0.5) * 2, a
    def disp(p, d):
        u, v, a = scales(p); belly = step(0.55, 0.8, -np.cos(a)); body = step(-0.6, -1.6, p[..., 0]); w = worley(p, 1.5, 3)
        sc = -(0.13 * u * (1 - v ** 3)) * (1 - belly) - 0.12 * u * belly
        return np.where(np.abs(d) < 0.7, sc * body * np.clip(1.4 - 0.03 * -p[..., 0], 0.2, 1) + (1 - body) * ((1 - step(0, 0.14, w[1] - w[0])) * 0.07 - 0.04), 0)
    m.displace = disp
    def paint(o):
        p, n_ = o['p'], o['n']; u, v, a = scales(p); belly = step(0.5, 0.85, -np.cos(a)); g = fbm(p, 0.8, 4, 1)
        col = mix(hexc(0xb5814a), hexc(0xd9ab6d), g); band = step(0.1, 0.5, np.sin(p[:, 0] * 0.95 + 1.6 * fbm(p, 0.5, 2, 6) + np.abs(a) * 0.9)); col = mix(col, hexc(0x7a4326), band * 0.7 * (1 - belly))
        col = mix(col, hexc(0xecd3a2), belly * 0.9); col = col * (0.72 + 0.4 * u * (1 - 0.4 * v))[:, None] if True else col
        col = np.where((p[:, 0] > -1.2)[:, None], mix(mix(hexc(0xa06a3a), hexc(0xd3a468), g), hexc(0x7a4326), step(0.5, 0.7, fbm(p, 1.0, 3, 9)) * 0.7), col)
        col = mix(col, hexc(0x5b4232), (o['tag'] == 3) * step(0, 1, g + 0.55)); col = mix(col, hexc(0xd9713a), (o['tag'] == 4) * 0.85); col = mix(col, hexc(0xf3e7c9), (o['tag'] == 8) * 0.95)
        col = mix(col, hexc(0x7d1f22), (o['cut'] == 7) * 0.9); col = mix(col, hexc(0x20140e), (o['cut'] == 9) * 0.9)
        return rgba(col, (o['tag'] == 4) * 1.0)
    m.paint = paint
    return m, dict(cell=0.11, tris=52000, reach=1.2, scale=1.0)

# ---------------------------------------------------------------- the Moon's crater beast: its head, and one tentacle (drawn six times)
def crater():
    m = Model('crater', k=0.8, soft=0.35); B = m.bone
    B('head', None, (0, 0, 0)); B('jaw', 'head', (2.0, 2.0, 0))
    m.ell('head', (0, 2.2, 0), (5.0, 5.2, 5.2), tag=1); m.ell('head', (-1.4, 5.0, 0), (3.6, 3.2, 3.9), tag=1); m.ell('head', (2.6, 5.3, 0), (2.2, 1.5, 3.2), k=1.0, tag=1)
    m.ell('jaw', (3.4, 0.6, 0), (2.7, 1.5, 3.4), k=0.4, tag=1); m.ell('head', (4.8, 2.0, 0), (2.6, 0.55, 3.0), k=0.3, cut=True, tag=7)
    m.ell('head', (4.55, 4.55, 0), (1.0, 1.25, 1.35), k=0.2, cut=True, tag=9); m.mark('eyeM', 'head', (3.75, 4.55, 0), 1.35)
    for s in (-1, 1):
        S = 'L' if s < 0 else 'R'; m.ell('head', (3.9, 5.2, s * 2.7), (0.7, 0.75, 0.8), k=0.15, cut=True, tag=9); m.mark('eye' + S, 'head', (3.35, 5.15, s * 2.5), 0.72)
        for j in range(4): m.spike('head', (5.3 - 0.35 * j - 0.1 * j * j, 2.45, s * (0.45 + 0.75 * j)), (5.35 - 0.35 * j - 0.1 * j * j, 1.6, s * (0.45 + 0.72 * j)), 0.3, 6, k=0.06, tag=8)
        for j in range(3): m.spike('jaw', (5.45 - 0.3 * j - 0.1 * j * j, 1.5, s * (0.85 + 0.75 * j)), (5.4 - 0.3 * j - 0.1 * j * j, 2.35, s * (0.85 + 0.72 * j)), 0.28, 6, k=0.06, tag=8)
    rng = np.random.default_rng(2)
    for i in range(26):                                                          # its hide is cratered like the Moon it hides in
        a, e = rng.uniform(0, 6.28), rng.uniform(0.15, 1.45)
        d = np.array([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)])
        if d[0] > 0.45 and abs(d[2]) < 0.75 and e < 1.0: continue
        c = np.array([-0.5, 3.2, 0]) + d * [5.3, 5.2, 5.4]; r = rng.uniform(0.35, 1.0); m.ell('head', c, r, k=0.35, cut=True, tag=5)
    m.mark('mouth', 'head', (5.0, 2.0, 0), 1.6)
    m.displace = lambda p, d: np.where(np.abs(d) < 0.9, -(fbm(p, 1.1, 4) - 0.5) * 0.5 + (1 - step(0, 0.2, (lambda w: w[1] - w[0])(worley(p, 1.4, 4)))) * 0.05, 0)
    m.paint = lambda o: skin(o, o['p'][:, 1] / 8)
    return m, dict(cell=0.12, tris=26000, reach=1.8, scale=1.0)

def skin(o, h):
    p = o['p']; g = fbm(p, 0.7, 4, 3); col = mix(hexc(0x5c5870), hexc(0x9a93a8), g); col = mix(col, hexc(0x74708a), step(0.5, 0.7, fbm(p, 2.0, 3, 5)) * 0.6)
    col = mix(col, hexc(0xb9b4bf), step(0.3, 0.9, o['n'][:, 1] + (g - 0.5)) * 0.5); d = worley(p, 0.9, 8); spot = (1 - step(0.16, 0.24, d[0])) * step(0.45, 0.55, d[2]) * (o['tag'] == 1) * (o['cut'] == 0)
    col = mix(col, hexc(0x58f0d0), spot * 0.95); col = mix(col, hexc(0xefe6d2), (o['tag'] == 8) * 0.95); col = mix(col, hexc(0x5d1c3a), (o['cut'] == 7) * 0.95); col = mix(col, hexc(0x241b2c), (o['cut'] == 9) * 0.9); col = mix(col, hexc(0x4e4a60), (o['cut'] == 5) * 0.5)
    return rgba(col, spot)

TEN = dict(n=16, gap=1.1)
def tentacle():
    m = Model('tentacle', k=0.3, soft=0.5); n, g = TEN['n'], TEN['gap']; r = lambda i: 1.25 * (1 - i / n) ** 0.85 + 0.12
    for i in range(n): m.bone(f't{i}', None if i == 0 else f't{i-1}', (0, i * g, 0))
    for i in range(n - 1): m.limb(f't{i}', (0, i * g, 0), (0, (i + 1) * g, 0), r(i), r(i + 1), k=0.05, tag=1)
    y = 1.2; j = 0
    while y < (n - 1.6) * g:
        rr = r(y / g)
        for s in (-1, 1):
            c = np.array([rr * 0.86, y + (0.25 * rr if s > 0 else -0.05), s * rr * 0.45]); m.ell(f't{int(y / g)}', c, (rr * 0.24, rr * 0.36, rr * 0.36), k=0.08, tag=2); m.ell(f't{int(y / g)}', c + [rr * 0.22, 0, 0], rr * 0.2, k=0.06, cut=True, tag=6)
        y += rr * 0.95; j += 1
    m.displace = lambda p, d: np.where(np.abs(d) < 0.5, -(fbm(p, 1.6, 3) - 0.5) * 0.18 * np.clip(1.2 - p[..., 1] / 17, 0.1, 1), 0)
    def paint(o):
        c = skin(o, o['p'][:, 1] / 17); c[:, :3] = mix(mix(c[:, :3], hexc(0xc99ab2), (o['tag'] == 2) * 0.8), hexc(0x7d4a66), (o['cut'] == 6) * 0.8); return c
    m.paint = paint
    return m, dict(cell=0.07, tris=13000, reach=0.7, scale=1.0)

# ---------------------------------------------------------------- Candy's giant gummy bear
def gummy():
    m = Model('gummy', k=0.7, soft=0.45); B = m.bone
    B('hips', None, (0, 3.0, 0)); B('chest', 'hips', (0, 6.6, 0)); B('head', 'chest', (0.3, 9.6, 0)); B('jaw', 'head', (1.6, 10.3, 0))
    m.ell('hips', (0.1, 4.0, 0), (3.5, 3.4, 3.7), tag=1); m.ell('chest', (0, 7.2, 0), (2.9, 2.9, 3.2), tag=1); m.ell('head', (0.5, 11.6, 0), (2.9, 2.75, 3.1), tag=2)
    m.ell('head', (2.7, 11.25, 0), (1.5, 0.95, 1.35), k=0.5, tag=2); m.ell('jaw', (2.5, 10.35, 0), (1.35, 0.62, 1.15), k=0.25, tag=2); m.ell('head', (4.05, 11.75, 0), (0.42, 0.36, 0.5), k=0.12, tag=3)
    m.ell('head', (3.3, 10.75, 0), (1.5, 0.17, 1.2), k=0.12, cut=True, tag=7); m.mark('mouth', 'head', (3.9, 10.75, 0), 1.0); m.mark('belly', 'hips', (0.2, 4.9, 0), 2.4)
    for S, s in SIDES:
        B('ear' + S, 'head', (0.2, 13.6, s * 1.9)); m.ell('ear' + S, (0.1, 14.2, s * 2.15), (0.85, 1.15, 1.15), k=0.4, tag=2); m.ell('ear' + S, (0.95, 14.3, s * 2.2), (0.5, 0.65, 0.65), k=0.3, cut=True, tag=6)
        m.mark('eye' + S, 'head', (2.95, 12.35, s * 1.25), 0.42)
        B('arm' + S, 'chest', (0.6, 8.0, s * 2.6)); B('fore' + S, 'arm' + S, (2.2, 6.9, s * 3.3)); B('hand' + S, 'fore' + S, (3.7, 6.0, s * 3.2))
        m.limb('arm' + S, (0.5, 8.0, s * 2.5), (2.2, 6.9, s * 3.3), 1.35, 1.2, tag=1); m.limb('fore' + S, (2.2, 6.9, s * 3.3), (3.7, 6.0, s * 3.2), 1.2, 1.1, tag=1); m.ell('hand' + S, (4.0, 5.9, s * 3.2), (1.15, 1.1, 1.15), k=0.4, tag=1)
        B('thigh' + S, 'hips', (0.6, 2.7, s * 1.9)); B('foot' + S, 'thigh' + S, (1.0, 1.3, s * 2.1)); m.limb('thigh' + S, (0.5, 2.8, s * 1.9), (1.0, 1.4, s * 2.1), 1.65, 1.4, tag=1); m.ell('foot' + S, (1.6, 1.05, s * 2.15), (1.8, 1.05, 1.4), k=0.5, tag=1)
        for j in (-1, 0, 1):
            m.ell('hand' + S, (5.0, 5.7, s * 3.2 + j * 0.62), (0.5, 0.42, 0.34), k=0.25, tag=1); m.ell('foot' + S, (3.2, 0.95, s * 2.15 + j * 0.75), (0.5, 0.5, 0.4), k=0.25, tag=1)
    m.ell('hips', (2.9, 4.3, 0), (0.9, 2.2, 2.0), k=0.6, tag=1)
    m.displace = lambda p, d: np.where(np.abs(d) < 0.8, -(fbm(p, 0.55, 2) - 0.5) * 0.16, 0)
    def paint(o):
        thin = 1 - step(0.8, 3.0, -np.minimum(o['m'].dist(o['p'] - o['n'] * 3.0), 0) + 0.0); col = mix(hexc(0xc20a22), hexc(0xf2303c), 0.65 * thin + 0.2 * (fbm(o['p'], 0.5, 2) - 0.3))
        col = mix(col, hexc(0x8f0a1e), (o['cut'] == 7) * 0.7); col = mix(col, hexc(0xb30d24), (o['tag'] == 3) * 0.6)
        return rgba(col, thin)
    m.paint = paint
    return m, dict(cell=0.13, tris=26000, reach=1.6, scale=1.1)

ALL = dict(mossback=mossback, icecrab=icecrab, serpent=serpent, crater=crater, tentacle=tentacle, gummy=gummy, cat=cat, tiger=tiger)
