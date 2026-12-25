"""
The giant cat (docs/handoffs/CREATURES.md): one body in a real house cat's proportions, and its coats. A coat is a list of
markings in COATS below; add or change one there and run bake.py cat. Units: 0.42 of a board unit each.
"""
import numpy as np
from sculpt import Model, fbm, step, mix, hexc

SIDES = (('L', -1), ('R', 1))
V = lambda *a: np.array(a, np.float32)

def bump(x, at, wide): return np.exp(-((x - at) / wide) ** 2)

# Where the tail's joints rest.
TAIL = [V(-20.6, 23.4, 0)]
for a in (0.1, -0.25, -0.5, -0.6, -0.5, -0.25, 0.05, 0.35, 0.6): TAIL.append(TAIL[-1] + 3.5 * V(-np.cos(a), np.sin(a), 0))
TAIL = np.array(TAIL, np.float32)
EYE = V(28.62, 31.9, 1.58)
# The head's own numbers are drawn a little small: it is swollen this much about this place.
BIG, NAPE = 1.12, V(23.5, 29.6, 0)
def at(x, y, z=0.0): return tuple(NAPE + BIG * (V(x, y, z) - NAPE))
def of(*r): return tuple(BIG * a for a in r)

def cat():
    m = Model('cat', k=2.0, soft=0.55); B = m.bone
    B('hips', None, (-14, 21, 0)); B('spine', 'hips', (-4, 21.6, 0)); B('chest', 'spine', (6, 21.3, 0)); B('neck', 'chest', (15.5, 23.2, 0)); B('head', 'neck', (23.5, 29.6, 0)); B('jaw', 'head', at(27.2, 28.0))
    # A deep narrow chest, a long loin, the belly tucked up before the thighs, shoulder blades standing a little proud.
    m.ell('chest', (7.5, 19.9, 0), (9.2, 5.9, 4.6), tag=1); m.ell('chest', (13.6, 20.3, 0), (4.9, 5.5, 4.0), tag=1)
    m.ell('spine', (-4.0, 20.6, 0), (9.6, 5.0, 4.3), tag=1); m.ell('hips', (-14.2, 20.9, 0), (6.4, 4.9, 4.1), tag=1)
    m.limb('spine', (-13.4, 20.9, 0), (8.0, 20.7, 0), 4.85, 5.1, k=3.0, tag=1)   # one even line of back and belly through all three
    m.limb('neck', (14.2, 22.4, 0), (22.2, 28.9, 0), 5.0, 3.6, k=2.6, tag=1)
    # Head: a round skull, a short straight nose from a flat brow, full cheeks, whisker pads that close over a small chin.
    def ball(b, c, r, turn=(0, 0, 0), k=1.0, **o): m.ell(b, at(*c), of(*r), turn, k=k * BIG, **o)
    def rod(b, a, c, ra, rb, k=1.0, **o): m.limb(b, at(*a), at(*c), ra * BIG, rb * BIG, k=k * BIG, **o)
    ball('head', (25.4, 31.5, 0), (4.3, 3.6, 3.9), k=1.6, tag=2)
    ball('head', (27.0, 32.75, 0), (2.55, 2.55, 3.0), k=1.3, tag=2)   # the forehead, round and steep over the eyes
    rod('head', (28.2, 32.2, 0), (30.95, 29.95, 0), 1.5, 1.0, k=1.4, tag=2); ball('head', (31.75, 29.7, 0), (0.36, 0.32, 0.5), k=0.3, tag=3)
    rod('jaw', (26.8, 28.0, 0), (30.1, 27.45, 0), 1.4, 0.7, k=0.8, tag=2, flat=(1, 0.8)); ball('jaw', (30.45, 27.3, 0), (0.86, 0.6, 0.62), k=0.6, tag=4)
    m.mark('mouth', 'head', at(31.6, 27.9), 1.0); m.mark('nose', 'head', at(32.05, 29.7), 0.6); m.mark('tongue', 'jaw', at(29.2, 27.6), 1.0)
    for S, s in SIDES:
        ball('head', (26.6, 30.35, s * 2.1), (2.7, 2.15, 2.1), (s * 0.45, 0, 0), k=1.3, tag=2); rod('jaw', (26.0, 28.7, s * 1.75), (29.5, 27.7, s * 0.4), 1.25, 0.6, k=1.0, tag=2); ball('head', (30.45, 28.85, s * 0.72), (1.6, 0.86, 1.02), k=0.95, tag=4)
        ball('head', (30.9, 28.08, s * 0.5), (2.3, 0.085, 0.72), turn=(s * 0.5, 0, 0), k=0.08, cut=True, tag=7)   # the mouth: from under the nose, down and out below each pad
        # The eye's opening is an almond, higher at its outer end, with a lid above and below.
        rod('head', (29.8, 32.65, s * 0.9), (28.4, 32.9, s * 2.7), 0.52, 0.42, k=0.8, tag=2); rod('head', (29.8, 31.1, s * 1.2), (28.7, 31.1, s * 2.7), 0.42, 0.4, k=0.7, tag=2)
        ball('head', (EYE[0] + 0.95, EYE[1], s * (EYE[2] + 0.14)), (1.4, 0.63, 0.8), turn=(-s * 0.26, -s * 0.3, 0), k=0.12, cut=True, tag=9); m.mark('eye' + S, 'head', at(EYE[0] - 0.42, EYE[1], s * (EYE[2] + 0.02)), 1.42 * BIG)
        rod('head', (29.55, 31.85, s * 1.45), (29.95, 31.45, s * 0.85), 0.38, 0.08, k=0.1, cut=True, tag=9); rod('head', (29.1, 31.98, s * 2.05), (28.5, 32.22, s * 2.7), 0.5, 0.12, k=0.1, cut=True, tag=9)
        B('ear' + S, 'head', at(24.8, 34.0, s * 2.6)); e = 'ear' + S
        rod(e, (24.7, 33.9, s * 2.65), (24.0, 37.6, s * 4.2), 2.15, 0.35, k=0.7, tag=5, flat=(0, 0.38)); rod(e, (25.85, 34.6, s * 2.95), (24.75, 37.0, s * 4.05), 1.6, 0.25, k=0.25, cut=True, tag=6, flat=(0, 0.55))
        # Fore leg: shoulder, elbow by the ribs, straight forearm, wrist, a neat round paw.
        B('armA' + S, 'chest', (13.4, 19.0, s * 3.1)); B('armB' + S, 'armA' + S, (9.9, 12.8, s * 3.6)); B('armC' + S, 'armB' + S, (11.5, 3.3, s * 3.85)); a, b, c = 'armA' + S, 'armB' + S, 'armC' + S
        m.ell('chest', (10.6, 23.2, s * 2.5), (3.3, 3.0, 1.5), k=1.6, tag=1); m.ell(a, (12.4, 18.2, s * 3.2), (3.2, 4.6, 1.85), (0, 0, -0.35), k=1.7, tag=1); m.limb(a, (12.6, 16.8, s * 3.4), (10.1, 13.0, s * 3.6), 2.2, 1.65, k=1.2, tag=1)
        m.limb(b, (10.0, 12.9, s * 3.6), (11.1, 8.0, s * 3.75), 1.65, 1.4, k=0.7, tag=1); m.limb(b, (11.1, 8.0, s * 3.75), (11.6, 3.4, s * 3.85), 1.4, 1.12, k=0.7, tag=1); m.ell(c, (12.6, 1.55, s * 3.9), (2.05, 1.45, 1.6), k=0.9, tag=1)
        # Hind leg: a big thigh, the knee forward by the belly, the hock well back, a long foot.
        B('legA' + S, 'hips', (-15.8, 20.2, s * 2.9)); B('legB' + S, 'legA' + S, (-11.2, 12.6, s * 4.1)); B('legC' + S, 'legB' + S, (-19.4, 7.2, s * 4.2)); B('legD' + S, 'legC' + S, (-17.4, 1.7, s * 4.3)); a, b, c, d = ('leg%s%s' % (q, S) for q in 'ABCD')
        m.ell(a, (-14.6, 17.4, s * 3.1), (4.5, 5.6, 2.25), (0, 0, 0.4), k=1.8, tag=1); m.limb(a, (-14.0, 15.6, s * 3.6), (-11.5, 12.7, s * 4.1), 2.7, 1.95, k=1.2, tag=1)
        m.limb(b, (-11.6, 12.5, s * 4.1), (-15.6, 9.6, s * 4.2), 1.95, 1.6, k=0.8, tag=1); m.limb(b, (-15.6, 9.6, s * 4.2), (-19.2, 7.2, s * 4.2), 1.6, 1.05, k=0.7, tag=1)
        m.limb(c, (-19.3, 7.1, s * 4.2), (-17.5, 1.9, s * 4.3), 1.05, 1.0, k=0.6, tag=1); m.ell(d, (-16.0, 1.4, s * 4.3), (2.4, 1.3, 1.5), k=0.9, tag=1)
        for x0, q, z0 in ((13.9, c.replace('leg', 'arm'), 3.9), (-14.3, d, 4.3)):
            for z in (-1.08, -0.37, 0.37, 1.08): m.ell(q, (x0 + 0.35 - 0.42 * z * z, 1.0, s * z0 + z), (0.95, 0.86, 0.46), k=0.16, tag=1)
    for i in range(9): B(f'tail{i}', 'hips' if i == 0 else f'tail{i-1}', TAIL[i]); m.limb(f'tail{i}', TAIL[i], TAIL[i + 1], 1.35 - 0.07 * i, 1.28 - 0.07 * i, k=0.12 if i else 1.6, tag=6)
    m.dim = 0.42
    m.flow, m.paint, m.fine = lie, coat(**COATS[FIRST]), ((28.4, 31.5, 0), 8, 2.0)
    m.coats = {k: coat(**c) for k, c in COATS.items() if k != FIRST}
    return m, dict(cell=0.21, tris=58000, reach=3.2, scale=0.42)

def lie(p, W):
    """Which way the fur lies: back from the nose, back along the body and down its sides, down the legs, along the tail."""
    m, _ = _model(); g = np.zeros_like(p); y, z = p[:, 1], p[:, 2]
    away = (p - V(*at(32.2, 30.3))) * V(1, 0.8, 0.9); away /= np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-3)
    front = step(9, 14.5, p[:, 0]); body = np.stack([-1 + 0.75 * front, -0.15 - 0.6 * step(25, 17, y) - 0.7 * front, 0.12 * np.sign(z)], 1); leg = np.stack([-0.3 * np.ones_like(y), -np.ones_like(y), 0 * y], 1)
    for i, name in enumerate(m):
        f = away if name in ('head', 'jaw') else V(-0.25, 1, 0)[None] if name.startswith('ear') else V(1, -0.25, 0)[None] if name[:4] in ('armC', 'legD') else leg if name[:3] in ('arm', 'leg') else (TAIL[int(name[4]) + 1] - TAIL[int(name[4])])[None] / 3.5 if name.startswith('tail') else V(-0.5, -1, 0)[None] if name == 'neck' else body
        g += W[:, i:i + 1] * f
    return g
_names = None
def _model():
    global _names
    if _names is None:
        _names = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw']
        for S, _ in SIDES: _names += ['ear' + S, 'armA' + S, 'armB' + S, 'armC' + S, 'legA' + S, 'legB' + S, 'legC' + S, 'legD' + S]
        _names += [f'tail{i}' for i in range(9)]
    return _names, None

FIRST = 'plume'      # the coat saved with the body

# ---------------------------------------------------------------- Coats
def coat(base, ground=None, stripe=0x000000, stripes=0.0, blotch=False, white=(), patches=(), nose=0xc4736c, ear=0xd6a398, liner=0x17110e, pale=0.0, fluff=1.0, snow=0xf1ece4, smoke=0.0, saddle=0.0, tight=1.12, tail=1.0, rings=1.0, ruff=1.0, bridge=0.3, crown=1.0, gold=None, pads=0.9, dots=0.0, tears=0.0, tufts=0.32, bands=0.0):
    """
    base, ground: the coat's two mixed hairs. stripe, stripes: a tabby's dark color and how strong (blotch: broad swirls, not thin stripes).
    white: markings in white, each (where, how far): bib, belly, socks (height), mitts (front only), boots (back only), muzzle, blaze (half width), tip.
    patches: [(color, how much of the body, seed)] for a tortoiseshell or calico. pale: how light a tabby's chin, eye rings and belly are.
    fluff: how long the fur is. smoke: darker face, ears, legs and tail (points).
    tight: how close together the stripes are. tail: how bushy the tail is (cat.ts lengthens the fur to match); rings: how strong its rings are.
    ruff: how much longer the fur is round the neck and cheeks. bridge: how brown the nose's bridge is. crown: how dark the top of the head is.
    gold: the ruff's own color, if it has one.
    saddle: a tabby's back darkened, fading down the sides. pads: how light the whisker pads are. dots: how dark the rows of whisker spots are.
    tears: how dark the lines are from the eye's two corners. tufts: how long the hair in the ears is.
    bands: how dark and close the rings on the legs are, down over the paws to dark toes.
    """
    white = dict(white); tailfur = tail
    def paint(o):
        p, t, c, n = o['p'], o['tag'], o['cut'], o['n'];  w = fbm(p, 0.17, 3, 4) - 0.5; fine = fbm(p, 1.3, 3, 7); head = (t == 2) | (t == 3) | (t == 4) | (t == 5); x, y, z = np.where((head | (c > 0))[:, None], NAPE + (p - NAPE) / BIG, p).T; az = np.abs(z); body = (t == 1); tail = t == 6
        ones = np.ones(len(p), np.float32); col = mix(hexc(base), hexc(ground if ground is not None else base), np.clip(fine * 1.6 - 0.3, 0, 1))
        for color, much, seed in patches: q = fbm(p, 0.13, 3, seed) + 0.08 * (fine - 0.5); col = mix(col, hexc(color), step(1 - much - 0.02, 1 - much + 0.02, 0.5 + (q - 0.5) * 1.9) * np.where(head, 0.15, 1))
        legs = body & (y < 14.5); torso = body & ~legs; wob = w * 6
        if stripes:
            if blotch: s1 = step(0.5, 0.62, 0.5 + 0.5 * np.sin(x * 0.42 + 2.2 * np.sin(y * 0.42 + w * 5) + w * 5))
            else: s1 = step(-0.05, 0.45, np.sin((x + wob + 0.3 * (y - 20) * np.sign(x + 2)) * tight)) * (0.45 + 0.55 * step(0.36, 0.52, fbm(p * V(1, 0.5, 1), 0.33, 2, 13)))
            s1 = s1 * step(14.6, 17.0, y + wob * 0.3); spine = (1 - step(0.5, 1.5, az + 0.7 * (fine - 0.5))) * (n[:, 1] > 0.3) * (x < 15)
            s2 = step(0.1, 0.55, np.sin((y + wob * 0.5 + 0.3 * az) * 1.7)) * step(3.0, 4.2, y) * (0.55 + 0.45 * step(0.4, 0.55, fine))
            if bands: s2 = np.maximum(step(0.1, 0.5, np.sin((y + wob * 0.25 + 0.2 * az + 0.15 * x) * 2.3)) * (0.7 + 0.3 * step(0.35, 0.55, fbm(p, 0.7, 2, 19))) * step(0.9, 2.4, y), step(1.3, 0.5, y + 0.6 * (fine - 0.5))) * bands
            st = np.where(torso, np.maximum(s1, spine), np.where(legs, s2 * 0.8, 0)); neck = torso & (x > 15.5); st = np.where(neck, step(0.2, 0.6, np.sin((x * 0.75 + y) * 0.95 + wob * 0.6)) * (0.75 if ruff <= 1 else 0.3), st)
            d = np.linalg.norm(p[:, None] - TAIL[None], axis=-1); i = np.minimum(d.argmin(1), 8); q = TAIL[i]; dirs = TAIL[i + 1] - q; along = i + np.einsum('ij,ij->i', p - q, dirs) / 12.25
            st = np.where(tail, np.maximum(step(0.1, 0.5, np.sin(along * 4.4 + w)) * rings, step(4.5 + 3 * rings, 7.8 + 0.4 * rings, along)), st)
            # The M on the brow and the lines over the crown, the line back from the eye, the one across the cheek.
            brow = step(32.5, 33.2, y); mm = step(0.2, 0.55, np.cos((az - 0.45) * (7.2 - 1.6 * step(33, 35.5, y)) + wob * 0.2)) * (az < 2.6) * brow * (x > 21); out = az - 3.0
            cheek = np.clip(bump(y, 31.7 - 0.25 * out - 0.1 * (28 - x), 0.36) * step(2.9, 3.4, az) * (x < 28.7) + 0.85 * bump(y, 29.7 - 0.3 * (28 - x), 0.24) * step(2.6, 3.4, az) * (x < 28.5), 0, 1); side = (t == 2) & (x < 24.5) & (y < 33); lines = step(0.3, 0.7, np.sin(x * 1.9 + y * 0.5 + wob * 0.3))
            st = np.where(t == 2, np.maximum(np.maximum(mm * 1.1, cheek * 1.15), side * lines * 0.75), st); st = np.where(t == 5, (0.3 + 0.5 * (saddle > 0)) * step(34.6, 35.8, y) + 0.5 * step(36.8, 38.0, y), st)
            if saddle: st = np.maximum(st, saddle * np.where(torso, step(22.2, 25.5, y + wob * 0.4 - 1.5 * (x > 15)) * (x < 20), np.where(tail, 0.15, (t == 2) * crown * step(33.5, 34.9, y + 0.15 * (28 - x) + 0.5 * fine))) * (0.65 + 0.6 * fine))
            col = mix(col, hexc(stripe), np.clip(st, 0, 1) * stripes)
        if bands: col = col * (1 - legs * (0.1 - 0.5 * (fine - 0.5)) * bands)[:, None]
        if gold: col = mix(col, hexc(gold), np.where(body, step(13, 17, x) * step(27.5, 24, y) * (1 - 0.6 * np.clip(st, 0, 1)), (t == 2) * step(27, 25, x) * step(2.6, 3.8, az) * step(32.5, 30, y) * 0.35) * 0.7)
        if smoke:
            far = np.where(tail, 1.0, np.where(legs, 1 - step(3, 13, y), np.where(t == 5, 1.0, np.where(head, step(26.5, 29.5, x), 0)))); col = mix(col, hexc(stripe), far * smoke)
        ring = bump(np.sqrt((y - EYE[1]) ** 2 + ((az - EYE[2] - 0.1) * 0.8) ** 2), 1.12, 0.26) * (x > 27.4) * (t == 2)
        if pale:
            light = mix(col, V(1, 0.96, 0.9), 0.72 * ones); under = body * (1 - step(-0.75, -0.1, n[:, 1])) * (y > 13); col = col + (light - col) * np.clip(np.maximum.reduce([ring * 0.6, (t == 4) * np.where(y > 28.2, pads, 0.95), (t == 2) * (1 - step(27.6, 28.7, y)) * step(25.5, 28, x) * step(2.0, 0.8, az), under * 0.75]), 0, 1)[:, None] * pale
        if head.any() and stripes: col = mix(col, hexc(ground if ground is not None else base) * V(0.62, 0.59, 0.56), (t == 2) * step(1.1, 0.55, az + 0.25 * (fine - 0.5)) * step(28.9, 30.0, x) * step(32.6, 31.4, y) * bridge)
        # White markings, each with a soft uneven edge.
        e = (fine - 0.5) * 1.4 + wob * 0.15; wh = 0 * x; soft = lambda d: step(-0.22, 0.22, d)
        for where, far in white.items():
            if where == 'bib': k = body * soft((x - 15.2 + 0.25 * (19 - y)) + e) * soft(far + 20 - y + e) * (y > 12.5) * soft(3.5 - az + e) + (t == 2) * (y < 29.2) * soft(28.4 - y + e) * (x < 28) * soft(1.6 - az + e)
            elif where == 'locket': k = body * (x > 15) * soft(far - np.sqrt(az ** 2 + ((y - 19.8) * 0.6) ** 2) + e * 1.2)
            elif where == 'chin': k = (y < 28.25) * ((t == 4) | (t == 2)) * soft(x - 28.8 + e) * soft(1.05 - az + e * 0.6)
            elif where == 'belly': k = body * soft(14.5 + far - y + e) * (y > 12) * (n[:, 1] < 0.35) * soft(np.where(np.abs(x) < 8, 3.6, 2.0) - az + e)
            elif where in ('socks', 'mitts', 'boots'): k = body * soft(far - y + e * 0.8) * ((x > 0) if where == 'mitts' else (x < 0) if where == 'boots' else 1)
            elif where == 'muzzle': k = np.maximum((t == 4) * 1.0, (t == 2) * soft(28.2 + far - y + e * 0.5) * soft(x - 27.2 + e))
            elif where == 'blaze': k = (t == 2) * (x > 26) * soft(far * (1 - step(30, 34.6, y)) + 0.05 - az + e * 0.25) * (y > 29)
            elif where == 'tip': k = tail * soft(p[:, 0] * -1 - (-TAIL[-1][0]) + 3.5 + far)
            else: raise ValueError(where)
            wh = np.maximum(wh, k)
        col = mix(col, hexc(snow), np.clip(wh, 0, 1))
        # The rows of spots its whiskers grow from, and the lines from the eye's corners: down beside the nose, and back over the cheek.
        if dots: col = mix(col, hexc(liner), (t == 4) * (y > 28.3) * (az > 0.7) * np.maximum.reduce([bump(y, 29.25 - 0.34 * i + 0.1 * (az - 1), 0.075) for i in range(3)]) * step(0.1, 0.7, np.sin(x * 9 + y * 5)) * dots)
        if tears:
            down = bump(az, 0.72 + 0.1 * (y - 30.6), 0.17) * step(29.7, 30.3, y) * step(31.6, 31.1, y) * (x > 28.9); back = bump(y, 32.0 - 0.32 * (28.4 - x), 0.24 + 0.05 * (28.4 - x)) * step(28.6, 28.2, x) * step(24.6, 26.0, x) * (az > 2.2); col = mix(col, hexc(liner), (t == 2) * np.clip(np.maximum(down * 0.8, back), 0, 1) * tears)
        # Skin: nose, inside of the ears, mouth, lids; dark lines down from the nose to the lip.
        col = mix(col, hexc(nose), (t == 3) * 0.97); col = mix(col, hexc(ear), (c == 6) * (0.6 + 0.3 * step(35.0, 36.5, y)) * (0.75 + 0.5 * fine)); col = mix(col, hexc(0x5a2526), (c == 7) * 0.95); col = mix(col, hexc(liner), (c == 7) * np.maximum(step(30.4, 30.9, x), step(0.5, 0.62, az)) * 0.85)
        if pale: col = mix(col, V(0.62, 0.59, 0.56), (c == 7) * step(1.0, 1.3, az) * 0.95)   # its corners close to a line, with no dark pit
        rim = bump(np.sqrt(((y - EYE[1] - 0.2 * (az - EYE[2])) / 0.7) ** 2 + ((az - EYE[2] - 0.16) / 0.9) ** 2), 1.0, 0.13) * (x > 27.6) * (t == 2); col = mix(col, hexc(liner), np.maximum((c == 9) * 1.0, rim * 0.55)); col = mix(col, hexc(liner), (t == 4) * bump(az, 0, 0.1) * (y > 28.4) * 0.6)
        col = mix(col, hexc(liner), (t == 3) * step(0.62, 1.0, (az / 0.52) ** 2 + ((y - 29.82) / 0.36) ** 2 + 0.5 * (y < 29.6) * az) * 0.75)
        nostril = (t == 3) * bump(az, 0.36, 0.12) * bump(y, 29.6, 0.12); col = mix(col, hexc(0x2a1414), nostril * 0.9)
        # How long the fur is where: short on the face and paws, longer on the ruff, belly, back of the thighs and tail.
        f = np.where(head, 0.30, np.where(tail, 0.95, 0.72)); f = np.where(t == 2, 0.22 + 0.55 * step(26.8, 23, x), f); f = np.where((t == 2) & (y > 33.2) & (az > 1.2) & (x < 27), 0.07, f); f = np.where(t == 4, 0.12, f); f = np.where(t == 5, 0.2, f); f = np.where(legs, np.minimum(0.72, 0.18 + 0.045 * y), f)
        f = np.where(torso, f + 0.28 * step(13.5, 17, x) * step(25, 21, y) + 0.2 * (n[:, 1] < -0.5), f); f = f * (1 + (ruff - 1) * np.where(body, step(11, 16, x) * step(12.5, 16, y), 0.7 * (t == 2) * step(26, 23.5, x) * step(2.8, 4.0, az) * step(33, 30.5, y))); f = f * np.where(head | legs, 1, np.where(tail, max(fluff, tailfur), fluff))
        f = f * (1 - 0.95 * bump(np.sqrt((y - EYE[1]) ** 2 + ((az - EYE[2] - 0.1) * 0.8) ** 2), 0, 1.2) * (x > 27.2)); f = np.where((t == 3) | (c == 7) | (c == 9), 0, np.where(c == 6, tufts, f)); f = np.where((y < 0.5), 0, f)
        return np.c_[col, np.sqrt(np.clip(f * 0.8 / max(1, tailfur, ruff * fluff), 0, 1))]   # its root, so that short fur keeps its fineness
    return paint

COATS = dict(
    # A gray-brown mackerel tabby with long soft fur, a dark back, a pale plume of a tail that ends dark, a white chin and a small white spot on the chest.
    plume=dict(base=0x6a6054, ground=0x9c8f7a, stripe=0x14110f, stripes=0.92, saddle=0.85, tight=1.5, tail=3.3, rings=0.12, pale=0.85, pads=0.8, dots=0.8, tears=0.6, tufts=0.85, bands=0.9, snow=0xd9d2c8, nose=0x80564c, ear=0xe0d2c4, fluff=2.0, white=(('locket', 1.7), ('chin', 0))),
    # Black and sleek, a little rusty in the sun, with a small white patch on the chest.
    black=dict(base=0x100f10, ground=0x1c1a1a, nose=0x1a1515, ear=0x5e4640, liner=0x0a0808, fluff=0.6, patches=((0x1a1312, 0.32, 21),), white=(('locket', 2.3),)),
    # A gray tabby with soft stripes and a darker back; white throat, belly and paws.
    silver=dict(base=0x5c5a5b, ground=0x8d857c, stripe=0x2a2728, stripes=0.72, saddle=0.7, tight=1.3, rings=0.4, crown=0.35, pale=0.8, bridge=0.55, tears=0.35, tufts=0.4, nose=0x8a5c54, ear=0xe6d6cf, white=(('bib', 3), ('chin', 0), ('belly', 1.6), ('socks', 3.4))),
    # A big brown tabby: a lion's ruff, a black crown and ears, a brown nose, dark paws.
    lion=dict(base=0x4d4237, ground=0x7a6b56, stripe=0x120e0b, stripes=0.92, saddle=0.95, tight=1.4, tail=2.6, rings=0.5, ruff=1.55, gold=0x7d6850, fluff=2.2, bridge=0.8, crown=1.0, pale=0.75, pads=0.8, dots=0.9, tears=1.0, tufts=0.9, bands=1.0, snow=0xcfc7bc, nose=0x6a4840, ear=0xdccfc0, white=(('chin', 0),)),
)

# ---------------------------------------------------------------- A stuffed tiger on the same bones
def tiger():
    """A plush tiger, stuffed and seamed: a big round head, stubby legs, white ears, muzzle and belly, button eyes and a stitched smile."""
    m = Model('tiger', k=1.2, soft=0.7); cat_, _ = cat(); m.bones = cat_.bones
    m.ell('chest', (7.5, 19.4, 0), (9.0, 6.6, 6.0), k=2.5, tag=1); m.ell('spine', (-4, 19.6, 0), (9.5, 6.4, 6.0), k=2.5, tag=1); m.ell('hips', (-13.6, 19.8, 0), (7.4, 6.6, 6.0), k=2.5, tag=1); m.limb('neck', (14.5, 21.5, 0), (21, 28, 0), 4.6, 4.0, k=1.5, tag=1)
    m.ell('head', (25.6, 31.6, 0), (6.9, 6.3, 6.9), tag=2); m.ell('head', (31.4, 29.5, 0), (3.3, 2.9, 3.6), k=0.5, tag=4); m.ell('jaw', (30.2, 27.3, 0), (2.6, 1.5, 2.5), k=0.7, tag=4)
    m.ell('head', (33.6, 31.5, 0), (1.35, 1.0, 1.7), k=0.4, tag=3); m.mark('mouth', 'head', (34.6, 28.6, 0), 1.0); m.mark('nose', 'head', (34.6, 31.4, 0), 0.6); m.mark('tongue', 'jaw', (31, 27.6, 0), 1.0)
    for S, s in SIDES:
        m.mark('eye' + S, 'head', (31.75, 33.5, s * 2.7), 0.8); e = 'ear' + S
        m.ell(e, (24.6, 36.8, s * 5.0), (1.3, 3.0, 3.0), (s * 0.5, 0, 0), k=0.8, tag=5); m.ell(e, (25.9, 36.9, s * 5.1), (0.9, 2.1, 2.1), (s * 0.5, 0, 0), k=0.3, cut=True, tag=6)
        a, b, c = 'armA' + S, 'armB' + S, 'armC' + S; m.limb(a, (12.8, 17.5, s * 3.6), (10.2, 12.9, s * 3.8), 3.4, 2.9, k=1.6, tag=1); m.limb(b, (10.1, 12.8, s * 3.8), (11.5, 4, s * 3.9), 2.8, 2.5, tag=1); m.ell(c, (12.4, 2.3, s * 3.9), (3.3, 2.3, 2.6), tag=1)
        a, b, c, d = ('leg%s%s' % (q, S) for q in 'ABCD'); m.limb(a, (-14.8, 17.5, s * 3.6), (-11.6, 12.8, s * 4.2), 4.0, 3.0, k=1.8, tag=1); m.limb(b, (-11.6, 12.6, s * 4.2), (-19, 7.4, s * 4.3), 2.9, 2.5, tag=1); m.limb(c, (-19.2, 7.2, s * 4.3), (-17.6, 2.8, s * 4.3), 2.45, 2.4, tag=1); m.ell(d, (-16, 2.2, s * 4.3), (3.4, 2.2, 2.6), tag=1)
    for i in range(9): m.limb(f'tail{i}', TAIL[i], TAIL[i + 1], 1.5, 1.5, k=0.5 if i else 1.4, tag=6)
    m.flow, m.dim, m.fine = lie, 0.5, ((29.0, 31.0, 0), 8, 1.5)
    def paint(o):
        p, t, c, n = o['p'], o['tag'], o['cut'], o['n']; x, y, z = p.T; az = np.abs(z); wob = (fbm(p, 0.2, 3, 4) - 0.5) * 6; fine = fbm(p, 1.5, 2, 7)
        col = mix(hexc(0xc8452a), hexc(0xdb5c3a), fine); legs = (t == 1) & (y < 13); gap = step(0.38, 0.5, fbm(p * V(1, 0.45, 1), 0.3, 2, 13)); black = hexc(0x15131a)
        st = np.where(legs, np.sin((y + 0.35 * x + wob * 0.6) * 1.8), np.where(t == 2, np.sin((y * 0.35 + (x * 0.94) + wob * 0.5) * 2.3), np.where(t == 6, np.sin((x + wob * 0.2) * 1.5), np.sin((x + wob * 0.8 + 0.3 * (y - 20)) * 1.45)))); face = (t == 2) * step(28.5, 30, x) * (1 - step(3.0, 3.8, az)) * (1 - step(35, 35.8, y)); col = mix(col, black, step(0.25, 0.5, st) * gap * (1 - face))
        e = (fine - 0.5) * 0.5; cream = hexc(0xf0e8da); white = np.maximum.reduce([(t == 4) * 1.0, (t == 5) * 1.0, (c == 6) * 1.0, (t == 1) * step(-0.15, 0.15, 2.5 - az + e) * (y > 12.5) * step(-0.3, 0.3, 21.5 - y + 0.4 * (x - 14)) * ((n[:, 1] < 0.1) | (x > 15)) * (x > -14)]); col = mix(col, cream, white)
        col = mix(col, black, np.maximum((t == 3) * 1.0, (t == 4) * bump(az, 0, 0.13) * step(29.0, 29.3, y) * (y < 31.2)))                       # the nose, and the stitch down from it
        smile = (t == 4) * bump(y, 28.75 + 0.32 * az ** 1.5 * 0.55, 0.14) * (az < 1.75) * (x > 30.5); dots = (t == 4) * np.maximum.reduce([bump(np.hypot(az - a, y - b), 0, 0.2) for a, b in ((1.5, 30.4), (2.1, 30.7), (2.0, 30.0))]) * (x > 31); col = mix(col, black, np.maximum(smile, dots))
        near = bump(np.sqrt((y - 33.5) ** 2 + (az - 2.7) ** 2), 0, 1.0) * (x > 29); col = mix(col, black, near * 0.6)
        return np.c_[col, np.sqrt(np.where(t == 3, 0.06, np.where(t == 4, 0.12, np.where((t == 5) | (c == 6), 0.45, 0.22))) * (1 - near))]
    m.paint = paint
    return m, dict(cell=0.26, tris=34000, reach=3.2, scale=0.42)
