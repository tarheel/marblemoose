#!/usr/bin/env python3
"""
Reads the notes of one simple LilyPond voice (a \\relative block: notes, rests, chords, ties, dots) and prints
them as a studio note string ("Eb5/2 Bb5/1 ..."; lengths in sixteenths). Only reads text: it ignores every
command, articulation, slur and markup, and does not run LilyPond. Good for transcribing public-domain scores
(e.g. the Mutopia Project's) into songs; check the result by ear and against the score.

  python3 tools/music/ly2mel.py file.ly [voice-name]     (the \\relative block after "voice-name =", else the first)
"""
import re, sys

STEPS = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}
LETTER = 'cdefgab'
NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

def name(m):
    return NAMES[m % 12] + str(m // 12 - 1)

class Pitch:
    def __init__(self, letter, alter, octave):     # octave: diatonic octave number (C4 = middle C)
        self.letter, self.alter, self.octave = letter, alter, octave
    def midi(self): return 12 * (self.octave + 1) + STEPS[self.letter] + self.alter
    def dia(self): return 7 * self.octave + LETTER.index(self.letter)

def rel(prev, letter, alter, marks):
    """LilyPond's relative rule: the nearest letter (within a fourth), then octave marks."""
    best = None
    for o in (prev.octave - 1, prev.octave, prev.octave + 1):
        p = Pitch(letter, alter, o)
        if abs(p.dia() - prev.dia()) <= 3: best = p; break
    best.octave += marks.count("'") - marks.count(',')
    return best

TOKEN = re.compile(r'''
    (?P<str>"[^"]*") | (?P<tup>\\tuplet\s*(?P<ta>\d+)/(?P<tb>\d+)\s*\{) | (?P<cmd>\\[a-zA-Z]+(?:\.[a-zA-Z-]+)*) |
    (?P<chord><(?!<)[^<>]*>(?!>)) \s?(?P<cdur>\d+\.*(?:\*\d+(?:/\d+)?)?)? |
    (?P<note>(?<![a-zA-Z])[a-grs](?:isis|eses|is|es|ss|ff|s|f)?(?![a-zA-Z])) (?P<marks>[',]*) [!?]? \s?(?P<dur>\d+\.*(?:\*\d+(?:/\d+)?)?)? |
    (?P<tie>~) | (?P<open>\{) | (?P<close>\}) | (?P<other>.)''', re.X)

def length(d, last):
    """(sixteenths, the written length to remember for notes that give none)."""
    if not d: return last
    mult = 1.0
    if '*' in d:
        d, k = d.split('*'); a, _, b = k.partition('/'); mult = int(a) / int(b or 1)
    base = int(d.rstrip('.')); dots = len(d) - len(d.rstrip('.'))
    v = 16 / base; add = v
    for _ in range(dots): add /= 2; v += add
    return v * mult

ENGLISH = False      # \\language "english": ef is E flat, fs F sharp
def parse_note(tok, marks, prev):
    letter = tok[0]; acc = tok[1:]
    if ENGLISH: alter = {'': 0, 's': 1, 'ss': 2, 'f': -1, 'ff': -2}[acc]
    else: alter = {'': 0, 'is': 1, 'isis': 2, 'es': -1, 's': -1, 'eses': -2}[acc]
    return rel(prev, letter, alter, marks)

def read(src, start):
    m = re.search(r"\\relative\s+([a-g](?:is|es|s)?)([',]*)\s*\{", src[start:])
    letter, marks = m.group(1)[0], m.group(2)
    ref = Pitch(letter, 0, 3 + marks.count("'") - marks.count(','))
    i = start + m.end(); depth = 1
    body = []
    while depth and i < len(src):
        c = src[i]
        if c == '{': depth += 1
        elif c == '}': depth -= 1
        if depth: body.append(c)
        i += 1
    return read_text(''.join(body), ref)[0]

def read_text(text, ref):
    """Notes of a stretch of one voice, relative to `ref`: ([[name, sixteenths], ...], the last pitch)."""
    text = re.sub(r'%\{.*?%\}', ' ', text, flags=re.S)
    text = re.sub(r'%[^\n]*', '', text)
    text = re.sub(r'\\(tempo|markup|mark)\s*"[^"]*"', ' ', text)
    text = re.sub(r'\\(override|once\\override|set)\s+[^\s]+\s*=\s*[^\s]+', ' ', text)
    text = re.sub(r"\\(barNumberCheck|clef)\s*#?\S+", ' ', text)
    text = re.sub(r'\\markup\s*\\?\w*\s*"[^"]*"', ' ', text)
    text = re.sub(r"<<(.*?)>>", lambda m: m.group(1).split('{')[0], text, flags=re.S)   # simultaneous: keep the first voice
    out, last, tie, scale, stack = [], 4, False, 1.0, []
    grace, gdepth = False, 0          # grace notes (\\grace, \\acciaccatura, \\appoggiatura) move the pitch but take no time
    for t in TOKEN.finditer(text):
        if t.group('cmd') in ('\\grace', '\\acciaccatura', '\\appoggiatura', '\\slashedGrace'): grace = True; continue
        if grace and t.group('open'): gdepth += 1; continue
        if gdepth and t.group('close'): gdepth -= 1; grace = gdepth > 0; continue
        if grace and (t.group('note') or t.group('chord')):
            if t.group('note') and t.group('note') not in ('r', 's'): ref = parse_note(t.group('note'), t.group('marks'), ref)
            elif t.group('chord'):
                m = re.search(r"(?<![a-zA-Z])([a-g](?:isis|eses|is|es|ss|ff|s|f)?)(?![a-zA-Z])([',]*)", t.group('chord'))
                if m: ref = parse_note(m.group(1), m.group(2), ref)
            if not gdepth: grace = False
            continue
        if t.group('tup'):
            stack.append((scale, True)); scale *= int(t.group('tb')) / int(t.group('ta')); continue    # \tuplet 3/2: three in the time of two
        if t.group('open'): stack.append((scale, False)); continue
        if t.group('close'):
            if stack: scale = stack.pop()[0]
            continue
        if t.group('note'):
            tok = t.group('note')
            d = length(t.group('dur'), last); last = d if t.group('dur') is None or '*' not in t.group('dur') else last
            if t.group('dur') and '*' not in t.group('dur'): last = length(t.group('dur'), last)
            d *= scale
            if tok in ('r', 's'): out.append(['r', d]); tie = False; continue
            p = parse_note(tok, t.group('marks'), ref); ref = p
            if text[t.end():t.end() + 12].lstrip().startswith('\\rest'): out.append(['r', d]); tie = False; continue
            if tie and out and out[-1][0] == name(p.midi()): out[-1][1] += d
            else: out.append([name(p.midi()), d])
            tie = False
        elif t.group('chord'):
            notes = re.findall(r"(?<![a-zA-Z])([a-g](?:isis|eses|is|es|ss|ff|s|f)?)(?![a-zA-Z])([',]*)", t.group('chord'))
            d = length(t.group('cdur'), last)
            if t.group('cdur') and '*' not in t.group('cdur'): last = d
            d *= scale
            names = []
            for k, (tok, mk) in enumerate(notes):
                p = parse_note(tok, mk, ref if k == 0 else cur); cur = p
                if k == 0: first = p
                names.append(name(p.midi()))
            ref = first
            n = '+'.join(names)
            if tie and out and out[-1][0] == n: out[-1][1] += d
            else: out.append([n, d])
            tie = False
        elif t.group('tie'): tie = True
    return out, ref

def start_pitch(spec):
    """The pitch a \\relative names: "c'" is middle C."""
    m = re.match(r"([a-g])(?:is|es|s)?([',]*)", spec)
    return Pitch(m.group(1), 0, 3 + m.group(2).count("'") - m.group(2).count(','))

def parallel(text, starts):
    """A \\parallelMusic block: bars go to the voices in turn. Returns each voice's notes."""
    bars = [b for b in re.split(r'\|', text) if b.strip()]
    voices = [[] for _ in starts]; refs = [start_pitch(s) for s in starts]
    for i, b in enumerate(bars):
        k = i % len(starts)
        notes, refs[k] = read_text(b, refs[k])
        voices[k] += notes
    return voices, refs

if __name__ == '__main__':
    src = open(sys.argv[1]).read()
    ENGLISH = "\\language \"english\"" in src or "english.ly" in src
    start = 0
    if len(sys.argv) > 2: start = src.index(sys.argv[2] + ' =') if (sys.argv[2] + ' =') in src else src.index(sys.argv[2])
    notes = read(src, start)
    fmt = lambda d: str(int(d)) if d == int(d) else str(d)
    print(' '.join(f'{n}/{fmt(d)}' for n, d in notes))
    print('total sixteenths', sum(d for _, d in notes), file=sys.stderr)
