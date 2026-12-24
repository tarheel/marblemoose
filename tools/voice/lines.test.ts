/**
 * Collects every line Marblebot may say and writes them to tools/voice/lines.json for build.py to record.
 * Run: npx vitest run --config tools/voice/vitest.config.ts
 *
 * Three sources: (1) quoted sentences and labels in src/ and index.html (buttons, messages, guide lines); (2) lines
 * built from pieces, racers, disasters and challenge levels the way the game builds them (refusals, "Red wins!", goals);
 * (3) tools/voice/extra.txt, one line per row, for anything else. A line with no clip is still spoken in game by the
 * device's own voice (guide lines and messages only), and Settings' test page lists them.
 */
import { test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PIECES, CATEGORIES } from '../../src/core/pieces';
import { WHY, WOULD, WHY_COASTER_SLOW } from '../../src/core/run';
import { RACERS } from '../../src/core/constants';
import { allRacerNames, prizes } from '../../src/core/marbles';
import { DISASTERS } from '../../src/core/disasters';
import { LEVELS, CHAPTERS, goalText, levelTitle } from '../../src/core/challenge';
import { hintLines } from '../../src/core/hints';
import { TUTORIAL, tutorialSteps } from '../../src/core/tutorial';
import { SKINS } from '../../src/core/scenery';
import { LANDS } from '../../src/planetMap';
import { HELLO } from '../../src/onboard';
import { voiceKey } from '../../src/voiceKey';

const RARE = new Set(['rails', 'coaster', 'short', 'unknown']);
const root = path.resolve(__dirname, '../..');
/** Files whose words are never shown to players (test pages, reports, music data; the toys' secrets have had no book since 2026-12-22; scenery props). */
const SKIP = /(secrets|dances|scenery|testScenes|perf|studio|songs|music|loudness|sfx|audio)\b/;
/** A quoted string looks like words for people: starts with a capital or digit, has a lower-case word, no code characters. */
const wordy = (s: string) => !s.includes('&') && /^[A-Z0-9"“].*[a-z]{2}/.test(s) && !/[a-z]\/[A-Z]|[<>{}=_\\$|]|\.(ts|css|json|mp3|png|jpg|webp)\b|^[A-Z][a-z]+[A-Z]|^[A-G][#b]?\d|\/\d/.test(s) && !/\bcursive\b|\bsans-serif\b/.test(s) && s.length < 240;     // not font lists

function quoted(src: string): string[] {
  const out: string[] = [];
  const re = /(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g;
  for (let m; (m = re.exec(src)); ) if (!(m[1] === '`' && m[2].includes('${'))) out.push(m[2].replace(/\\(['"`])/g, '$1').replace(/\\n/g, ' '));
  return out;
}

test('collect lines', () => {
  const lines = new Set<string>();
  const add = (s: string | undefined) => { if (s && voiceKey(s) && !/&|[a-z]\.[a-z]|\{|^[A-Z]\w+\/[A-Z]/i.test(s)) lines.add(s.trim()); };
  const files = ['src', 'src/core'].flatMap(d => fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.ts')).map(f => path.join(d, f)));
  for (const f of files) if (!SKIP.test(f)) for (const s of quoted(fs.readFileSync(path.join(root, f), 'utf8'))) if (wordy(s)) add(s);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/(?:aria-label|title)="([^"]+)"/g)) add(m[1]);
  for (const m of html.matchAll(/<button[^>]*>([^<]{2,60})<\/button>/g)) add(m[1]);

  const name = (id: string) => (PIECES.find(p => p.id === id)?.name ?? id).toLowerCase();
  for (const p of PIECES) {
    add(p.name); add(`Surprise! ${p.name}!`);
    // Refusals that can happen to any piece (rails, coaster, short and unknown are about lines and stations: rare, and left to the device's voice).
    for (const [why, w] of Object.entries(WOULD)) if (!RARE.has(why)) { add(`That ${name(p.id)} ${w} here.`); add(`The next ${name(p.id)} ${w}.`); }
    add(`The ${name(p.id)} would be too high.`); add(`The ${name(p.id)} would be too low.`);
  }
  for (const c of CATEGORIES) add(c.name);
  for (const w of Object.values(WHY)) add(w);
  add(WHY_COASTER_SLOW);
  for (const r of RACERS) {
    add(`${r.name} wins!`); add(r.name); add(`${r.name} wins! Your marble won!`); add(`${r.name} made it home!`);
    for (const o of ['2nd', '3rd']) add(`${r.name} came ${o}. So close!`);
  }
  // Any racer the player makes (src/core/marbles.ts): its name on its own, and the words that go before and after a name,
  // each sentence split at the name (src/voice.ts clipsFor puts them together).
  const N = 'Qqname';
  // "Orange Cat wins!" is said often enough to have its own recording for every name; other lines put the name in.
  for (const n of allRacerNames()) { add(n); add(`${n} wins!`); }
  const named = [`${N} wins!`, `${N} wins! Your marble won!`, `${N} made it home!`, `${N} came 2nd. So close!`, `${N} came 3rd. So close!`, `Go, ${N}! The camera follows ${N}.`];
  for (const l of named) for (const sentence of [l, ...l.split(/(?<=[.!?])\s+/)]) {
    if (!sentence.includes(N)) { add(sentence); continue; }
    for (const piece of sentence.split(N)) add(piece.trim());
  }
  for (const x of prizes()) { add(`New marble: ${x.name}!`); if ('secret' in x.prize) add(`You found a secret marble: ${x.name}! It's in Select marbles now.`); }
  for (const d of DISASTERS) { add(d.name); add(d.id === 'ufo' ? 'Tap a piece for the UFO to beam up' : `Tap a piece for the ${d.name.toLowerCase()} to hit`); }
  for (const c of CHAPTERS) { add(c.name); add(c.blurb); }
  for (const l of LEVELS) {
    add(l.name); add(l.blurb); add(levelTitle(l)); add(`${levelTitle(l)} passed.`); add(`You have ${l.coins} coins.`);
    for (const g of [...l.goals, ...l.bonus, ...(l.style ?? [])]) add(goalText(l, g));
    for (const t of hintLines(l)) add(t);
  }
  for (const id of TUTORIAL.solution.slice(1)) add(`Not yet! Tap ${PIECES.find(p => p.id === id)?.name} first.`);
  for (const h of ['mouse', 'touch', 'touch-pan'] as const) for (const s of tutorialSteps(h)) { add(s.say); add(s.cheer); if (s.until && 'next' in s.until) add(s.until.next); }
  for (const s of HELLO) { add(s.say); add(s.cheer); }
  for (const k of Object.values(SKINS)) add(k.name);
  for (const L of LANDS) add(`${L.name} is alive again!`);
  const extra = path.join(root, 'tools/voice/extra.txt');
  if (fs.existsSync(extra)) for (const s of fs.readFileSync(extra, 'utf8').split('\n')) if (!s.startsWith('#')) add(s);

  // One line per key; keep the first spelling.
  const byKey = new Map<string, string>();
  for (const s of lines) { const k = voiceKey(s); if (!byKey.has(k)) byKey.set(k, s); }
  const out = [...byKey.values()].sort();
  fs.writeFileSync(path.join(root, 'tools/voice/lines.json'), JSON.stringify(out, null, 0).replace(/","/g, '",\n"') + '\n');
});
