/*
 * "Sugar Rush": an original mid-90s ska pop instrumental in D, 132 beats a minute, in the spirit of
 * Tragic Kingdom-era No Doubt: upstroke guitar on every off-beat, a bouncing bass, a driving two-beat kit,
 * an organ skank, and a horn section (trumpet, tenor sax, trombone) playing the hooks together, not a
 * single lead voice. After two verses and choruses: a bridge in E minor for the horns, a half-time breakdown,
 * a chorus, a verse where the organ takes a solo, and two last choruses.
 */
import type { Ev, StudioSong } from '../engine';
import { bass, comp, drums, form, mel, melLen, prog, shift, up, voicing, type Span } from '../compose';

const BAR = 16;
const VERSE = prog('D Bm G A D Bm G A');
const CHORUS = prog('G A D Bm G A D D');
const BREAK = prog('Bm G D A Bm G A A');
const BRIDGE = prog('Em G A D Em G A A');
const { total, part } = form([['intro', prog('D Bm G A')], ['verse', VERSE], ['chorus', CHORUS], ['verse', VERSE], ['chorus', CHORUS],
  ['bridge', BRIDGE], ['break', BREAK], ['chorus', CHORUS], ['solo', VERSE], ['chorus', CHORUS], ['chorus', CHORUS], ['end', prog('D:32')]]);

const horn = ['r/2 A4/2 D5/2 F#5/4 E5/2 D5/4', 'r/2 B4/2 D5/2 F#5/4 E5/2 B4/4', 'r/2 G4/2 B4/2 D5/4 E5/2 F#5/4', 'E5/8 r/8'].join(' ');
const stab = ['r/4 B4/2 r/2 B4/2 r/6', 'r/4 C#5/2 r/2 C#5/2 r/6', 'r/4 A4/2 r/2 A4/2 r/6', 'r/4 B4/2 r/2 B4/2 r/6'].join(' ');
const bridgeTune = ['G5/6 F#5/2 E5/8', 'D5/4 E5/4 G5/8', 'A5/6 G5/2 E5/8', 'F#5/16', 'G5/6 F#5/2 E5/4 B4/4', 'D5/4 E5/4 G5/4 B5/4', 'A5/16', 'C#6/4 B5/4 A5/4 E5/4'].join(' ');
const organSolo = ['F#5/2 A5/2 D6/4 A5/4 F#5/4', 'B4/4 D5/4 F#5/4 D5/4', 'G5/2 B5/2 D6/4 B5/4 G5/4', 'A5/4 C#6/4 E5/8', 'F#5/2 A5/2 D6/4 A5/4 F#5/4', 'B4/4 D5/4 F#5/4 D5/4', 'G5/2 B5/2 D6/4 E6/4 D6/4', 'C#6/8 A5/8'].join(' ');
if (melLen(bridgeTune) !== 8 * BAR || melLen(organSolo) !== 8 * BAR) throw new Error('ska: bridge, solo');
if (melLen(horn) !== 4 * BAR || melLen(stab) !== 4 * BAR) throw new Error('ska: lengths');

type F = (p: Span[]) => Ev[];
const up8: F = p => comp(p, '..x...x...x...x.', n => voicing(n, 64, 3), 0.7);
const skank: F = p => comp(p, '..o...o...o...o.', n => voicing(n, 60, 3), 0.5);
const bounce: F = p => bass(p, '1/4 5/4 1/4 5/4', 33, 0.8);
const len = (p: Span[]) => p.reduce((a, s) => a + s.d, 0);
const twoBeat: F = p => drums({ kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', hatOpen: '..x...x...x...x.' }, len(p));
const halfTime: F = p => drums({ kick: 'x.........x.....', snare: '........x.......', ride: 'x.x.x.x.x.x.x.x.' }, len(p), 0, 0.9);
const twice = (s: string, k = 0): F => () => [...up(mel(s, 0, 0.75), k), ...shift(up(mel(s, 0, 0.75), k), 4 * BAR)];

export const SKA: StudioSong = {
  id: 'ska', name: 'Sugar Rush', style: 'Ska pop', bpm: 132, steps: total,
  reverb: { secs: 1.4, bright: 0.55 }, level: 0.598,
  tracks: [
    { name: 'drums', inst: 'drums', kit: 'rock', vol: 0.75, rev: 0.12, notes: part({ intro: twoBeat, verse: twoBeat, chorus: twoBeat, bridge: twoBeat, solo: twoBeat, break: halfTime, end: p => drums({ crash: 'x' + '.'.repeat(31), kick: 'x' + '.'.repeat(31) }, len(p)) }) },
    { name: 'bass', inst: 'rec:ebass', vol: 0.85, lp: 2000, notes: part({ intro: bounce, verse: bounce, chorus: bounce, bridge: bounce, solo: bounce, break: p => bass(p, '1/6 5/2 8/8', 33, 0.85), end: p => bass(p, '1/32', 33, 0.9) }) },
    { name: 'guitar', inst: 'rec:cleangtr', vol: 0.4, pan: 0.4, rev: 0.1, notes: part({ intro: up8, verse: up8, chorus: up8, bridge: up8, solo: up8, break: up8, end: p => comp(p, 'x' + '-'.repeat(31), n => voicing(n, 64, 3), 0.8) }) },
    { name: 'organ', inst: 'rec:organ', vol: 0.6, pan: -0.4, rev: 0.2, notes: part({ verse: skank, chorus: skank, bridge: skank, break: skank, solo: () => mel(organSolo, 0, 0.7) }) },
    { name: 'trumpet', inst: 'rec:trumpet', vol: 0.2, pan: -0.15, rev: 0.25, notes: part({ intro: () => mel(horn, 0, 0.75), chorus: twice(horn), verse: twice(stab), bridge: () => up(mel(bridgeTune, 0, 0.7), -12) }) },
    { name: 'tenor sax', inst: 'rec:tenorsax', vol: 0.18, pan: 0.15, rev: 0.25, notes: part({ intro: () => up(mel(horn, 0, 0.75), -12), chorus: twice(horn, -12), verse: twice(stab, -12), bridge: () => up(mel(bridgeTune, 0, 0.7), -12) }) },
    { name: 'trombone', inst: 'rec:trombone', vol: 0.2, pan: 0.05, rev: 0.25, notes: part({ chorus: twice(horn, -12), verse: twice(stab, -5) }) },
  ],
};
