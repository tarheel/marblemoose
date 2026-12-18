#!/usr/bin/env python3
"""
Adds recorded instruments from VS Chamber Orchestra: Community Edition (VSCO-2 CE, public domain / CC0,
github.com/sgossner/VSCO-2-CE) to public/samples/, the same way build.py does for the soundfont:
one mono MP3 per sampled pitch (at most one every three semitones), held sounds looped with a crossfade.

These are real players recorded in a room, with more natural tone than the General MIDI soundfont, so a
song built on them sounds less like the rest. Names start with "v" (vpiano, vviolins, ...).

  git clone --filter=blob:none https://github.com/sgossner/VSCO-2-CE /tmp/vsco
  python3 tools/samples/vsco.py [inst ...]
"""
import glob, json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build import OUT, SR, encode, loop_points

SRC = os.environ.get('VSCO', '/tmp/vsco')

# name: (glob under the library, file filter regex, held?, seconds kept, lowest, highest)
INSTS = {
    'vpiano':    ('Keys/Upright Piano/Player_dyn2_rr1_*.wav', '', False, 4.0, 21, 108),
    'vviolins':  ('Strings/Violin Section/susVib/*.wav', '_v1', True, 3.0, 55, 100),
    'vviolas':   ('Strings/Viola Section/susvib/*.wav', '_v1_1', True, 3.0, 48, 88),
    'vcellos':   ('Strings/Cello Section/susvib/*.wav', '_v1_1', True, 3.0, 36, 76),
    'vsolovln':  ('Strings/Solo Violin/Arco Vib/*.wav', '_p', True, 3.0, 55, 100),
    'vharp':     ('Strings/Harp/*.wav', '', False, 3.5, 24, 103),
    'vflute':    ('Woodwinds/Flute/susvib/*.wav', '_v1_1', True, 3.0, 60, 96),
    'vclarinet': ('Woodwinds/Clarinet/susLong/*.wav', '_v1_rr1', True, 3.0, 50, 91),
    'voboe':     ('Woodwinds/Oboe/Vib/*.wav', '_v1_', True, 3.0, 58, 91),
    'vhorn':     ('Brass/F Horn/sus/*.wav', '_v1_1', True, 3.0, 34, 77),
    'vmarimba':  ('Percussion/Marimba/*.wav', '', False, 2.5, 41, 96),
    'vpizz':     ('Strings/Violin Section/Pizz/*.wav', '_v1_rr1', False, 1.2, 55, 96),
    'vspic':     ('Strings/Violin Section/Spic/*.wav', '_v2_rr1', False, 0.8, 55, 96),
    'vcellospic':('Strings/Cello Section/spic/*.wav', '_v2_RR1', False, 0.8, 36, 76),
}
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

def read(path):
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', 'pipe:1'], capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).copy()

def f0(x):
    """The fundamental (Hz) of a steady stretch, by harmonic product spectrum."""
    on = int(np.argmax(np.abs(x) > np.abs(x).max() * 0.1))
    seg = x[on + int(0.15 * SR): on + int(0.15 * SR) + 32768]
    if len(seg) < 8192: seg = x[on:on + 32768]
    sp = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 17))
    hps = sp.copy()
    for k in (2, 3):
        d = sp[::k]; hps[:len(d)] *= d
    lo, hi = int(25 / (SR / (1 << 17))), int(4500 / (SR / (1 << 17)))
    return (lo + int(np.argmax(hps[lo:hi]))) * SR / (1 << 17)

def labelled(path):
    """MIDI pitch from the file name, reading C4 as 60 (the library is not consistent, see octave())."""
    name = os.path.basename(path)
    if 'Upright Piano' in path:
        return 21 + 2 * int(re.search(r'_(\d{3})\.wav', name).group(1))
    m = re.search(r'_([A-G])(#|b)?(-?\d)(?=_|\.)', name)
    pc = (NOTE[m.group(1)] + (1 if m.group(2) == '#' else -1 if m.group(2) == 'b' else 0)) % 12
    return 12 * (int(m.group(3)) + 1) + pc

def octave(files):
    """How far (0 or 12) this instrument's file names run below true pitch: the most common octave gap between label and sound."""
    gaps = []
    for f, x in files:
        est = 69 + 12 * np.log2(f0(x) / 440)
        gaps.append(int(round((est - labelled(f)) / 12)) * 12)
    return max(set(gaps), key=gaps.count)

def build(name):
    pat, filt, held, keep, lo, hi = INSTS[name]
    files = [f for f in sorted(glob.glob(os.path.join(SRC, pat))) if filt in os.path.basename(f)]
    loaded = [(f, read(f)) for f in files]
    shift = 0 if 'Upright Piano' in pat else octave(loaded)
    found = {}
    for f, x in loaded:
        m = labelled(f) + shift
        if lo <= m <= hi and m not in found: found[m] = (f, x)
    # At most one zone every three semitones.
    keepm, last = [], -99
    for m in sorted(found):
        if m - last >= 3: keepm.append(m); last = m
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    for old in os.listdir(d): os.remove(os.path.join(d, old))
    zones = {}
    for m in keepm:
        x = found[m][1]
        env = np.abs(x)
        on = int(np.argmax(env > env.max() * 0.02))
        x = x[max(0, on - int(0.004 * SR)):]
        peak = float(np.abs(x).max()) or 1.0
        z = {'gain': round(1 / peak, 3)}
        if held:
            end = min(keep, len(x) / SR - 0.3)
            ls, le = loop_points(x, end)
            X = int(0.15 * SR)
            k = np.linspace(0, 1, X, dtype=np.float32)
            x[le - X:le] = x[le - X:le] * (1 - k) + x[ls - X:ls] * k
            x = x[:le + int(0.02 * SR)]
            z['loop'] = [round(ls / SR, 5), round(le / SR, 5)]
        else:
            n = min(len(x), int(keep * SR)); x = x[:n]
            fd = int(0.25 * SR); x[-fd:] *= np.linspace(1, 0, fd, dtype=np.float32)
        encode(x / peak * 0.9, os.path.join(d, f'{m}.mp3'))
        zones[m] = z
    size = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))
    print(f'{name} (octave {shift:+}): {len(zones)} zones {min(zones)}-{max(zones)}, {size // 1024} KB')
    return {'held': held, 'zones': zones}

if __name__ == '__main__':
    mpath = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(mpath))
    for name in (sys.argv[1:] or INSTS.keys()):
        manifest[name] = build(name)
    with open(mpath, 'w') as f:
        json.dump({k: manifest[k] for k in sorted(manifest)}, f, separators=(',', ':'))
