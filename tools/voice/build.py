"""
Records Marblebot's lines (tools/voice/lines.json, made by lines.test.ts) as small MP3s in public/voice, and writes
public/voice/manifest.json ({hash: seconds}). Only new lines are recorded; clips for lines that are gone are removed.

Voice: Kokoro v1.0 (Apache 2.0), the British voice "bf_alice", 5% faster, then the "little robot" effect the owner
chose (2026-12-18): three semitones higher and a light ring of two short metal echoes (combs at 3.1 and 4.7 ms).

    pip install kokoro-onnx soundfile scipy librosa      (and ffmpeg)
    python3 tools/voice/build.py                         (downloads the model, 350 MB, to ~/.cache/kokoro once)
    python3 tools/voice/build.py --all                   (re-record everything, after changing the voice)
"""
import hashlib, json, os, re, subprocess, sys, tempfile, urllib.request
import numpy as np, soundfile as sf, librosa
from scipy import signal

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'voice')
CACHE = os.path.expanduser('~/.cache/kokoro')
MODEL_URL = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/'
VOICE, LANG, SEMITONES = 'bf_alice', 'en-gb', 3

def key(text):  # same as src/voiceKey.ts
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r"[’']", '', text.lower())).strip()

def fnv(k):  # same as voiceHash in src/voiceKey.ts
    h = 0x811c9dc5
    for c in k:
        h ^= ord(c); h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

# How the voice says words it gets wrong (whole words, case kept).
SAY_AS = {'GO': 'go', 'GO!': 'go!', 'Marblebot': 'Marble-bot', 'OK': 'okay'}

def spoken(text):
    return re.sub(r"[A-Za-z][\w!'-]*", lambda m: SAY_AS.get(m.group(0), m.group(0)), text)

def comb(x, sr, ms, g):
    d = int(sr * ms / 1000)
    return signal.lfilter([1], [1] + [0] * (d - 1) + [-g], x)

def norm(y): return y / (np.max(np.abs(y)) + 1e-9)

def little_robot(x, sr, semitones=SEMITONES):
    x = librosa.effects.pitch_shift(x.astype(np.float32), sr=sr, n_steps=semitones).astype(np.float64)
    ring = 0.5 * comb(x, sr, 3.1, 0.5) + 0.5 * comb(x, sr, 4.7, 0.45)
    return norm(0.65 * norm(x) + 0.35 * norm(ring))

def trim(x, sr, floor=0.01):
    loud = np.where(np.abs(x) > floor)[0]
    if not len(loud): return x
    a, b = max(0, loud[0] - int(0.02 * sr)), min(len(x), loud[-1] + int(0.08 * sr))
    return x[a:b]

# How Marblebot speaks (owner, 2026-12-18: "a bit rushed", "doesn't pause at the end of a sentence"): each sentence is
# said on its own, a little slower, with a real pause after it; exclamations a touch quicker and higher.
STYLE = {'speed': 0.92, 'excl_speed': 1.0, 'excl_semis': 1.0, 'split': True,
         'gaps': {'.': 0.38, '!': 0.42, '?': 0.45, ':': 0.3, ';': 0.3}}

def sentences(text):
    parts = [p.strip() for p in re.split(r'(?<=[.!?:;])\s+(?=["“A-Z0-9])', text) if p.strip()]
    return parts or [text]

def render(k, text, st=None):
    st = st or STYLE
    parts = sentences(text) if st['split'] else [text]
    out, sr = [], 24000
    for i, p in enumerate(parts):
        excl = p.rstrip('"”').endswith('!')
        a, sr = k.create(spoken(p), voice=VOICE, speed=st['excl_speed'] if excl else st['speed'], lang=LANG)
        y = trim(little_robot(trim(a, sr), sr, SEMITONES + (st['excl_semis'] if excl else 0)), sr)
        y = y / (np.sqrt(np.mean(y[np.abs(y) > 0.02] ** 2)) + 1e-9)
        out.append(y)
        if i < len(parts) - 1: out.append(np.zeros(int(sr * st['gaps'].get(p.rstrip('"”')[-1:], 0.25))))
    y = np.concatenate(out)
    y = y / (np.sqrt(np.mean(y[np.abs(y) > 0.02] ** 2)) + 1e-9) * 0.14     # same loudness for every line
    return np.clip(y, -0.98, 0.98), sr

def main():
    from kokoro_onnx import Kokoro
    os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    for f in ('kokoro-v1.0.onnx', 'voices-v1.0.bin'):
        p = os.path.join(CACHE, f)
        if not os.path.exists(p):
            print('downloading', f); urllib.request.urlretrieve(MODEL_URL + f, p)
    k = Kokoro(os.path.join(CACHE, 'kokoro-v1.0.onnx'), os.path.join(CACHE, 'voices-v1.0.bin'))
    lines = json.load(open(os.path.join(HERE, 'lines.json')))
    man_path = os.path.join(OUT, 'manifest.json')
    old = {} if '--all' in sys.argv or not os.path.exists(man_path) else json.load(open(man_path))
    man, todo = {}, []
    for t in lines:
        h = fnv(key(t))
        if h in old and os.path.exists(os.path.join(OUT, h + '.mp3')): man[h] = old[h]
        elif h not in man: todo.append((h, t)); man[h] = 0
    print(len(lines), 'lines,', len(todo), 'to record')
    tmp = tempfile.mkdtemp()
    for i, (h, t) in enumerate(todo):
        y, sr = render(k, t)
        w = os.path.join(tmp, 'x.wav'); sf.write(w, y, sr)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', w, '-ac', '1', '-b:a', '32k', os.path.join(OUT, h + '.mp3')], check=True)
        man[h] = round(len(y) / sr, 2)
        if i % 50 == 0:
            print(i, t, flush=True)
            json.dump(dict(sorted((a, b) for a, b in man.items() if b)), open(man_path, 'w'), separators=(',', ':'))   # progress survives a stop
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f[:-4] not in man: os.remove(os.path.join(OUT, f))
    json.dump(dict(sorted(man.items())), open(man_path, 'w'), separators=(',', ':'))
    print('done', len(man), 'clips')

if __name__ == '__main__':
    main()
