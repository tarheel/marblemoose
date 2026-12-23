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

# Words no respelling fixes, by their sounds: the voice's reading (espeak, British) and what it should say. Owner,
# 2026-12-21: gondola was said gon-DOLE-ah; it is GON-duh-luh. A line with one of these words is spoken from its sounds.
# After adding one, re-record its lines: python3 tools/voice/build.py --redo gondola
SOUND_AS = {'gondola': ('ɡəndˈəʊlə', 'ɡˈɒndələ')}

def sounds_fixed(k, text):
    """The line's sounds with SOUND_AS applied, or None if it has none of those words."""
    words = [w for w in SOUND_AS if re.search(r'\b' + w + r'\b', text, re.I)]
    if not words: return None
    ph = k.tokenizer.phonemize(spoken(text), LANG)
    for w in words:
        bad, good = SOUND_AS[w]
        if bad not in ph: raise SystemExit(f'SOUND_AS: no {bad!r} for {w!r} in {ph!r} ({text!r})')
        ph = ph.replace(bad, good)
    return ph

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

# Short sentences are recorded on their own too (owner, 2026-12-18: "Too slow." alone was the one take that sounded right).
SEPARATE_SHORT = True

# How Marblebot speaks. Owner, 2026-12-18: keep the quick enunciation (1.05), but pause properly after commas, sentences
# and between phrases. So each phrase is said on its own (a sentence, or a part of one after a comma when both sides have
# a few words) with a pause after it; cheers a semitone higher. Each phrase gets silence before the pitch shift and a
# short fade, so a word does not start with a click ("T-hi" in the slower round-2 takes).
STYLE = {'speed': 1.05, 'excl_speed': 1.05, 'excl_semis': 1.0, 'split': True, 'commas': True,
         'gaps': {'.': 0.3, '!': 0.32, '?': 0.35, ':': 0.25, ';': 0.25, ',': 0.12}}

def sentences(text, commas=False):
    parts = [p.strip() for p in re.split(r'(?<=[.!?:;])\s+(?=["“A-Z0-9])', text) if p.strip()] or [text]
    # A very short sentence ("Hi!", "Too slow.") goes with the next one: said alone, Kokoro starts it badly ("T-hi").
    merged = []
    for p in parts:
        if merged and len(merged[-1].split()) < 3 and not SEPARATE_SHORT: merged[-1] += ' ' + p
        else: merged.append(p)
    parts = merged
    if not commas: return parts
    out = []
    for p in parts:
        bits = re.split(r'(?<=,)\s+', p)
        cur = ''
        for b in bits:   # only split where both sides have at least three words
            if cur and len(cur.split()) >= 3 and len(b.split()) >= 3: out.append(cur); cur = b
            else: cur = (cur + ' ' + b).strip()
        out.append(cur)
    return out

def deblip(a, sr, text):
    """Said on its own, a phrase that starts with a vowel or "h" ("Hi!", "I'm Marblebot.") begins with a small stray
    burst, a dip, then the word ("T-hi"). The burst and dip are cut and the word fades in. Phrases starting with other
    letters are left alone (a "T" or "P" burst is real)."""
    if not re.match(r'["“]?[AEIOUHaeiouh]', text): return a
    hop = int(0.01 * sr); n = min(len(a) // hop, 40)
    env = np.array([np.sqrt(np.mean(a[i * hop:(i + 1) * hop] ** 2)) for i in range(n)])
    top = env.max()
    if top <= 0: return a
    on = np.where(env > 0.01)[0]
    main = np.where(env >= 0.5 * top)[0]
    if not len(on) or not len(main): return a
    s0, m = on[0], main[0]
    for d in range(s0 + 2, m):
        blip = env[s0:d].max()
        if blip < 0.4 * top and env[d] < 0.6 * blip and env[d] == env[d:m].min():
            b = a.copy(); b[:d * hop] = 0
            f = int(0.012 * sr); b[d * hop:d * hop + f] *= np.linspace(0, 1, f)
            return b
    return a

# How long a hissing sound may last at the end of a phrase (ms), by the last sound of its last word. Everything not
# listed (vowels, n, m, l, ...) may have none.
HISS_OK = {'s': 260, 'z': 260, 'ʃ': 200, 'ʒ': 160, 'f': 60, 'θ': 60, 'v': 30, 'ð': 30, 't': 20, 'k': 20, 'p': 10, 'd': 0}
HISS_TOLERANCE = 20
SOFT_T = 3500

def hiss_allowed(ph):
    """The longest hiss (ms) the phrase with these sounds may end in."""
    ph = re.sub(r'[^\w]', '', re.sub('[ˈˌː]', '', ph.split()[-1] if ph.split() else ''))
    if not ph: return 0
    ok = HISS_OK.get(ph[-1], 0)
    if ph[-1] in 'tkpd' and ph[-2:-1] and ph[-2] in 'szʃf': ok += 160    # "first": the s runs into the t
    return ok

def ending(a, sr, stop=False):
    """The end of a phrase, in 10 ms frames: where the voice stops (its last frame with real low sound), and for each
    frame its hiss, the level above 2.5 kHz (1 = the phrase's loudest frame)."""
    hop = int(0.01 * sr); n = len(a) // hop
    S = np.abs(np.fft.rfft(a[:n * hop].reshape(n, hop) * np.hanning(hop), axis=1)) ** 2
    f = np.fft.rfftfreq(hop, 1 / sr); low, high = S[:, f < 2500].sum(1) ** 0.5, S[:, f >= 2500].sum(1) ** 0.5
    top = (S.sum(1) ** 0.5).max()
    voiced = np.where((low > 0.06 * top) & (low > 0.7 * high))[0]
    v = voiced[-1] + 1 if len(voiced) else n
    # A faint rumble can follow the hiss, and after a last "t" or "d" even a stray "uh" ("right-suh"). Neither is the
    # word: go back over any hiss with nothing louder than that after it.
    hiss = (high > low) & (high > 0.015 * top); end = v
    # (With a "t" of its own after the voice, what comes before is the word: in "Cat" the first hiss is the c.)
    if v < n and (high[v:] * hiss[v:]).max() > 0.05 * top: stop = False
    for i in range(end - 1, max(0, end - 35), -1):
        if low[i] > (0.55 if stop and i > end - 22 else 0.15) * top: break
        if hiss[i] and (low[i:end].max() <= 0.15 * top or hiss[max(0, i - 3):i + 1].all()): v = i
        elif v < end and not hiss[i]: break          # the start of that hiss
    return v, high / top, hop

def is_stop(ph):
    """The phrase ends in t, k, p or d, and nothing earlier in its last word hisses ("set": there the hiss is the s)."""
    w = re.sub(r'[^\w]', '', ph.split()[-1]) if ph.split() else ''
    return w[-1:] in tuple('tkpd') and not re.search('[szʃʒfθ]', w)

def hiss_ms(a, sr, ph):
    """How long the hiss after the voice lasts."""
    v, high, _ = ending(a, sr, is_stop(ph)); return int((high[v:] > 0.015).sum()) * 10

def dehiss(a, sr, ph):
    """Kokoro often ends a phrase with a breathy hiss after the last word, heard as an "s" (owner, 2026-12-21: "Your
    marble won" sounded like "wons"; it must be in no line at all). After the voice stops, only as much hiss is kept as
    the last sound needs: a "t" its burst, an "s" its length, a vowel or an "n" nothing (just its low sound dying away).
    phrase() then refuses a take that still has more."""
    ok = hiss_allowed(ph); v, high, hop = ending(a, sr, is_stop(ph))
    if ok:
        on = np.where(high[v:] > 0.015)[0]           # past the silence before a "t"
        if not len(on): return a
        end = (v + on[0]) * hop + int(ok / 1000 * sr)
        if end >= len(a): return a
        b = a[:end].copy()
        if re.sub(r'[^\w]', '', ph)[-1:] in 'tkpd':   # a soft tap: this voice's "t" is so sharp it is heard as "ts"
            at = (v + on[0]) * hop; b[at:] = signal.sosfiltfilt(signal.butter(4, SOFT_T, fs=sr, output='sos'), b)[at:]
        fl = min(int(0.015 * sr), len(b)); b[-fl:] *= np.linspace(1, 0, fl)
        return b
    b = a[:min(len(a), v * hop + int(0.05 * sr))].copy(); at = max(0, v * hop - hop); fl = len(b) - at
    soft = signal.sosfiltfilt(signal.butter(6, 2000, fs=sr, output='sos'), b)
    x = np.minimum(1, np.arange(fl) / hop)           # over to the low sound within one frame, then out
    b[at:] = (b[at:] * (1 - x) + soft[at:] * x) * np.linspace(1, 0, fl)
    return b

def phrase(k, text, speed, semis):
    ph = sounds_fixed(k, text) or k.tokenizer.phonemize(spoken(text), LANG)
    a, sr = k.create(ph, voice=VOICE, speed=speed, lang=LANG, is_phonemes=True)
    a = dehiss(deblip(a, sr, text), sr, ph)
    pad = np.zeros(int(0.15 * sr))
    y = trim(little_robot(np.concatenate([pad, a, pad]), sr, semis), sr, 0.02)
    for _ in range(3): y = dehiss(y, sr, ph)       # again: the effect smears a short burst ("t") into a longer one
    y = trim(y, sr, 0.02)
    f = int(0.006 * sr); ramp = np.linspace(0, 1, f)
    y[:f] *= ramp; y[-f:] *= ramp[::-1]
    if hiss_ms(y, sr, ph) > hiss_allowed(ph) + HISS_TOLERANCE:
        raise SystemExit(f'{text!r} still ends in {hiss_ms(y, sr, ph):.0f} ms of hiss (sounds {ph!r})')
    return y, sr

def render(k, text, st=None):
    st = st or STYLE
    parts = sentences(text, st.get('commas', False)) if st['split'] else [text]
    out, sr = [], 24000
    for i, p in enumerate(parts):
        excl = p.rstrip('"”').endswith('!')
        y, sr = phrase(k, p, st['excl_speed'] if excl else st['speed'], SEMITONES + (st['excl_semis'] if excl else 0))
        out.append(y / (np.sqrt(np.mean(y[np.abs(y) > 0.02] ** 2)) + 1e-9))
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
    # --redo WORD: record again every line with that word (after a SOUND_AS or SAY_AS change).
    if '--redo' in sys.argv:
        w = sys.argv[sys.argv.index('--redo') + 1]
        for t in json.load(open(os.path.join(HERE, 'lines.json'))):
            if re.search(r'\b' + re.escape(w) + r'\b', t, re.I): old.pop(fnv(key(t)), None)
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
