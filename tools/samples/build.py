#!/usr/bin/env python3
"""
Builds the recorded instruments in public/samples/ from the Musyng Kite General MIDI soundfont, as
rendered note by note in gleitz/midi-js-soundfonts (CC BY-SA 3.0; see public/samples/LICENSE.md).

For each instrument below it takes one note every three semitones over the instrument's range, trims
it, and either shortens it (plucked and struck sounds) or makes it loop seamlessly (held sounds: brass,
reeds, bowed strings, organ, choir) with a crossfade, so a note can be held as long as a song asks.
Writes mono MP3s, public/samples/<inst>/<midi>.mp3, and public/samples/manifest.json.

  python3 tools/samples/build.py [inst ...]      (needs ffmpeg and numpy; downloads to /tmp/sf-cache)
"""
import base64, json, os, re, subprocess, sys, urllib.request
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'public', 'samples')
CACHE = '/tmp/sf-cache'
BANK = 'https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/MusyngKite/'
SR = 44100
NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

# name: (General MIDI instrument, lowest, highest, held?, seconds kept)
INSTS = {
    'nylon':     ('acoustic_guitar_nylon', 40, 84, False, 2.5),
    'steelgtr':  ('acoustic_guitar_steel', 40, 86, False, 2.5),
    'cleangtr':  ('electric_guitar_clean', 40, 88, False, 2.5),
    'mutegtr':   ('electric_guitar_muted', 40, 84, False, 0.6),
    'drivegtr':  ('overdriven_guitar', 40, 88, True, 2.8),
    'distgtr':   ('distortion_guitar', 28, 84, True, 2.8),
    'trumpet':   ('trumpet', 52, 84, True, 2.8),
    'trombone':  ('trombone', 34, 72, True, 2.8),
    'horn':      ('french_horn', 34, 77, True, 2.8),
    'tuba':      ('tuba', 26, 58, True, 2.8),
    'brass':     ('brass_section', 40, 84, True, 2.8),
    'altosax':   ('alto_sax', 49, 81, True, 2.8),
    'tenorsax':  ('tenor_sax', 44, 76, True, 2.8),
    'strings':   ('string_ensemble_1', 28, 96, True, 2.8),
    'violin':    ('violin', 55, 96, True, 2.8),
    'cello':     ('cello', 36, 76, True, 2.8),
    'contrabass':('contrabass', 28, 55, True, 2.8),
    'pizzicato': ('pizzicato_strings', 28, 96, False, 1.2),
    'harp':      ('orchestral_harp', 24, 103, False, 2.5),
    'timpani':   ('timpani', 36, 57, False, 2.5),
    'flute':     ('flute', 60, 96, True, 2.8),
    'piccolo':   ('piccolo', 74, 108, True, 2.8),
    'clarinet':  ('clarinet', 50, 91, True, 2.8),
    'oboe':      ('oboe', 58, 91, True, 2.8),
    'bassoon':   ('bassoon', 34, 72, True, 2.8),
    'piano':     ('acoustic_grand_piano', 21, 108, False, 3.0),
    'epiano':    ('electric_piano_1', 28, 100, False, 2.8),
    'organ':     ('drawbar_organ', 36, 96, True, 2.8),
    'choir':     ('choir_aahs', 43, 84, True, 2.8),
    'upright':   ('acoustic_bass', 28, 60, False, 2.2),
    'ebass':     ('electric_bass_finger', 28, 64, False, 2.2),
    'slapbass':  ('slap_bass_1', 28, 64, False, 1.5),
    'vibes':     ('vibraphone', 53, 89, False, 2.5),
    'glock':     ('glockenspiel', 67, 108, False, 1.8),
    'celesta':   ('celesta', 60, 108, False, 2.0),
    'accordion': ('accordion', 53, 89, True, 2.8),
    'harmonica': ('harmonica', 60, 84, True, 2.8),
    'steeldrums':('steel_drums', 52, 88, False, 2.0),
    'oohs':      ('voice_oohs', 48, 84, True, 2.8),
    'warmpad':   ('pad_2_warm', 36, 96, True, 2.8),
    'polypad':   ('pad_3_polysynth', 36, 96, True, 2.8),
    'halopad':   ('pad_7_halo', 36, 96, True, 2.8),
    'synthstrings': ('synth_strings_1', 36, 96, True, 2.8),
    'harpsichord': ('harpsichord', 36, 96, False, 2.0),
    'jazzgtr':   ('electric_guitar_jazz', 40, 86, False, 2.5),
}

def note_name(m):
    return NAMES[m % 12] + str(m // 12 - 1)

def fetch(gm):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, gm + '.js')
    if not os.path.exists(path):
        urllib.request.urlretrieve(BANK + gm + '-mp3.js', path)
    return open(path).read()

def decode(mp3):
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', str(SR), '-f', 'f32le', 'pipe:1'], input=mp3, capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).copy()

def encode(x, path):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '80k', path], input=pcm, check=True)

def loop_points(x, end):
    """A loop [ls, le) in the held part: le near `end`, ls about a second before, at the best-matching point."""
    le = int(end * SR)
    span = int(1.1 * SR)
    win = 1024
    ref = x[le - win:le]
    best, ls = -1e9, le - span
    for cand in range(le - span - 600, le - span + 600):
        seg = x[cand - win:cand]
        c = float(np.dot(seg, ref)) / (np.linalg.norm(seg) * np.linalg.norm(ref) + 1e-9)
        if c > best:
            best, ls = c, cand
    return ls, le

def build(name):
    gm, lo, hi, held, keep = INSTS[name]
    js = fetch(gm)
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    zones = {}
    first = lo + ((-lo) % 3)                   # zones on multiples of 3, as the engine expects
    for m in range(first, hi + 1, 3):
        hit = re.search(r'"%s":\s*"data:audio/mp3;base64,([^"]+)"' % note_name(m), js)
        if not hit:
            print('  missing', name, note_name(m)); continue
        x = decode(base64.b64decode(hit.group(1)))
        # Start just before the sound does.
        env = np.abs(x)
        on = int(np.argmax(env > env.max() * 0.01))
        x = x[max(0, on - int(0.004 * SR)):]
        peak = float(np.abs(x).max()) or 1.0
        z = {'gain': round(1 / peak, 3)}
        if held:
            ls, le = loop_points(x, min(keep, len(x) / SR - 0.05))
            X = int(0.12 * SR)
            k = np.linspace(0, 1, X, dtype=np.float32)
            # Crossfade the end of the loop into what comes before its start, so the jump back is seamless.
            x[le - X:le] = x[le - X:le] * (1 - k) + x[ls - X:ls] * k
            x = x[:le + int(0.02 * SR)]
            z['loop'] = [round(ls / SR, 5), round(le / SR, 5)]
        else:
            n = min(len(x), int(keep * SR))
            x = x[:n]
            f = int(0.08 * SR); x[-f:] *= np.linspace(1, 0, f, dtype=np.float32)
        encode(x / peak * 0.9, os.path.join(d, f'{m}.mp3'))
        zones[m] = z
    size = sum(os.path.getsize(os.path.join(d, f)) for f in os.listdir(d))
    print(f'{name}: {len(zones)} zones, {size // 1024} KB')
    return {'held': held, 'zones': zones}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    mpath = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(mpath)) if os.path.exists(mpath) else {}
    for name in (sys.argv[1:] or INSTS.keys()):
        manifest[name] = build(name)
    with open(mpath, 'w') as f:
        json.dump({k: manifest[k] for k in sorted(manifest)}, f, separators=(',', ':'))
