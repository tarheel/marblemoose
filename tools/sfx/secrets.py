#!/usr/bin/env python3
"""
Adds the toys-with-secrets recordings (src/secretSounds.ts) to public/sfx without touching the other files: the same
cutting and loudness rules as build.py, but only for the sounds below, merged into public/sfx/manifest.json.
Every recording is CC0 (public domain) from freesound.org. Each name's loudness is set here (the level a made-up sound
would have had), in the same units as tools/sfx/levels.json.

Run from the repository root: python3 tools/sfx/secrets.py
With names after it (python3 tools/sfx/secrets.py secret-bugle) it builds only those.

Listen to a new recording from its very start: some open with a person announcing the take.
"""
import json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build import SR, OUT, cut, preview, loudness

# name: (kind, max seconds, [freesound ids], loudness)
SOUNDS = {
    'secret-moo':      ('one', 2.0, [275154], 0.09),      # the Twister's cow
    'secret-applause': ('whole', 3.2, [32260], 0.03),     # the trampoline judges' 10
    'secret-shutter':  ('one', 1.5, [232130], 0.04),      # ride photos
    'secret-troll':    ('one', 0.8, [343981], 0.05),      # the troll under the bridge
    'secret-buzz':     ('whole', 2.4, [481647], 0.012),   # the frog's fly
    'secret-burp':     ('one', 1.5, [399769], 0.06),      # the frog's big burp
    'secret-yodel':    ('whole', 3.0, [484841], 0.04),    # the gondola's top station
    'secret-giggle':   ('one', 1.5, [203230], 0.04),      # the ticklish plinko pegs
    'secret-howl':     ('whole', 4.0, [500646], 0.03),    # a wolf far off on a full moon
    'secret-bugle':    ('span', (3.27, 8.4), [438633], 0.04),   # a bugle before the race (a voice says "number six, take two, charge" first)
    'secret-honk':     ('one', 0.8, [170243], 0.05),      # cars at the crossing, the pile-up jam (the owner's pick D, 2026-12-25; was 434878, before it 553150)
    'secret-plunger':  ('one', 0.8, [342815], 0.06),      # the toilet's plunger
    'secret-hiccup':   ('one', 0.8, [508900], 0.05),      # the air lift's hiccup
    'secret-cheer':    ('whole', 3.0, [264377], 0.03),    # huzzah, the coaster's loop
    'secret-fanfare':  ('whole', 2.5, [242207], 0.04),    # plinko dead center, royal flush
    'secret-rimshot':  ('whole', 1.6, [271208], 0.06),    # ba-dum-tss
    'secret-musicbox': ('whole', 5.0, [195355], 0.03),    # the jack's crank, turned by hand
    'secret-icecream': ('whole', 4.0, [152362], 0.03),    # the ice cream truck
    'secret-chirp':    ('one', 1.0, [693113], 0.03),      # the bird on the signal
    'secret-steam':    ('span', (3.6, 5.6), [438641], 0.03),    # the water tank's steam (a voice says "number twenty-four" first)
    'secret-slide':    ('one', 2.0, [432546], 0.04),      # the falling whistle
    'secret-bell':     ('whole', 1.5, [173932], 0.05),    # the Lazy Susan's dinner bell
}


def main():
    path = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(path))
    only = sys.argv[1:]
    for name, (kind, secs, ids, level) in SOUNDS.items():
        if only and name not in only: continue
        span = secs if kind == 'span' else None
        clips = cut(kind, 0 if span else int(secs * SR), [preview(i) for i in ids], span)
        g = 0.9 / max(np.abs(c).max() for c in clips)
        gain = level / (max(loudness(c) for c in clips) * g)
        files = []
        for k, c in enumerate(clips):
            fn = f'{name}{"-" + str(k + 1) if len(clips) > 1 else ""}.mp3'
            subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', os.path.join(OUT, fn)],
                           input=(c * g).astype(np.float32).tobytes(), check=True)
            files.append(fn)
        manifest[name] = {'files': files, 'gain': round(float(gain), 4), 'secs': round(max(len(c) for c in clips) / SR, 3), 'source': ids}
        print(f'{name:16} {kind:5} {len(files)} file(s) {manifest[name]["secs"]:5.2f}s gain {gain:.3f}')
    json.dump(manifest, open(path, 'w'), indent=1)


if __name__ == '__main__':
    main()
