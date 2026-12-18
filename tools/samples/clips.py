#!/usr/bin/env python3
"""
Real recordings for songs to play as instruments: places (birds, wind, waves, rain, a storm, a fire,
crickets, record crackle) and recorded percussion loops, all CC0 from Freesound. Each becomes a
"recorded instrument" with one zone at middle C (play it at MIDI 60 for its own pitch and speed) that
loops seamlessly, so a song can hold it as long as it likes: { inst: 'rec:birds', notes: [{ t: 0, d: steps, m: 60, v }] }.

Stereo MP3s in public/samples/<name>/60.mp3, entries in public/samples/manifest.json.

  python3 tools/samples/clips.py [name ...]     (downloads the Freesound previews to /tmp/clip-cache)
"""
import json, os, subprocess, sys, urllib.request
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build import OUT, SR

CACHE = '/tmp/clip-cache'
PREVIEW = 'https://cdn.freesound.org/previews/{}/{}_{}-hq.mp3'
# name: (Freesound id, uploader id for the preview path, title, start s, length s, crossfade s)
# A crossfade of 0 means the stretch is already an exact loop (the percussion loops: 4 bars at 90 bpm).
CLIPS = {
    'birds':      (847380, None, 'Springtime birdsong with soft wind ambiance', 20, 36, 3),
    'desertwind': (697217, None, 'Looping Gentle Wind Ambience on an Open Desert', 0, 38, 2),
    'snowwind':   (260633, None, 'outdoor winter ambience birds light wind', 2, 38, 3),
    'crickets':   (436528, None, 'Night ambience with crickets', 5, 36, 3),
    'waves':      (352356, None, 'Gentle small waves lapping on shore', 10, 40, 3),
    'rain':       (869851, None, 'Rain_Hitting_Window_9', 5, 36, 3),
    'storm':      (238295, None, 'Thunderstorm', 0, 60, 3),
    'fire':       (204348, None, 'Crackling Fire', 5, 30, 2),
    'vinyl':      (371583, None, 'Vinyl Record Crackle Loop', 0, 4.7, 0.3),
    'tripbeat':   (385676, None, 'Trip Acoustic Beat (90 bpm)', 0, 32 / 3, 0),
    'loop37':     (104299, None, 'Loop37-01 (90 bpm)', 0, 32 / 3, 0),
    'arabperc':   (322327, None, 'Middle East Ethnic Tribal Percussion (90 bpm)', 0, 32 / 3, 0),
    'dnbloop':    (170549, None, 'DrumNbass Drumloop 1 (160 BPM), 4 bars', 0, 6.0, 0),
}

def source(cid):
    """The Freesound preview, cached. Finds its address from the sound's page."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, f'{cid}.mp3')
    if not os.path.exists(path):
        import re
        page = urllib.request.urlopen(urllib.request.Request(f'https://freesound.org/s/{cid}/', headers={'User-Agent': 'Mozilla/5.0'})).read().decode()
        url = re.search(r'https://cdn\.freesound\.org/previews/[^"]+-hq\.mp3', page).group(0)
        urllib.request.urlretrieve(url, path)
    return path

def read(path):
    p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', 'pipe:1'], capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, 2).copy()

def encode(x, path):
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', 'pipe:0', '-codec:a', 'libmp3lame', '-b:a', '96k', path], input=pcm, check=True)

def build(name):
    cid, _, title, start, length, xf = CLIPS[name]
    x = read(source(cid))
    a, n, X = int(start * SR), int(round(length * SR)), int(xf * SR)
    if xf:
        # The loop runs [X, X + n): its last X samples fade into the X samples before its start.
        seg = x[a:a + X + n].copy()
        k = np.linspace(0, 1, X, dtype=np.float32)[:, None]
        seg[n:n + X] = seg[n:n + X] * (1 - k) + seg[0:X] * k
        ls, le = X, X + n
    else:
        seg, ls, le = x[a:a + n].copy(), 0, n
    peak = float(np.abs(seg).max()) or 1.0
    d = os.path.join(OUT, name); os.makedirs(d, exist_ok=True)
    encode(seg / peak * 0.9, os.path.join(d, '60.mp3'))
    print(f'{name}: {length:.1f} s, {os.path.getsize(os.path.join(d, "60.mp3")) // 1024} KB')
    return {'held': True, 'zones': {'60': {'gain': round(1 / peak, 3), 'loop': [round(ls / SR, 5), round(le / SR, 5)]}}}

if __name__ == '__main__':
    mpath = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(mpath))
    for name in (sys.argv[1:] or CLIPS.keys()):
        manifest[name] = build(name)
    with open(mpath, 'w') as f:
        json.dump({k: manifest[k] for k in sorted(manifest)}, f, separators=(',', ':'))
