"""
Records Marblebot's lines (tools/voice/lines.json, made by lines.test.ts) as small MP3s in public/voice, and writes
public/voice/manifest.json ({hash: seconds}). Only new lines are recorded; clips for lines that are gone are removed.

Voice (owner, 2026-12-23): Supertonic 3, preset voice 4 ("C" on his listening page), five half steps higher, with the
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

# (Six half steps up and more, the recognizer loses most one-word lines; five is as clear as four.)
VOICE, SEMITONES, SPEED, STEPS = 4, 5, 1.05, 16
# The pause after a sentence (s), by how it ends.
GAPS = {'.': 0.22, '!': 0.24, '?': 0.27, ':': 0.17, ';': 0.17}
# How many times a phrase may be said to get a good take: plain ones, and ones with an expression to catch.
TAKES, LIVELY_TAKES = 6, 10
# How fast a line may go (slowest, fastest), in syllables a second. Not in sounds: "Have you seen a cow fly?" has few, and
# rushed by at 6.2 syllables a second while passing for normal (owner, 2026-12-23: "obviously faster than normal speech").
PACE = {'?': (4.0, 4.6), '!': (3.8, 5.0), '.': (0, 5.0)}

def key(text):  # same as src/voiceKey.ts
    return re.sub(r'[^a-z0-9]+', ' ', re.sub(r"[’']", '', text.lower())).strip()

def fnv(k):  # same as voiceHash in src/voiceKey.ts
    h = 0x811c9dc5
    for c in k:
        h ^= ord(c); h = (h * 0x01000193) & 0xffffffff
    return '%08x' % h

# How the voice is told to say words it gets wrong (whole words, any case). Owner, 2026-12-23: "chute" starts like
# "shoot", not "choose". "Trebuchet" as written ends in a "t".
# "Gondola" is GON-duh-luh, not gon-DOLE-ah (alone it comes out right as written). The owner picked this one of four by ear.
SAY_AS = {'gondola': 'gondla', 'chute': 'shoot', 'chutes': 'shoots', 'trebuchet': 'treb-you-shay', 'marblebot': 'Marble-bot', 'undo': 'un-doo', 'zebra': 'zee-bra', 'meteor': 'meatyore', 'ok': 'okay', 'go': 'go'}
# "Undo" came out as UN-doh; it is un-DOO (the owner picked this one of four, 2026-12-24).
# "Zebra" is ZEE-bra and "meteor" MEE-tee-or, for American children; the accent is otherwise left British (owner, same day).
# The same for a phrase that is only that word. ("Shoot" alone can come out as a rude word; "Shute" does not.)
ALONE_AS = {'chute': 'Shute', 'gondola': 'Gondola'}

def spoken(text, alone_too=True):
    text = text.replace('+', 'plus')
    alone = re.sub(r'\W', '', text).lower()
    if alone_too and alone in ALONE_AS: return re.sub(r'\w+', ALONE_AS[alone], text)
    def say(m):
        w = m.group(0); s = SAY_AS.get(w.lower())
        return w if s is None else s[0].upper() + s[1:] if w[0].isupper() and not w.isupper() else s
    return re.sub(r"[A-Za-z]+", say, text)

def sentences(text):
    return [p.strip() for p in re.split(r'(?<=[.!?:;])\s+(?=["“A-Z0-9])', text) if re.search(r'\w', p)] or [text]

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
    f, t = pyworld.harvest(x, SR, f0_floor=100, f0_ceil=1000)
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

def yes_or_no(text):
    """A question answered yes or no, or a "right?" on the end: it goes well up at the end. "What...?" and "Who...?" go up less."""
    t = re.sub(r'[^a-z ]', '', text.lower()).strip()
    return not re.match(r'(and )?(what|whats|who|whos|when|where|why|which|how)\b', t)

def asks(text): return text.rstrip('"”').endswith('?')
def cheers(text): return text.rstrip('"”').endswith('!')

def melody(x):
    """The voice's pitch over time, in half steps above 200 Hz: times, pitches, where it is voiced, and its middle."""
    import pyworld
    f, t = pyworld.harvest(np.ascontiguousarray(x, dtype=np.float64), SR, f0_floor=120, f0_ceil=800)
    loud = np.array([np.sqrt(np.mean(x[max(0, int(a * SR) - 240):int(a * SR) + 240] ** 2) + 1e-12) for a in t])
    on = (f > 0) & (loud > 0.06 * loud.max())
    if on.sum() < 20: return None
    s = 12 * np.log2(np.where(on, f, 1) / 200); m = np.median(s[on])
    return t, np.where(s < m - 9, s + 12, s), on, m                      # a creaky end reads an octave low

def ending(x):
    """How far the end is above the lowest point of the last third of a second, above the middle, and when it ends."""
    k = melody(x)
    if not k: return 0, 0, 0
    t, s, on, m = k; i = np.where(on)[0]; last = t[i[-1]]; end = np.median(s[i[-8:]])
    return end - s[i][t[i] > last - 0.35].min(), end - m, last

def missing(text, x):
    """How much higher a question should end (half steps). Its end is never raised afterward: that also hurried it."""
    up, over, _ = ending(x)
    return max(0, max(5 - up, 4 - over) if yes_or_no(text) else 3 - up)

def syllables(text):
    ph = re.sub('[ˈˌː]', '', M['sounds'].phonemize(spoken(text, False), 'en-us'))
    return sum(max(1, len(re.findall('[aeiouæɑɒɔəɚɛɜɝɪʊʌɐᵻ]+', w))) for w in ph.split())

def feeling(text, x):
    """How well a take has the expression its last mark asks for (1 or more is plenty)."""
    if cheers(text):
        k = melody(x)
        if not k: return 0
        _, s, on, m = k; up = m - (SEMITONES - 2.8)                      # above how it says a plain sentence
        return -3 if up > 4.5 else up / 2 + (np.percentile(s[on], 95) - np.percentile(s[on], 5) - 11) / 12   # more is a shriek
    return 1

def drags(words, start, end):
    """Whether a word in the middle of a sentence takes much longer than its sounds need (owner, 2026-12-23: "marbles")."""
    if len(words) < 3: return False
    for i, (w, at) in enumerate(words):
        if i == 0: at = max(at, start)                                   # not the silence before it
        most = 0.3 + 0.075 * len(sounds(w)) + (0.35 if re.search(r'\W$', w) and i < len(words) - 1 else 0)
        if i == len(words) - 1: most = max(0.75, most + 0.2)
        if (words[i + 1][1] if i < len(words) - 1 else end) - at > most: return True
    return False

# Pauses and held sounds, in ms (owner, 2026-12-24: a gap inside "gondola", "ssssaved run", no pause at a comma).
AT_COMMA, AT_COLON, NO_COMMA, HELD = 170, 230, 65, 105
# A fading sound, a short silence and a new start add up to a pause even when the silence is short: "blows ... a bubble"
# (owner, 2026-12-24). So this is the longest a line may stay soft between two words, before a vowel and before the rest.
SOFT_VOWEL, SOFT = 80, 130

def runs(m):
    """Where a row of yes and no is yes: pairs of start and end."""
    e = np.flatnonzero(np.diff(np.concatenate([[0], m.astype(int), [0]])))
    return list(zip(e[::2], e[1::2]))

def splice(a, b, k=120):
    """Joins two pieces of sound with a short fade between them."""
    k = min(k, len(a), len(b)); w = np.linspace(0, np.pi / 2, k)
    return np.concatenate([a[:len(a) - k], a[len(a) - k:] * np.cos(w) + b[:k] * np.sin(w), b[k:]])

def tidy(text, x, words):
    """Shortens gaps that no comma asks for and hissing sounds held too long, and gives every comma the same pause (a colon, a longer one).
    Only the middle of a silence or of a steady hiss is cut, so no join is heard. Also says how long the pauses
    are (s), and whether every comma has one."""
    hop = SR // 200; n = len(x) // hop
    F = x[:n * hop].reshape(n, hop); e = np.sqrt((F ** 2).mean(1)); e = e / np.sort(e)[-10]
    S = np.abs(np.fft.rfft(F * np.hanning(hop), axis=1)) ** 2
    high = S[:, np.fft.rfftfreq(hop, 1 / SR) > 3000].sum(1) / (S.sum(1) + 1e-12)
    on = np.where(e > 0.06)[0]; first, last = on[0], on[-1]
    quiet = [(a, b) for a, b in runs(e < 0.06) if a > first and b <= last]
    hiss = [(a, b) for a, b in runs((e >= 0.06) & (high > 0.5)) if a > first and b < last - 10]
    # Where the commas are: before the word that follows each, when the recognizer heard the same number of words.
    said, commas, clear = text.split(), {}, True
    if len(said) == len(words):
        for i, w in enumerate(said[:-1]):
            if not w.endswith((',', ':')): continue
            at = words[i + 1][1] * SR / hop
            near = [q for q in quiet if q[0] - 40 < at < q[1] + 40 and q[1] - q[0] >= 6 and q not in commas]
            if near: commas[max(near, key=lambda q: q[1] - q[0])] = AT_COLON if w.endswith(':') else AT_COMMA
            else: clear = False
    cut, paused = [], 0
    for a, b in quiet + hiss:
        want = commas[a, b] if (a, b) in commas else HELD if (a, b) in hiss else NO_COMMA
        have = (b - a) * 5
        if (a, b) in commas: paused += want / 1000
        if have > want + 10 or (a, b) in commas: cut.append(((a + b) // 2 * hop, (want - have) * SR // 1000))
    for i, w in enumerate(said[:-1] if len(said) == len(words) else []):
        if w.endswith((',', ':')): continue
        at = words[i + 1][1] * SR / hop
        near = [q for q in runs(e < 0.2) if q[0] - 16 < at < q[1] + 16 and q[0] > first and q[1] < last and (e[q[0]:q[1]] < 0.06).any()]
        if not near: continue
        a, b = max(near, key=lambda q: q[1] - q[0])
        if any(c[0] < b and a < c[1] for c in commas): continue
        vowel = re.match('[aeiouæɑɒɔəɚɛɜɝɪʊʌɐᵻ]', sounds(said[i + 1]))
        inside = [c for c in cut if a * hop <= c[0] <= b * hop]           # already cut here: what is left counts
        have, want = (b - a) * 5 + sum(c[1] for c in inside) * 1000 // SR, SOFT_VOWEL if vowel else SOFT
        if have > want + 10:
            cut = [c for c in cut if c not in inside]
            cut.append(((a + b) // 2 * hop, (want - (b - a) * 5) * SR // 1000))
    for mid, d in sorted(cut, reverse=True):
        if d < 0: x = splice(x[:mid + d // 2 + 60], x[mid - d // 2 - 60:])
        elif d: x = splice(splice(x[:mid], np.zeros(d + 240)), x[mid:])
    return x, paused, clear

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

def say(text, marks=3, pace=1):
    """One take, with this many marks at the end of a cheer or a yes-or-no question. It is spoken slower and played faster, which raises the voice with no filter and keeps the pace."""
    up = 2 ** (SEMITONES / 12)
    c = M['s'].GenerationConfig(); c.sid = VOICE; c.num_steps = STEPS; c.speed = SPEED / up * pace; c.extra = {'lang': 'en'}
    # One "!" hardly changes this voice, three do (and sometimes too much, in a short cheer). The same for "?".
    t = re.sub('!+', '!' * marks, spoken(text))
    if asks(text) and yes_or_no(text): t = re.sub(r'\?+', '?' * marks, t)
    if asks(text): t = re.sub(r',(?= \w+\?+$)', ';', t)                    # "They come back, right?" ran together
    a = M['say'].generate(t, c)
    return level(resample_poly(np.array(a.samples, dtype=np.float64), round(SR / (a.sample_rate * up) * 2000), 2000))

def hear(y):
    """What the recognizer hears: the text, and each word with when it starts (s)."""
    st = M['hear'].create_stream()
    st.accept_waveform(16000, np.concatenate([np.zeros(4000), resample_poly(y, 2, 3), np.zeros(8000)]).astype(np.float32))
    M['hear'].decode_stream(st)
    words = []
    for t, at in zip(st.result.tokens, st.result.timestamps):
        if t[0] in ' ▁' or not words: words.append([t.strip(' ▁'), max(0, at - 0.25)])
        else: words[-1][0] += t
    return st.result.text, words

def sounds(text): return re.sub(r'[^\w]', '', re.sub('[ˈˌː]', '', M['sounds'].phonemize(spoken(text, False), 'en-us')))

def alike(said, heard):
    """1 if the recognizer heard the same sounds ("won" and "one" are), else how close it came."""
    return difflib.SequenceMatcher(None, sounds(said), sounds(heard), autojunk=False).ratio() if heard else 0

def path(text): return os.path.join(PHRASES, hashlib.md5(text.encode()).hexdigest())

def phrase(text):
    """Says a phrase until a take is clear before and after the effect, ends clean, keeps its pace and has its expression."""
    ph = M['sounds'].phonemize(spoken(text), 'en-us')
    # (A long plain line comes out too fast as it is: start it slower and save a take.)
    best, pace, marks = None, 0.86 if syllables(text) > 7 and text[-1:] not in '!?' else 1, 3 if len(text.split()) > 3 else 2 if cheers(text) else 1
    for n in range(2 * LIVELY_TAKES):
        # After that, more only while every take hissed, had a bad pace or pause or was misheard, or for a word or two said on its own that is not clear yet.
        if n >= (LIVELY_TAKES if cheers(text) or asks(text) else TAKES) and best and best['even'] and best['wet'] > 0.9 and (len(text.split()) > 2 or best['dry'] == best['wet'] == 1): break
        x, short = say(text, marks, pace), 0
        if hisses(x, ph): continue
        x, paused, clear = tidy(text, x, hear(x)[1])
        if asks(text): short = missing(text, x)
        heard, words = hear(x)
        dry, feel = alike(text, heard), min(1, feeling(text, x)) - min(short, 8) / 10
        on = np.where(np.abs(x) > 0.02)[0] / SR
        # The first take shows how fast the line goes; the next ones are said at the right pace. About a second of every
        # take is silence, however long the line, so the words change much more than the speed does: work with the words.
        n_syl, said, whole = syllables(text), on[-1] - on[0] - paused, len(x) / SR
        lo, hi = PACE['?' if asks(text) else '!' if cheers(text) and len(text.split()) > 3 else '.']
        off = n_syl > 2 and not lo <= n_syl / said <= hi
        # A word or two that lasts much too long was said twice or has a stray sound in it ("Goal", "Track": owner, 2026-12-25).
        long = n_syl <= 2 and said + paused > 0.24 + 0.29 * n_syl
        if off: pace *= whole / (n_syl / ((lo or hi - 0.4) + hi) * 2 + whole - said)
        even = clear and not off and not long and (asks(text) or not drags(words, on[0], on[-1]))
        if cheers(text) and feel < 1: marks = max(1, marks - 1) if feel == -3 else min(3, marks + 1)
        if best and best['even'] and dry + 0.05 < best['dry']: continue
        y = finish(x)
        if hisses(y, ph): continue
        heard, _ = hear(y); wet = alike(text, heard)
        score = float(2 * (dry == 1) + 2 * (wet == 1) + dry + wet + feel + 3 * even)
        if not best or score > best['score']:
            best = dict(text=text, score=score, dry=dry, wet=wet, feel=round(float(feel), 2), even=even, heard=heard, takes=n + 1, y=y)
        if dry == 1 and wet == 1 and feel >= 1 and even: break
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
    unsure = [r for r in (json.load(open(path(p) + '.json')) for t in todo.values() for p in sentences(t) if key(p)) if r['wet'] < 0.8 or not r['even']]
    for r in sorted(unsure, key=lambda r: r['wet']): print('listen to:', r['text'], '| heard as', r['heard'])
    print('done', len(man), 'clips')

if __name__ == '__main__':
    main()
