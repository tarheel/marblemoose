#!/usr/bin/env python3
"""
make_demo.py - writes demo.mid, a short original tune (eight bars in C major, written for
marblemoose) that exercises tools/midi2song.py: a sax melody, electric-piano chords, a pad whose
volume swells and falls (MIDI expression), a bass line and drums.

  python3 tools/examples/make_demo.py                      # writes tools/examples/demo.mid
  python3 tools/midi2song.py tools/examples/demo.mid --name Demo --out src/songs.imported.json

Plain Python 3, no installs.
"""
import os, struct

PPQ = 480; STEP = PPQ // 4          # ticks in a sixteenth
NOTE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}

def midi(n):                          # "C#4" -> 61
    pc = NOTE[n[0]] + (1 if n[1:2] == "#" else -1 if n[1:2] == "b" else 0)
    return 12 * (int(n.lstrip("ABCDEFG#b")) + 1) + pc

def varlen(v):
    out = [v & 0x7F]; v >>= 7
    while v: out.append(0x80 | (v & 0x7F)); v >>= 7
    return bytes(reversed(out))

def track(events):                    # events: (tick, bytes); sorted, note-offs before note-ons at the same tick
    events.sort(key=lambda e: (e[0], e[1][0] & 0xF0 != 0x80))
    data, at = b"", 0
    for tick, msg in events: data += varlen(tick - at) + msg; at = tick
    data += varlen(0) + b"\xFF\x2F\x00"
    return b"MTrk" + struct.pack(">I", len(data)) + data

def line(ch, program, notes, events=None):
    """notes: "E5/4 G5/4@90 r/4 C4+E4/8": pitch(es)/sixteenths[@velocity], r = rest."""
    ev = events if events is not None else []
    ev.append((0, bytes([0xC0 | ch, program])))
    at = 0
    for tok in notes.split():
        what, rest = tok.split("/"); length, _, vel = rest.partition("@"); length = int(length)
        if what != "r":
            for p in what.split("+"):
                ev.append((at * STEP, bytes([0x90 | ch, midi(p), int(vel or 96)])))
                ev.append(((at + length) * STEP - 10, bytes([0x80 | ch, midi(p), 0])))
        at += length
    return ev

MELODY = ("E5/4 G5/4 C6/6 B5/2  A5/4 E5/4 C5/8  F5/4 A5/4 C6/4 A5/4  G5/6 F5/2 D5/8 "
          "E5/2@80 F5/2@84 G5/4 E5/4 C5/4  A4/4 C5/4 E5/4 A5/4@110  F5/4 E5/4 D5/4 F5/4  G5/8@110 B4/4 D5/4")
CHORDS = ["E4+G4+C5", "E4+A4+C5", "F4+A4+C5", "D4+G4+B4"] * 2
PADS = ["E3+G3+C4", "E3+A3+C4", "F3+A3+C4", "D3+G3+B3"] * 2
ROOTS = [("C2", "G2"), ("A1", "E2"), ("F1", "C2"), ("G1", "D2")] * 2

def main():
    tempo = track([(0, b"\xFF\x51\x03" + (60_000_000 // 112).to_bytes(3, "big")), (0, b"\xFF\x58\x04\x04\x02\x18\x08")])
    sax = line(0, 65, MELODY)                                                       # alto sax
    ep = line(1, 4, " ".join("r/4 %s/3@70 r/5 %s/3@64 r/1" % (c, c) for c in CHORDS))  # electric piano, off-beat stabs
    bass = line(2, 33, " ".join("%s/6 %s/2@80 %s/4 %s/4@84" % (r, r, f, r) for r, f in ROOTS))  # finger bass
    pad = line(3, 89, " ".join("%s/16@72" % c for c in PADS))                     # warm pad
    for beat in range(32):                                                          # expression: swells over four bars, then fades
        lvl = 50 + int(77 * (beat / 15 if beat < 16 else (31 - beat) / 15))
        pad.append((beat * PPQ, bytes([0xB3, 11, max(0, min(127, lvl))])))
    drums = []
    def hit(step, key, vel): drums.append((step * STEP, bytes([0x99, key, vel]))); drums.append((step * STEP + 30, bytes([0x89, key, 0])))
    for bar in range(8):
        b = bar * 16
        for s in (0, 8): hit(b + s, 36, 110)                                        # kick
        for s in (4, 12): hit(b + s, 38, 100)                                       # snare
        for s in range(0, 16, 2): hit(b + s, 42, 90 if s % 4 == 0 else 60)          # closed hi-hat, eighths
    hit(0, 49, 100)                                                                 # crash on the downbeat
    for s, key in ((12, 45), (13, 45), (14, 41), (15, 41)): hit(7 * 16 + s, key, 95)  # a tom fill into the loop
    head = b"MThd" + struct.pack(">IHHH", 6, 1, 6, PPQ)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo.mid")
    with open(out, "wb") as f: f.write(head + tempo + track(sax) + track(ep) + track(bass) + track(pad) + track(drums))
    print("Wrote " + out)

if __name__ == "__main__": main()
