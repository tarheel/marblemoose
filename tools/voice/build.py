"""
Records Marblebot's lines (tools/voice/lines.json, made by lines.test.ts) as small MP3s in public/voice, and writes
public/voice/manifest.json ({hash: seconds}). Only new lines are recorded; clips for lines that are gone are removed.

Voice (owner, 2026-12-23): Supertonic 3, preset voice 4 ("C" on his listening page), four half steps higher, with the
"Doubled 4" robot effect. No ending is ever cut or patched: a take that is not right is thrown away and said again.
Every take is checked by a speech recognizer (Parakeet) before and after the effect, and for a hiss after the last word.

    pip install sherpa-onnx kokoro-onnx scipy soundfile pyworld      (and ffmpeg; kokoro-onnx only for its word-to-sound tables)
    python3 tools/voice/build.py                 (downloads both models to ~/.cache/marblebot-voice once)
    python3 tools/voice/build.py --redo WORD     (record again every line with that word)
    python3 tools/voice/build.py --all           (record everything again, after changing the voice: hours)

Finished phrases are kept in ~/.cache/marblebot-voice/phrases, so a stopped run goes on where it was.
"""
import difflib, hashlib, json, os, re, subprocess, sys, tarfile, urllib.request
from multiprocessing import Pool
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'public', 'voice')
CACHE = os.path.expanduser('~/.cache/marblebot-voice')
PHRASES = os.path.join(CACHE, 'phrases')
RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/'
SPEAKER = 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11'
LISTENER = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8'
SR = 24000

VOICE, SEMITONES, SPEED, STEPS = 4, 4, 1.05, 16
# The pause after a sentence (s), by how it ends.
GAPS = {'.': 0.22, '!': 0.24, '?': 0.27, ':': 0.17, ';': 0.17}
# How many times a phrase may be said to get a good take: plain ones, and ones with an expression to catch.
TAKES, LIVELY_TAKES = 6, 8

def key(text):  # same as src/voiceKey.ts
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r"[’']", '', text.lower())).strip()

def fnv(k):  # same as voiceHash in src/voiceKey.ts
    h = 0x811c9dc5
    for c in k:
        h ^= ord(c); h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

# How the voice is told to say words it gets wrong (whole words, any case). Owner, 2026-12-23: "chute" starts like
# "shoot", not "choose". "Trebuchet" as written ends in a "t".
SAY_AS = {'chute': 'shoot', 'chutes': 'shoots', 'trebuchet': 'treb-you-shay', 'marblebot': 'Marble-bot', 'ok': 'okay', 'go': 'go'}
# The same for a phrase that is only that word. ("Shoot" alone can come out as a rude word; "Shute" does not.)
ALONE_AS = {'chute': 'Shute'}

def spoken(text, alone_too=True):
    alone = re.sub(r'\W', '', text).lower()
    if alone_too and alone in ALONE_AS: return re.sub(r'\w+', ALONE_AS[alone], text)
    def say(m):
        w = m.group(0); s = SAY_AS.get(w.lower())
        return w if s is None else s[0].upper() + s[1:] if w[0].isupper() and not w.isupper() else s
    return re.sub(r"[A-Za-z]+", say, text)

def sentences(text):
    return [p.strip() for p in re.split(r'(?<=[.!?:;])\s+(?=["“A-Z0-9])', text) if p.strip()] or [text]

# ---- the robot effect ----

def rms(x):
    loud = np.abs(x) > 0.02 * np.abs(x).max()
    return x / (np.sqrt(np.mean(x[loud] ** 2)) + 1e-9) if loud.any() else x

def norm(x): return x / (np.max(np.abs(x)) + 1e-9)

def wobble(x, ms, depth, hz, phase=0):
    """A copy that comes `ms` later and drifts back and forth, so its pitch sways."""
    t = np.arange(len(x))
    return np.interp(t - (ms + depth * np.sin(2 * np.pi * hz * t / SR + phase)) * SR / 1000, t, x, left=0)

def octave_down(x):
    import pyworld
    x = np.ascontiguousarray(x, dtype=np.float64)
    f, t = pyworld.harvest(x, SR, f0_floor=90, f0_ceil=650)
    y = pyworld.synthesize(f * 0.5, pyworld.cheaptrick(x, f, t, SR), pyworld.d4c(x, f, t, SR), SR)
    return np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]

def robot(x):
    """The voice, two swaying copies, and a twin an octave lower."""
    return rms(x) + rms(wobble(x, 12, 2.6, 1.9)) + rms(wobble(x, 19, 3.0, 1.4, 2)) + 1.1 * rms(octave_down(x))

def finish(x):
    """The effect, then only the silence before and after goes, and every phrase gets the same loudness."""
    y = norm(robot(np.concatenate([np.zeros(3600), norm(x), np.zeros(4800)])))
    on = np.where(np.abs(y) > 0.006)[0]
    y = y[max(0, on[0] - 700):on[-1] + 2400].copy()
    y[:200] *= np.linspace(0, 1, 200); y[-1000:] *= np.linspace(1, 0, 1000)
    return level(y)

def level(y): return np.clip(y / (np.sqrt(np.mean(y[np.abs(y) > 0.02] ** 2)) + 1e-9) * 0.14, -0.98, 0.98)

# ---- judging a take ----

# How long a hissing sound may last at the end of a phrase (ms), by its last sound. Anything else (vowels, n, m, l, r)
# may have none: owner, 2026-12-21, "Your marble won" must never sound like "wons", in exactly zero lines.
HISS_OK = {'s': 320, 'z': 320, 'ʃ': 320, 'ʒ': 320, 'f': 200, 'θ': 200, 't': 200, 'k': 120, 'p': 100, 'd': 80, 'v': 80, 'ð': 80}
HISS_TOLERANCE = 20

def last_sound(ph):
    w = re.sub(r'[^\w]', '', re.sub('[ˈˌː]', '', ph.split()[-1])) if ph.split() else ''
    return w[-1:]

def hiss_ms(a, ph):
    """How long the hiss after the voice lasts, in ms (sound above 2.5 kHz after the last frame with real low sound)."""
    hop = SR // 100; n = len(a) // hop
    S = np.abs(np.fft.rfft(a[:n * hop].reshape(n, hop) * np.hanning(hop), axis=1)) ** 2
    f = np.fft.rfftfreq(hop, 1 / SR); low, high = S[:, f < 2500].sum(1) ** 0.5, S[:, f >= 2500].sum(1) ** 0.5
    top = (S.sum(1) ** 0.5).max() + 1e-9
    voiced = np.where((low > 0.06 * top) & (low > 0.7 * high))[0]
    v = voiced[-1] + 1 if len(voiced) else n
    # A faint rumble can come after the hiss: go back over any hiss with nothing louder than that after it.
    hiss = (high > low) & (high > 0.015 * top); end = v
    for i in range(end - 1, max(0, end - 35), -1):
        if low[i] > 0.15 * top: break
        if hiss[i]: v = i
        elif v < end: break
    return int((high[v:] > 0.015 * top).sum()) * 10

def hisses(a, ph): return hiss_ms(a, ph) > HISS_OK.get(last_sound(ph), 0) + HISS_TOLERANCE

def rises(text):
    """A question answered yes or no, or a "right?" on the end, goes up at the end; "What...?" and "Who...?" need not."""
    t = re.sub(r'[^a-z ]', '', text.lower()).strip()
    return text.rstrip('"”').endswith('?') and not re.match(r'(and )?(what|whats|who|when|where|why|which|how)\b', t)

def pitch(x):
    """In half steps above 200 Hz: the middle, the spread, and the last quarter second against the middle."""
    import pyworld
    f = pyworld.harvest(np.ascontiguousarray(x, dtype=np.float64), SR, f0_floor=110, f0_ceil=700)[0]
    f = f[f > 0]
    if len(f) < 8: return 0, 0, 0
    s = 12 * np.log2(f / 200); m = np.median(s)
    return m, np.percentile(s, 95) - np.percentile(s, 5), np.median(s[-12:]) - m

def feeling(text, x):
    """How well a take has the expression its last mark asks for (1 or more is plenty)."""
    m, spread, end = pitch(x)
    if text.rstrip('"”').endswith('!'): return -3 if m > 9 else m / 3 + (spread - 11) / 12     # 9 and up is a shriek
    if rises(text): return end / 2
    return 1

# ---- saying and listening ----

M = {}

def start():
    """Loads both models, once in each worker."""
    import sherpa_onnx as s
    from kokoro_onnx.tokenizer import Tokenizer
    d = os.path.join(CACHE, SPEAKER, '')
    c = s.OfflineTtsModelConfig(num_threads=1)
    c.supertonic = s.OfflineTtsSupertonicModelConfig(*[d + f for f in ('duration_predictor.int8.onnx', 'text_encoder.int8.onnx',
        'vector_estimator.int8.onnx', 'vocoder.int8.onnx', 'tts.json', 'unicode_indexer.bin', 'voice.bin')])
    M['say'] = s.OfflineTts(s.OfflineTtsConfig(model=c))
    d = os.path.join(CACHE, LISTENER, '')
    M['hear'] = s.OfflineRecognizer.from_transducer(d + 'encoder.int8.onnx', d + 'decoder.int8.onnx', d + 'joiner.int8.onnx',
        d + 'tokens.txt', num_threads=1, model_type='nemo_transducer')
    M['sounds'] = Tokenizer(); M['s'] = s

def say(text):
    """One take. It is spoken slower and played faster, which raises the voice with no filter and keeps the pace."""
    up = 2 ** (SEMITONES / 12)
    c = M['s'].GenerationConfig(); c.sid = VOICE; c.num_steps = STEPS; c.speed = SPEED / up; c.extra = {'lang': 'en'}
    a = M['say'].generate(re.sub('!+', '!!!', spoken(text)), c)          # one "!" hardly changes this voice, three do
    return level(resample_poly(np.array(a.samples, dtype=np.float64), round(SR / (a.sample_rate * up) * 2000), 2000))

def hear(y):
    st = M['hear'].create_stream()
    st.accept_waveform(16000, np.concatenate([np.zeros(4000), resample_poly(y, 2, 3), np.zeros(8000)]).astype(np.float32))
    M['hear'].decode_stream(st)
    return st.result.text

def sounds(text): return re.sub(r'[^\w]', '', re.sub('[ˈˌː]', '', M['sounds'].phonemize(spoken(text, False), 'en-us')))

def alike(said, heard):
    """1 if the recognizer heard the same sounds ("won" and "one" are), else how close it came."""
    return difflib.SequenceMatcher(None, sounds(said), sounds(heard), autojunk=False).ratio() if heard else 0

def path(text): return os.path.join(PHRASES, hashlib.md5(text.encode()).hexdigest())

def phrase(text):
    """Says a phrase until a take is clear before and after the effect, ends clean, and has its expression."""
    ph = M['sounds'].phonemize(spoken(text), 'en-us')
    want = text.rstrip('"”').endswith('!') or rises(text)
    best = None
    for n in range(2 * LIVELY_TAKES):
        if n >= (LIVELY_TAKES if want else TAKES) and best: break        # more only while every take hissed
        x = say(text)
        if hisses(x, ph): continue
        dry, feel = alike(text, hear(x)), min(1, feeling(text, x))
        if best and dry + 0.05 < best['dry']: continue
        y = finish(x)
        if hisses(y, ph): continue
        heard = hear(y); wet = alike(text, heard)
        score = 2 * (dry == 1) + 2 * (wet == 1) + dry + wet + feel
        if not best or score > best['score']:
            best = dict(text=text, score=score, dry=dry, wet=wet, feel=round(float(feel), 2), heard=heard, takes=n + 1, y=y)
        if dry == 1 and wet == 1 and feel >= 1: break
    if not best: return dict(text=text, failed=True)
    sf.write(path(text) + '.wav', best.pop('y'), SR, subtype='PCM_16')
    json.dump(best, open(path(text) + '.json', 'w'))
    return best

def get(url, name):
    if os.path.isdir(os.path.join(CACHE, name)): return
    print('downloading', name); f, _ = urllib.request.urlretrieve(RELEASES + url + name + '.tar.bz2')
    with tarfile.open(f) as t: t.extractall(CACHE, filter='data')

def write(h, text):
    """Joins a line's sentences, with a pause after each, into its MP3."""
    parts, out = sentences(text), []
    for i, p in enumerate(parts):
        out.append(sf.read(path(p) + '.wav')[0])
        if i < len(parts) - 1: out.append(np.zeros(int(SR * GAPS.get(p.rstrip('"”')[-1:], 0.17))))
    y = np.concatenate(out).astype(np.float32)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '48k',
                    os.path.join(OUT, h + '.mp3')], input=y.tobytes(), check=True)
    return round(len(y) / SR, 2)

def main():
    os.makedirs(PHRASES, exist_ok=True); os.makedirs(OUT, exist_ok=True)
    get('tts-models/', SPEAKER); get('asr-models/', LISTENER)
    lines = json.load(open(os.path.join(HERE, 'lines.json')))
    man_path = os.path.join(OUT, 'manifest.json')
    old = {} if '--all' in sys.argv or not os.path.exists(man_path) else json.load(open(man_path))
    if '--redo' in sys.argv:
        w = re.compile(r'\b' + re.escape(sys.argv[sys.argv.index('--redo') + 1]) + r'\b', re.I)
        for t in filter(w.search, lines):
            old.pop(fnv(key(t)), None)
            for p in filter(w.search, sentences(t)):
                if os.path.exists(path(p) + '.json'): os.remove(path(p) + '.json')
    man, todo = {}, {}
    for t in lines:
        h = fnv(key(t))
        if h in old and os.path.exists(os.path.join(OUT, h + '.mp3')): man[h] = old[h]
        elif h not in todo: todo[h] = t
    need = [p for p in dict.fromkeys(p for t in todo.values() for p in sentences(t)) if key(p) and not os.path.exists(path(p) + '.json')]
    print(len(lines), 'lines,', len(todo), 'to record,', len(need), 'new phrases', flush=True)
    failed = []
    if need:
        with Pool(os.cpu_count(), start) as pool:
            for i, r in enumerate(pool.imap_unordered(phrase, need)):
                if r.get('failed'): failed.append(r['text'])
                if i % 25 == 0: print(i, r, flush=True)
    if failed: raise SystemExit(f'No take without a hiss at the end: {failed}. Run again, or add a SAY_AS.')
    for h, t in todo.items(): man[h] = write(h, t)
    for f in os.listdir(OUT):
        if f.endswith('.mp3') and f[:-4] not in man: os.remove(os.path.join(OUT, f))
    json.dump(dict(sorted(man.items())), open(man_path, 'w'), separators=(',', ':'))
    unsure = [r for r in (json.load(open(path(p) + '.json')) for t in todo.values() for p in sentences(t) if key(p)) if r['wet'] < 0.8]
    for r in sorted(unsure, key=lambda r: r['wet']): print('listen to:', r['text'], '| heard as', r['heard'])
    print('done', len(man), 'clips')

if __name__ == '__main__':
    main()
