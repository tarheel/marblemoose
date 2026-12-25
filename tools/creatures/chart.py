"""
Lays a cat's photograph out for its coat (docs/handoffs/CREATURES.md): python3 tools/creatures/chart.py <recipe.json> <coat>
writes public/creatures/cat-<coat>-face.webp. The recipe and the photograph stay out of the repository.
Recipe: {"face": photo, "points": [[name, x, y] ...] (places in the photo, see PLACES), "cut": [[x, y] ...] (round the cat's face, nothing else),
"patch": [{"photo", "at": [x, y], "to": [[x, y, flip] ...], "size", "turn", "round": [w, h], "gain"} ...] (an eye from another photo),
"eye": {"from": "L" or "R", "at": [x, y], "half" (its half width), "level" (how far the head leans), "face" (as in cat.ts), "size" (its half width on the skull), "wide", "tall", "turn", "gain", "long" (drawn out sideways), "tilt", "high" (of its half width), "drop" and "lift" (the lids), "pupil", "dim", "line" (how dark the inner corner is)}, "under": another recipe, "heal": [[x, y, radius, dx, dy] ...], "gain": [r, g, b]}.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import map_coordinates, gaussian_filter

OUT = Path(__file__).resolve().parents[2] / 'public/creatures'
N, WIDE, TALL, LOW = 1024, 13.0, 14.0, 24.5
# Places on the shared head, in cat.py's units: height, side (+ is on the left of a photo of its face), and whether it is the widest place at that height.
PLACES = dict(eyeL=(31.9, 1.72), eyeR=(31.9, -1.72), innerL=(31.42, 0.78), innerR=(31.42, -0.78), outerL=(32.22, 2.72), outerR=(32.22, -2.72), topL=(32.5, 1.72), topR=(32.5, -1.72), underL=(31.28, 1.72), underR=(31.28, -1.72),
    nose=(29.72, 0), wingL=(29.7, 0.5), wingR=(29.7, -0.5), philtrum=(29.3, 0), lip=(28.32, 0), cornerL=(27.75, 1.15), cornerR=(27.75, -1.15), chin=(26.6, 0), crown=(35.0, 0), brow=(33.4, 0),
    earInL=(35.0, 1.6), earInR=(35.0, -1.6), earOutL=(33.0, 9), earOutR=(33.0, -9), tipL=(37.75, 4.2), tipR=(37.75, -4.2), cheekL=(30.6, 9), cheekR=(30.6, -9), jawL=(28.4, 9), jawR=(28.4, -9))

def skin():
    """The shared body's places, in the head's units."""
    b = (OUT / 'cat.bin').read_bytes(); n = struct.unpack('<I', b[4:8])[0]; h = json.loads(b[8:8 + n]); q = np.frombuffer(b, '<u2', h['verts'] * 3, 8 + n).reshape(-1, 3) / 65535
    p = (np.array(h['lo']) + q * (np.array(h['hi']) - h['lo'])) / 0.42; o = np.array([23.5, 29.6, 0]); p = o + (p - o) / 1.12; return p[p[:, 0] > 23.6]
def across(x, z): return z * (1 + 0.5 * np.maximum(0, 27 - x) / (np.abs(z) + 1.5))
def place(p, y, z):
    near = p[np.abs(p[:, 1] - y) < 0.3]
    if abs(z) > 8: s = np.sign(z); q = near[(near[:, 0] > 24.8)]; q = q[np.argmax(q[:, 2] * s)]; return across(q[0], q[2]), y
    q = near[np.abs(near[:, 2] - z) < 0.3]; return across(q[:, 0].max(), z), y

def face(r, coat):
    im = ImageOps.exif_transpose(Image.open(r['face'])).convert('RGB'); x0, y0, x1, y1 = r.get('crop', (0, 0, *im.size)); im = im.crop((x0, y0, x1, y1)); k = r.get('scale', 1); p = skin()
    at = {**PLACES, **{n: tuple(v) for n, v in r.get('places', {}).items()}}; chart = np.array([place(p, *at[n]) for n, *_ in r['points']]); photo = np.array([[x * k, y * k] for _, x, y in r['points']])
    warp = RBFInterpolator(chart, photo, kernel='thin_plate_spline', smoothing=r.get('smooth', 0.002))
    m = 129; gu, gv = np.meshgrid(np.linspace(-WIDE / 2, WIDE / 2, m), np.linspace(LOW + TALL, LOW, m)); uv = warp(np.c_[gu.ravel(), gv.ravel()]).reshape(m, m, 2)
    big = np.stack([np.asarray(Image.fromarray(uv[..., i].astype(np.float32)).resize((N, N), Image.BICUBIC)) for i in (0, 1)])
    # The one eye that is laid on both sides keeps its proportions and is held level, whatever the fit does to the face round it.
    e = r.get('eye'); yy, xx = np.mgrid[0:N, 0:N]; sx = (xx + 0.5) / N * WIDE - WIDE / 2; sy = LOW + TALL - (yy + 0.5) / N * TALL
    if e:
        cy, cz = at['eye' + e['from']]; c, q = np.cos(e.get('level', 0)), np.sin(e.get('level', 0)); one = e['half'] * k / (e['size'] * e['face']); u, v = (sx - cz) * e['face'] * one / e.get('long', 1), (cy - sy) * one; w = np.clip((1.0 - np.hypot((sx - cz) / 1.8, (sy - cy) / 1.35)) * 2.2, 0, 1); w = w * w * (3 - 2 * w)
        big = big * (1 - w) + np.stack([e['at'][0] * k + u * -1 * c - v * q, e['at'][1] * k + u * -1 * q + v * c]) * w
    # The eyes, their lids, and so the whole expression are the photo's own, or an eye from another photo of the same cat.
    a = np.asarray(im, np.float32) / 255
    for q in r.get('patch', []):
        b = np.asarray(ImageOps.exif_transpose(Image.open(q['photo'])).convert('RGB'), np.float32) / 255; yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]; c, s = np.cos(q.get('turn', 0)), np.sin(q.get('turn', 0))
        for x, y, flip in q['to']:
            u, v = (xx - x * k) / q['size'] * flip, (yy - y * k) / q['size']; w = np.clip((1.0 - np.hypot(u / q['round'][0], v / q['round'][1])) * 4, 0, 1)[..., None]
            a = a * (1 - w) + np.stack([map_coordinates(b[..., i], [q['at'][1] - u * s + v * c, q['at'][0] + u * c + v * s], order=1, mode='nearest') for i in range(3)], -1) * np.array(q.get('gain', [1, 1, 1])) * w
    for x, y, n, dx, dy in r.get('heal', []):   # a bare spot covered with fur from beside it
        yy, xx = np.ogrid[:a.shape[0], :a.shape[1]]; w = np.clip(1.6 - 1.6 * np.hypot(xx - x * k, yy - y * k) / (n * k), 0, 1)[..., None]; a = a * (1 - w) + np.roll(a, (int(-dy * k), int(-dx * k)), (0, 1)) * w
    mask = Image.new('L', im.size); ImageDraw.Draw(mask).polygon([(x * k, y * k) for x, y in r['cut']], fill=255); mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(r.get('feather', 14) * k)), np.float32) / 255; mask = np.clip(mask * 2 - 1, 0, 1)
    step = max(1.0, np.hypot(*np.gradient(big[0])).mean()); lin = np.clip(a, 0, 1) ** 2.2
    # The room's light evened out: half of what is broad, left to right and top to bottom.
    lum = lin.mean(-1); t = 8; wide = 260 * k / t; near = np.maximum(gaussian_filter(mask[::t, ::t], wide), 1e-3)
    for i in range(3):
        low = gaussian_filter((lin[..., i] * mask)[::t, ::t], wide) / near; broad = np.asarray(Image.fromarray(low.astype(np.float32)).resize(im.size, Image.BILINEAR)); lin[..., i] *= (lin[..., i][mask > 0.5].mean() / np.maximum(broad, 1e-3)) ** r.get('even', 0.7)
    lin = lin * np.array(r.get('gain', [1, 1, 1]))
    lin = lin ** r.get('deep', 1.15); lin[..., 1] = np.minimum(lin[..., 1], lin[..., 0] * max(0.97, r.get('cool', 0))); lin[..., 2] = np.minimum(lin[..., 2], lin[..., 0] * r.get('cool', 0.9))   # deeper, and no blue from the sky (but a little, `cool`, for a gray cat)
    grey = lin.mean(-1, keepdims=True); lin = grey + (lin - grey) * r.get('color', 1)
    soft = lambda c: gaussian_filter(c, step * 0.45) if step > 1.3 else c
    out = np.stack([map_coordinates(soft(lin[..., i]), [big[1], big[0]], order=1, mode='nearest') for i in range(3)] + [map_coordinates(mask, [big[1], big[0]], order=1, cval=0)], -1)
    # The eyes: in the photo's own color, and the one that faces the camera on both sides (`eye`: which, how wide and tall what shows of it is, and its gain).
    if e:
        cy, cz = at['eye' + e['from']]; dx, dy = sx - cz, sy - cy; c, q = np.cos(e.get('turn', 0)), np.sin(e.get('turn', 0)); far = np.hypot((dx * c + dy * q) / e['wide'], (-dx * q + dy * c) / e['tall']); w = np.clip((1.12 - far) * 5, 0, 1)[..., None]
        raw = np.stack([map_coordinates(soft(np.clip(a[..., i], 0, 1) ** 2.2), [big[1], big[0]], order=1, mode='nearest') for i in range(3)], -1); out[..., :3] = out[..., :3] * (1 - w) + raw * np.array(e.get('gain', [1, 1, 1])) * w
        # At rest: the upper lid lies over the top of the iris and shades it, the lower one comes up a little, dark rims, a pointed inner corner, and a pupil as wide as indoors.
        t = e.get('tilt', 0.2); L = e['size'] * e.get('long', 1); H = e.get('high', 0.8) * e['size'] * e['face']; X, Y = np.sign(cz) * dx, dy; X, Y = X * np.cos(t) + Y * np.sin(t), -X * np.sin(t) + Y * np.cos(t); x = X / L
        h = H * np.sqrt(np.clip(1 - x * x, 0, 1)); top = h * (1 - e['drop']); low = -h * (1 - e['lift']); reach = 0.9
        y = np.where((Y > top) & (Y < h + reach), h + (Y - top) * reach / (h + reach - top), np.where((Y < low) & (Y > -h - reach), -h + (Y - low) * reach / (reach + h + low), Y))
        near = np.exp(-(np.hypot(X, Y / 1.7) / 0.3) ** 2); gx, gy = X * (1 - e['pupil'] * near), y * (1 - 0.35 * e['pupil'] * near)
        bx, by = np.sign(cz) * (gx * np.cos(t) - gy * np.sin(t)), gx * np.sin(t) + gy * np.cos(t); px, py = (bx + cz + WIDE / 2) / WIDE * N - 0.5, (LOW + TALL - by - cy) / TALL * N - 0.5
        w = np.clip((1.0 - np.hypot(X / 1.7, Y / 1.6)) * 5, 0, 1)[..., None]; calm = np.stack([map_coordinates(out[..., i], [py, px], order=1, mode='nearest') for i in range(3)], -1)
        inside = np.clip((np.minimum(top - Y, Y - low)) / 0.03 + 0.5, 0, 1) * (np.abs(x) < 1); shade = e.get('dim', 0.8) * (1 - 0.6 * np.exp(-np.clip(top - Y, 0, 9) / (0.22 * H / 0.5)))
        rim = np.exp(-((Y - top - 0.02) / 0.055) ** 2) + 0.75 * np.exp(-((Y - low + 0.015) / 0.04) ** 2); rim = np.clip(rim, 0, 1) * np.clip((1.06 - np.abs(x)) * 8, 0, 1)
        corner = np.exp(-(((X + L * 1.08) / 0.17) ** 2 + ((Y + 0.05) / 0.07) ** 2)); off = np.hypot(X / L, Y / np.where(Y > 0, H * (1 - e['drop']), H * (1 - e['lift']))); round_ = np.clip((off - 0.97) * 14, 0, 1) * np.clip((1.3 - off) * 7, 0, 1) * np.clip((0.35 - Y) * 5, 0, 1) * np.clip(0.75 - 0.6 * x, 0, 1)   # and the lid's dark edge all round, most toward the nose
        dark = 1 - 0.9 * np.clip(rim + (corner + round_) * e.get('line', 1), 0, 1)
        calm = calm * (1 + (shade - 1) * inside)[..., None] * dark[..., None]; out[..., :3] = out[..., :3] * (1 - w) + calm * w
        w = np.clip((1.0 - np.hypot((sx + cz) / 1.75, (sy - cy) / 1.3)) * 3, 0, 1)[..., None]; out[..., :3] = out[..., :3] * (1 - w) + out[:, ::-1, :3] * w
    if 'under' in r:   # a second photograph, for what this one does not show, in the same light
        b = np.asarray(face(json.loads(Path(r['under']).read_text()), coat), np.float32) / 255; b[..., :3] **= 2.2; w = out[..., 3:]
        out[..., :3] *= (b[..., :3] * w).sum((0, 1)) / (out[..., :3] * w).sum((0, 1)); out = np.concatenate([out[..., :3] * w + b[..., :3] * (1 - w), b[..., 3:]], -1)
    # Whatever is not the cat never leaves this computer: outside the cut there is only its own fur's color, spread outward.
    w = out[..., 3:] * (out[..., 3:] > 0.02); seen = out[..., :3] * w; fill = np.zeros_like(seen); done = np.zeros_like(w)
    for s in (6, 24, 96, 400):
        n = gaussian_filter(w[..., 0], s)[..., None]; c = np.stack([gaussian_filter(seen[..., i], s) for i in range(3)], -1) / np.maximum(n, 1e-6); k = np.clip(n * 8, 0, 1) * (1 - done); fill += c * k; done += k
    fill = fill / np.maximum(done, 1e-6); k = np.clip(out[..., 3:] * 12, 0, 1); out[..., :3] = out[..., :3] * k + fill * (1 - k)
    out[..., :3] = np.clip(out[..., :3], 0, 1) ** (1 / 2.2); im = Image.fromarray((out * 255).astype(np.uint8), 'RGBA'); im.save(OUT / f'cat-{coat}-face.webp', quality=84, method=6, exact=True); return im

if __name__ == '__main__':
    r = json.loads(Path(sys.argv[1]).read_text()); face(r, sys.argv[2])
