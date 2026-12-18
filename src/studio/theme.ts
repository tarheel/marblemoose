/*
 * The race theme: one original tune that plays whenever marbles race, arranged in each scenery's style
 * (src/studio/songs/race*.ts). It starts straight on the hook with no intro and loops after 24 bars
 * (about 40 seconds at 140 beats a minute), so short races still hear the best of it.
 *
 * In D major. A (8 bars): the hook, a leap up to the high D and a syncopated three-three-two answer. A' (8): the
 * same, closing home on D. B (8): longer notes through B minor, climbing over an E7 back to A, which turns the
 * loop round to the hook. Arrangements take the chords, the tune (moving it down an octave where an instrument
 * needs it) and the bass and rhythm skeletons, and dress them in their own style.
 */
import { prog, progLen, melLen, type Span } from './compose';

export const THEME_BAR = 16;
export const THEME_A = prog('D G:8 A:8 Bm G:8 A:8 D G:8 A:8 Em:8 F#m:8 G:8 A:8');
export const THEME_A2 = prog('D G:8 A:8 Bm G:8 A:8 D G:8 A:8 G:8 A:8 D');
export const THEME_B = prog('Bm G D A Bm G E7 A');
/** The whole loop's chords, A A' B. */
export const THEME_CHORDS: Span[] = [...THEME_A, ...prog('D G:8 A:8 Bm G:8 A:8 D G:8 A:8 G:8 A:8 D', progLen(THEME_A)), ...prog('Bm G D A Bm G E7 A', 2 * progLen(THEME_A))];

const A_HEAD = ['F#5/2 A5/2 D6/4 A5/2 B5/2 A5/4', 'B5/3 A5/3 G5/2 E5/3 F#5/3 E5/2', 'D5/2 F#5/2 B5/4 A5/2 F#5/2 D5/4', 'D5/3 E5/3 G5/2 A5/8',
  'F#5/2 A5/2 D6/4 A5/2 B5/2 A5/4', 'B5/3 A5/3 G5/2 E5/3 G5/3 A5/2'];
/** The tune, A A' B, as a note string (16ths). */
export const THEME_TUNE = [
  ...A_HEAD, 'B5/2 G5/2 E5/4 C#6/2 A5/2 F#5/4', 'D6/3 B5/3 G5/2 E5/8',
  ...A_HEAD, 'B5/2 G5/2 D5/2 G5/2 C#6/2 A5/2 E5/2 A5/2', 'D6/6 A5/2 F#5/4 D5/4',
  'F#5/6 E5/2 D5/4 F#5/4', 'G5/12 B5/4', 'A5/6 G5/2 F#5/4 A5/4', 'E5/12 r/2 E5/2',
  'F#5/6 E5/2 D5/4 B5/4', 'D6/6 C#6/2 B5/4 G5/4', 'G#5/6 B5/2 D6/4 B5/4', 'C#6/4 A5/4 G5/2 F#5/2 E5/2 C#5/2',
].join(' ');
/** A counter-line for the B section, under the tune (thirds and sixths below, long notes). */
export const THEME_COUNTER = ['D5/16', 'D5/8 B4/8', 'F#4/16', 'C#5/16', 'D5/8 F#5/8', 'B4/16', 'B4/8 D5/8', 'E5/8 C#5/8'].join(' ');
export const THEME_LEN = progLen(THEME_CHORDS);
if (THEME_LEN !== 24 * THEME_BAR || melLen(THEME_TUNE) !== THEME_LEN || melLen(THEME_COUNTER) !== 8 * THEME_BAR) throw new Error('theme: lengths');
