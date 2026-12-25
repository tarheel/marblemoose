#!/usr/bin/env python3
"""
Builds public/sfx: the recorded sound effects that src/sfx.ts plays in place of the made-up ones in src/audio.ts.

Every recording is CC0 (public domain) from freesound.org, chosen by Louis on a listening page (December 2026).
The script downloads each one's high-quality preview (cached in tools/sfx/.cache), then:
  - 'one'   : cuts out the strongest single hit and trims the silence after it;
  - 'hits'  : cuts out up to three separate hits, so repeats can differ (the game picks one at random);
  - 'hit1'  : the same, but each take stops where any later knock starts (marble knocks: one knock per take);
  - 'whole' : keeps the start, up to a length;
  - 'build' : keeps the stretch that builds up to the loudest moment (a meteor coming in);
  - 'takes' : ids are 'id:k', take k of that recording as 'hit1' cuts it (the owner chose single takes on the picker);
  - 'ring'  : a whole number of strikes, then the ring dies away (a one-shot, not a loop);
  - 'beats' : a loop of a whole number of beats of something that repeats steadily (a bell), so it loops in time;
  - 'mix'   : several recordings laid over each other, slowed down, with an echo (MIXES: a giant's roar and tread);
  - 'span'  : keeps the stretch between two times (seconds instead of a length);
  - 'loop'  : finds the steadiest stretch and crossfades its tail into its head, so it loops without a seam
              (saved as WAV, since MP3 adds a gap at each repeat).
It then sets each file's loudness to match the sound the game made before (recorded by tools/sfx/loudness.cjs and
weighed as the ear hears it; kept in tools/sfx/levels.json), so the mix stays as it was (as a gain in the manifest), and writes public/sfx/manifest.json.

Needs python3 with numpy, ffmpeg and curl. Run from the repository root: python3 tools/sfx/build.py
With names after it (python3 tools/sfx/build.py klaxon sirenFire) it builds only those and keeps every other file and entry.
"""
import json, os, re, subprocess, sys
import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'public', 'sfx')
CACHE = os.path.join(ROOT, 'tools', 'sfx', '.cache')

# name: (kind, max seconds, [freesound ids]). Several ids under 'hits' pool their hits.
SOUNDS = {
    'clack-glass':  ('takes', 0.5, ['875428:1']),
    'clack-steel':  ('hit1', 0.6, [212195]),
    'clack-bubble': ('hit1', 0.4, [269718]),
    'splash':       ('one', 1.5, [321490]),
    'plop':         ('one', 1.0, [451126]),
    'ding':         ('one', 1.0, [528494]),
    'boing':        ('one', 1.5, [518645]),
    'croak':        ('one', 2.0, [536759]),
    'spit':         ('one', 1.0, [477782]),
    'quack':        ('one', 1.2, [371305]),
    'squeeze':      ('one', 1.0, [24729]),
    'pop':          ('one', 1.0, [335358]),
    'coin':         ('one', 2.0, [384700]),
    'crank':        ('one', 2.0, [445966]),
    'squeak':       ('one', 1.2, [435748]),
    'domino':       ('hits', 0.3, [197867]),
    'release':      ('one', 1.2, [835550]),
    'tick':         ('hits', 0.4, [278205]),
    'fling':        ('one', 2.0, [352719]),
    'winch':        ('one', 2.0, [376195]),
    'chime':        ('whole', 4.0, [353232]),
    'warp':         ('one', 2.0, [150950]),
    'bumper':       ('one', 1.2, [172275]),
    'flip':         ('one', 0.5, [384701]),
    'sling':        ('one', 0.6, [187354]),
    'chuff':        ('hits', 0.6, [623817]),
    'chain':        ('hits', 0.35, [867944]),
    'scream':       ('one', 3.5, [19346]),
    'ooh':          ('whole', 2.6, [870650]),   # race drama: a crowd's "ooh" when the lead changes (no made-up sound before it; level set in levels.json)
    'hiss':         ('one', 1.5, [504865]),
    'ratchet':      ('hits', 0.3, [94133]),
    'clunk':        ('one', 0.6, [96137]),
    'bell':         ('one', 2.5, [448366]),
    'liftoff':      ('one', 5.0, [182794]),
    'touchdown':    ('one', 3.0, [536334]),
    'whirr':        ('one', 1.5, [520514]),
    'grab':         ('one', 0.6, [644245]),
    'slip':         ('whole', 5.0, [175409]),
    'flush':        ('one', 9.0, [274448]),
    'rumble':       ('loop', 6.0, [217657]),
    'erupt':        ('one', 5.0, [203331]),
    'whoosh':       ('build', 3.0, [329029]),
    'boom':         ('one', 4.0, [430977]),
    'thunderFar':   ('one', 6.0, [347562]),
    'thunder':      ('one', 7.0, [434359]),
    'flood':        ('loop', 8.0, [436576]),
    'fire':         ('loop', 8.0, [370938]),
    'hailStorm':    ('loop', 8.0, [521375]),
    'hail':         ('hits', 0.6, [837694, 837692, 837690]),
    'chomp':        ('one', 1.0, [143250]),
    'slap':         ('one', 0.8, [545593]),
    'crumble':      ('one', 2.0, [66780]),
    'wind':         ('loop', 8.0, [117611]),
    # Night (2026-12-21): a loop per land that fades in after dark, and calls now and then.
    'night-meadow': ('loop', 10.0, [32655]),     # frogs and crickets
    'night-crickets': ('loop', 10.0, [175020]),  # a field of crickets (desert, candy)
    'night-snow':   ('loop', 10.0, [22331]),     # soft night wind
    'night-island': ('loop', 10.0, [516157]),    # tropical night insects and frogs
    'owl':          ('whole', 4.5, [465697]),
    # The drum kit, in the order of Sound.drum's voices: floor tom, snare, high tom, mid tom (the high tom, lower), hi-hat, crash.
    'drum-floor':   ('whole', 1.6, [581467]),
    'drum-snare':   ('whole', 1.2, [581469]),
    'drum-high':    ('whole', 1.5, [581465]),
    'drum-hat':     ('whole', 0.3, [581471]),
    'drum-crash':   ('whole', 3.0, [581472]),
    # Second round (2026-12-21): the sounds still made up after the first, and knocks for the newer marble materials.
    'clack-wood':   ('hit1', 0.4, [441857]),
    'clack-stone':  ('takes', 0.4, ['431019:1', '319226:1', '319228:1', '319227:1', '504389:1']),
    'clack-ice':    ('takes', 0.4, ['341579:1', '437324:1', '437324:2', '437324:3']),
    'clack-slime':  ('one', 0.7, [445109]),
    'roll':         ('loop', 6.0, [407178]),
    'roar':         ('loop', 8.0, [19344]),
    'puff':         ('one', 0.9, [185515]),
    'whistle':      ('one', 4.0, [854370]),
    'crossingBell': ('ring', 3.1, [457125]),     # 8 strikes, then it dies away: the 9th has a crackle in the recording
    'beep':         ('span', (0.0, 0.71), [881249]),   # a racing game's countdown: the red light's pips, then "go"
    'beepGo':       ('span', (3.01, 4.26), [881249]),
    # Third round (2026-12-21): the black hole's transporter beam ("a Star Trek-like teleporter sound"), and its arrival.
    'beamOut':      ('span', (0.0, 1.6), [453390]),
    'beamIn':       ('span', (0.0, 1.2), [735062]),
    'lane':         ('hit1', 0.6, [72571]),
    'jackpot':      ('whole', 3.0, [72571]),
    # The giant creatures (2026-12-22, docs/handoffs/CREATURES.md); levels set by hand in levels.json. Built alone with: build.py cr-
    'cr-roar-mossback': ('one', 3.2, [469123]),
    'cr-roar-icecrab':  ('one', 2.4, [565024]),
    'cr-roar-serpent':  ('one', 3.0, [320345]),
    'cr-roar-crater':   ('one', 3.0, [803044]),
    'cr-roar-jelly':    ('one', 4.0, [684188]),
    'cr-roar-gummy':    ('one', 2.4, [147527]),
    'cr-step':      ('mix', 1.7, 'STEP'),      # Louis, 2026-12-25: the first ones were not frightening enough
    'cr-far-beast': ('mix', 5.0, 'FAR-BEAST'),   # heard from the horizon as one arrives
    'cr-far-cat':   ('mix', 4.5, 'FAR-CAT'),
    'cr-far-robot': ('mix', 5.0, 'FAR-ROBOT'),
    'cr-growl':     ('mix', 3.6, 'GROWL'),       # under every roar
    'cr-tread':     ('mix', 1.5, 'TREAD'),
    'cr-thump':     ('one', 1.5, [721601]),
    'cr-burst':     ('one', 3.5, [222521]),
    'cr-rocks':     ('one', 2.0, [162674]),
    'cr-ice':       ('hits', 0.7, [342546]),
    'cr-snip':      ('one', 1.0, [422623]),
    'cr-hiss':      ('one', 2.2, [540162]),
    'cr-squelch':   ('one', 0.9, [360942]),
    'cr-swing':     ('one', 1.2, [475135]),
    'cr-toss':      ('one', 2.0, [517877]),
    'cr-slam':      ('one', 2.5, [430977]),
    'cr-crunch':    ('one', 0.9, [392883]),
    'cr-slurp':     ('whole', 2.2, [344593]),
    'cr-burp':      ('one', 1.6, [132717]),
    'cr-wobble':    ('one', 1.3, [882278]),
    'cr-meow':      ('one', 1.5, [110011]),
    'cr-purr':      ('loop', 4.0, [130968]),
    'cr-zap':       ('one', 1.4, [160421]),
    'cr-servo':     ('one', 1.2, [160719]),
    'cr-clank':     ('one', 0.6, [151624]),
    'cr-treads':    ('loop', 2.0, [425271]),
    'cr-chatter':   ('one', 1.6, [883516]),
    'cr-buzz':      ('one', 1.1, [493163]),
    # Disasters round 6 (2026-12-22, owner: "a siren or alarm sound, especially if it matches the disaster type"): the real
    # warning each would bring. Outdoor sirens for the tornado, tsunami and volcano; fire engines far off for a wildfire; a
    # phone's earthquake early warning; the broadcast alert tone for a thunderstorm; the severe weather signal for hail; a klaxon for a meteor.
    'sirenTornado': ('span', (1.0, 8.0), [72831]),
    'sirenTsunami': ('span', (2.5, 10.5), [22370]),
    'sirenVolcano': ('span', (1.0, 9.0), [54084]),
    'sirenFire':    ('span', (17.5, 26.0), [337099]),
    'alertQuake':   ('span', (1.0, 7.0), [188012]),
    'alertStorm':   ('span', (7.0, 12.0), [370184]),
    'alertHail':    ('span', (0.0, 6.0), [372251]),
    'klaxon':       ('span', (0.0, 6.0), [32089]),
    'rain':         ('loop', 8.0, [200272]),   # the lightning storm's rain, a loop under it
}


# Layered sounds ('mix'): each take is a list of layers, (recording, which hit or start second, seconds, speed, loudness,
# low cut, high cut), then how hard it is driven (so its depth is heard on a small speaker) and how much echo it has.
MIXES = {
    'STEP': [([(622737, k, 1.0, 0.7, 1.0, 60, 5000), (h, 0, 1.4, 0.72, 0.9, 40, 6000), (430978, 0, 1.6, 0.8, 0.5, 40, 1500)], 3.0, 0.3)
             for k, h in enumerate([813053, 813055, 813056])],
    'TREAD': [([(h, 0, 1.2, 0.9, 1.0, 50, 7000), (430978, 0, 1.2, 1.0, 0.35, 40, 1500)], 2.5, 0.2) for h in [813053, 813055]],
    'FAR-BEAST': [([(469123, 0, 5.0, 0.62, 1.0, 50, 2200), (354182, 0.0, 2.8, 0.55, 0.7, 50, 1600)], 3.0, 0.9)],
    'FAR-CAT': [([(546516, 0, 4.5, 0.72, 1.0, 60, 2600), (344903, 0.0, 2.2, 0.8, 0.8, 50, 1500)], 3.0, 0.8)],
    'FAR-ROBOT': [([(194812, 0.0, 2.9, 0.7, 1.0, 45, 3000), (882934, 0, 4.0, 0.75, 0.5, 45, 2500)], 2.5, 0.8)],
    'GROWL': [([(354182, 0.0, 2.8, 0.75, 1.0, 50, 4500), (344903, 0.0, 2.2, 0.75, 0.7, 45, 2500), (430978, 0, 2.0, 0.8, 0.5, 40, 1200)], 3.0, 0.45)],
}


def mix(layers, drive, wet, L):
    """Layers of recordings slowed down, laid over each other, driven a little, with an echo of wide open country."""
    out = np.zeros(L)
    for i, at, secs, speed, k, lo, hi in layers:
        x = preview(i)
        if isinstance(at, float): y = fade(x[int(at * SR):int((at + secs) * SR)].copy(), 0.01, 0.3)
        else: y = hits(x, int(secs * SR), at + 1)[-1]
        y = np.interp(np.arange(0, len(y) - 1, speed), np.arange(len(y)), y)
        f = np.fft.rfft(y, 2 * len(y)); fr = np.fft.rfftfreq(2 * len(y), 1 / SR)
        y = np.fft.irfft(f / (1 + (lo / np.maximum(fr, 1)) ** 4) / (1 + (fr / hi) ** 4))[:len(y)]
        y = y / np.abs(y).max() * k; n = min(L, len(y)); out[:n] += y[:n]
    out = np.tanh(out / np.abs(out).max() * drive)
    # The echo: noise that dies away, duller and duller, after a short gap.
    n = int(1.6 * SR); t = np.arange(n) / SR; ir = (np.modf(np.abs(np.sin(np.arange(n) * 12.9898) * 43758.5453))[0] - 0.5) * np.exp(-t * 3.2); ir[:int(0.03 * SR)] = 0
    f = np.fft.rfft(ir); ir = np.fft.irfft(f / (1 + (np.fft.rfftfreq(n, 1 / SR) / 900) ** 2), n); ir /= np.sqrt((ir ** 2).sum())
    m = L + n; e = np.fft.irfft(np.fft.rfft(out, m) * np.fft.rfft(ir, m), m)[:L]
    return fade(out + wet * e, 0.004, 0.5)


def preview(i):
    """The cached high-quality preview of a Freesound sound, as mono float samples."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f'{i}.mp3')
    if not os.path.exists(path):
        for _ in range(4):                                       # a dropped connection is not a changed license
            page = subprocess.run(['curl', '-sL', '-m', '30', '-A', 'Mozilla/5.0', f'https://freesound.org/s/{i}/'], capture_output=True, text=True).stdout
            if 'data-mp3' in page: break
        if 'publicdomain/zero' not in page: sys.exit(f'{i} is not CC0 any more')
        url = re.search(r'data-mp3="([^"]+)"', page)[1].replace('-lq.mp3', '-hq.mp3')
        subprocess.run(['curl', '-s', '-m', '60', '-o', path, url], check=True)
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def env(x, w=441):
    n = len(x) // w
    return np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12)


def fade(y, a=0.003, b=0.04):
    fi, fo = min(len(y) // 4, int(a * SR)), min(len(y) // 3, int(b * SR))
    if fi: y[:fi] *= np.linspace(0, 1, fi)
    if fo: y[-fo:] *= np.linspace(1, 0, fo)
    return y


def hit_at(x, pk, L):
    """The hit whose loudest 10 ms is frame `pk`: from just before it rises to where it dies away or the next hit starts."""
    e = env(x)
    i = pk
    while i > 0 and e[i] > e[pk] * 0.08 and pk - i < 30: i -= 1
    y = x[max(0, i * 441 - 441):][:L].copy()
    ee = env(y); above = np.where(ee > ee.max() * 0.006)[0]
    if len(above): y = y[:(above[-1] + 3) * 441]
    if L <= SR:                                   # a short hit: stop before the next one starts
        ee = env(y, 220); m = ee.max(); p = int(np.argmax(ee))
        for j in range(p + int(0.06 * SR / 220), len(ee)):
            if ee[j - 1] < 0.15 * m and ee[j] > 0.3 * m: y = y[:max(0, j * 220 - 220)]; break
    return fade(y)


def hits(x, L, most=3):
    """Up to `most` separate hits, the strongest first."""
    e = env(x); m = e.max(); found = []
    for j in range(1, len(e)):
        if e[j] > 0.3 * m and e[j - 1] < 0.6 * e[j] and (not found or j - found[-1] > 8):
            pk = j + int(np.argmax(e[j:j + 5]))
            found.append(pk)
    found.sort(key=lambda p: -e[p])
    return [hit_at(x, p, L) for p in found[:most]] or [hit_at(x, int(np.argmax(e)), L)]


def loop(x, L):
    X = int(0.4 * SR)
    L = min(L, int((len(x) - SR // 10) / 1.15)); X = min(X, int(L * 0.15))
    B = SR // 4; nb = len(x) // B
    db = 20 * np.log10(np.sqrt((x[:nb * B].reshape(nb, B) ** 2).mean(1)) + 1e-9)
    n = (L + X) // B; best = None
    for i in range(int(0.05 * nb), max(int(0.05 * nb) + 1, nb - n)):
        w = db[i:i + n]
        if len(w) < n: break
        score = w.std() - 0.05 * w.mean()          # steady, and not a quiet tail
        if best is None or score < best[0]: best = (score, i)
    s = min(best[1] * B, len(x) - L - X); y = x[s:s + L + X].copy()
    t = np.linspace(0, 1, X); out = y[:L].copy()
    out[:X] = y[:X] * np.sqrt(t) + y[L:L + X] * np.sqrt(1 - t)
    return out


def single(y):
    """Only the loudest knock: from where it starts rising to where any later knock (a bounce, a second ball) starts."""
    w = 110; n = len(y) // w
    d = np.diff(y, prepend=y[0])                          # the clicky top of the sound: a knock shows, a ringing tail hardly does
    e = np.sqrt((d[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12)
    e = np.convolve(e, np.ones(4) / 4, 'same')            # 10 ms smoothing, so noise in a ringing tail is not a knock
    p = int(np.argmax(e)); low = e[p]
    a = p
    while a > 0 and e[a - 1] < e[a] * 1.15 and e[a - 1] > 0.03 * e[p]: a -= 1
    a = max(0, a - 2); end = n
    for j in range(p + int(0.03 * SR / w), n):
        low = min(low, e[j])
        if e[j] > 3.0 * low and e[j] > 0.1 * e[p]: end = max(p + 1, j - 3); break
    return fade(y[a * w:end * w].copy(), 0.001, 0.015)


def beats(x, L):
    """A loop of a sound that repeats at a steady beat (a bell ringing): a whole number of beats, starting just before a
    beat, so each repeat lands on the beat. A short crossfade hides the join."""
    w = 220; s0 = int(0.1 * len(x)); seg = x[s0:s0 + min(len(x) - s0, 8 * SR)]
    e = np.sqrt((seg[:len(seg) // w * w].reshape(-1, w) ** 2).mean(1)); d = np.maximum(np.diff(e, prepend=e[0]), 0); d = d - d.mean()
    ac = np.correlate(d, d, 'full')[len(d) - 1:]; lo, hi = int(0.15 * SR / w), int(1.5 * SR / w)
    per = (lo + int(np.argmax(ac[lo:hi]))) * w                    # samples per beat
    on = int(np.argmax(d[:per // w + 1])) * w                    # a beat's start in the first beat's span
    start = s0 + max(0, on - int(0.01 * SR)); n = max(1, L // per); X = min(int(0.03 * SR), per // 4)
    y = x[start:start + n * per + X].copy()
    t = np.linspace(0, 1, X); out = y[:n * per].copy()
    out[:X] = y[:X] * np.sqrt(t) + y[n * per:n * per + X] * np.sqrt(1 - t)
    print(f'  beat {per / SR:.3f}s x {n}')
    return out


def ringout(x, L):
    """A bell ringing a whole number of strikes (as 'beats' finds them) that then dies away on its own: after the last
    strike the ring carries on, made from short overlapping grains of its steady tail, fading over about a second."""
    y = beats(x, L)
    w = 220; s0 = int(0.1 * len(x)); seg = x[s0:s0 + min(len(x) - s0, 8 * SR)]
    e = np.sqrt((seg[:len(seg) // w * w].reshape(-1, w) ** 2).mean(1)); d = np.maximum(np.diff(e, prepend=e[0]), 0); d = d - d.mean()
    ac = np.correlate(d, d, 'full')[len(d) - 1:]; lo, hi = int(0.15 * SR / w), int(1.5 * SR / w)
    per = (lo + int(np.argmax(ac[lo:hi]))) * w
    # the loop's head holds the crossfade into the first strike; the plain strikes run from there on
    last = y[len(y) - per:]
    src = last[per // 3:]                                         # the ring after the last strike's clang
    G, hop, T = int(0.06 * SR), int(0.02 * SR), int(1.2 * SR)
    win = np.hanning(G).astype(np.float32); tail = np.zeros(T + G, np.float32); seed = 7
    for k in range(0, T, hop):
        seed = (seed * 1103515245 + 12345) % 2 ** 31; o = seed % max(1, len(src) - G); tail[k:k + G] += src[o:o + G] * win
    tail *= (hop * 2 / G)                                         # Hann grains at this overlap add up to about 1x
    tail = tail[:T] * np.exp(-np.arange(T) / (0.3 * SR)).astype(np.float32)
    X = int(0.03 * SR); t = np.linspace(0, 1, X)
    out = np.concatenate([y, np.zeros(T - X, np.float32)])
    out[len(y) - X:] = np.concatenate([y[-X:] * np.sqrt(1 - t), np.zeros(T - X, np.float32)]) + tail * np.concatenate([np.sqrt(t), np.ones(T - X)]).astype(np.float32)
    return fade(out, 0.001, 0.2)


def cut(kind, L, xs, span=None):
    if kind == 'ring': return [ringout(xs[0], L)]
    if kind == 'beats': return [beats(xs[0], L)]
    if kind == 'hit1': return [single(h) for x in xs for h in hits(x, L, 3 if len(xs) == 1 else 1)][:3]
    if kind == 'span': return [fade(xs[0][int(span[0] * SR):int(span[1] * SR)].copy(), 0.002)]
    if kind == 'hits': return [h for x in xs for h in hits(x, L, 3 if len(xs) == 1 else 1)][:3]
    x = xs[0]
    if kind == 'whole': return [fade(x[:L].copy(), 0.001)]
    if kind == 'loop': return [loop(x, L)]
    e = env(x); pk = int(np.argmax(e))
    if kind == 'build':
        end = min(len(x), (pk + 50) * 441)
        return [fade(x[max(0, end - L):end].copy(), 0.05)]
    return [hit_at(x, pk, L)]


def weighted(y):
    """The sound as an ear weighs it (roughly the K-weighting of loudness meters): deep bass counts less, the upper middle more."""
    out = subprocess.run(['ffmpeg', '-v', 'quiet', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'highpass=f=80:p=2,highshelf=f=1500:g=4',
                          '-f', 'f32le', '-'], input=y.astype(np.float32).tobytes(), capture_output=True).stdout
    return np.frombuffer(out, np.float32)


def loudness(y):
    """Of the loudest 0.3 s, as the ear weighs it."""
    y = weighted(y); w = int(0.3 * SR)
    if len(y) <= w: return float(np.sqrt((y ** 2).mean()))
    return float(np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'valid').max()))


def main():
    # How loud each made-up sound was: measured from the recordings tools/sfx/loudness.cjs makes, else as last measured.
    lpath, now = os.path.join(ROOT, 'tools', 'sfx', 'levels.json'), os.path.join(CACHE, 'now')
    if os.path.isdir(now):
        levels = {}
        for f in sorted(os.listdir(now)):
            raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', os.path.join(now, f), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
            levels[f[:-4]] = round(loudness(np.frombuffer(raw, np.float32)), 6)
        json.dump(levels, open(lpath, 'w'), indent=1)
    levels = json.load(open(lpath))
    os.makedirs(OUT, exist_ok=True)
    # Given the start of some names, only those are built and the rest are left as they are.
    want = tuple(sys.argv[1:]) or ('',); mpath = os.path.join(OUT, 'manifest.json')
    old = json.load(open(mpath)) if os.path.exists(mpath) else {}
    # Sounds made by other tools (not in SOUNDS) always stay.
    keep = {n: m for n, m in old.items() if n not in SOUNDS or not n.startswith(want)}
    for n, m in old.items():
        if n not in keep:
            for f in m['files']:
                if os.path.exists(os.path.join(OUT, f)): os.remove(os.path.join(OUT, f))
    manifest = {}
    for name, (kind, secs, ids) in SOUNDS.items():
        if name in keep: manifest[name] = keep.pop(name); continue
        span = secs if kind == 'span' else None
        if kind == 'takes':          # chosen takes: 'id:k' is take k (strongest first) of that recording, cut to one knock
            clips = [single(hits(preview(int(t.split(':')[0])), int(secs * SR), 3)[int(t.split(':')[1]) - 1]) for t in ids]
        elif kind == 'mix': ids, clips = sorted({l[0] for m in MIXES[ids] for l in m[0]}), [mix(*m, int(secs * SR)) for m in MIXES[ids]]
        else: clips = cut(kind, 0 if span else int(secs * SR), [preview(i) for i in ids], span)
        # Files peak at 0.9; the manifest's gain makes them as loud as the made-up sound was (both go through the same faders).
        g = 0.9 / max(np.abs(c).max() for c in clips)
        gain = levels[name] / (max(loudness(c) for c in clips) * g)
        files = []
        for k, c in enumerate(clips):
            ext = 'wav' if kind in ('loop', 'beats') else 'mp3'
            fn = f'{name}{"-" + str(k + 1) if len(clips) > 1 else ""}.{ext}'
            enc = ['-ar', '32000', '-c:a', 'pcm_s16le'] if ext == 'wav' else ['-b:a', '96k']
            subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-'] + enc + [os.path.join(OUT, fn)],
                           input=(c * g).astype(np.float32).tobytes(), check=True)
            files.append(fn)
        manifest[name] = {'files': files, 'gain': round(float(gain), 4), 'secs': round(max(len(c) for c in clips) / SR, 3), 'source': ids}
        print(f'{name:13} {kind:5} {len(files)} file(s) {manifest[name]["secs"]:5.2f}s gain {gain:.3f}')
    manifest.update(keep)
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{len(manifest)} sounds, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
