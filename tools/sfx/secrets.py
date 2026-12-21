#!/usr/bin/env python3
"""
Adds the toys-with-secrets recordings (src/secretSounds.ts) to public/sfx without touching the other files: the same
cutting and loudness rules as build.py, but only for the sounds below, merged into public/sfx/manifest.json.
Every recording is CC0 (public domain) from freesound.org. Each name's loudness is set here (the level a made-up sound
would have had), in the same units as tools/sfx/levels.json.

Run from the repository root: python3 tools/sfx/secrets.py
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
}


def main():
    path = os.path.join(OUT, 'manifest.json')
    manifest = json.load(open(path))
    for name, (kind, secs, ids, level) in SOUNDS.items():
        clips = cut(kind, int(secs * SR), [preview(i) for i in ids])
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
