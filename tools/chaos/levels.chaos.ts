// Races every challenge level's reference solution many more times than `npm test` does, from other starting spots, to find
// levels that are won only most of the time. Not part of `npm test`.
//
//   CHAPTER=5,6 RACES=30 npx vitest run --config tools/chaos/vitest.config.ts levels --silent=false
import { test } from 'vitest';
import { Run } from '../../src/core/run';
import { LEVELS, levelTerrain, stars } from '../../src/core/challenge';
import { raceLevel } from '../../test/helpers';

const RACES = Number(process.env.RACES ?? 30), ONLY = process.env.CHAPTER?.split(',').map(Number);

test.each(LEVELS.filter(l => !ONLY || ONLY.includes(l.chapter)).map(l => [l.id, l] as const))('level %s', async (_, l) => {
  const run = new Run(l.solution, undefined, [], levelTerrain(l)), got = [0, 0, 0, 0], short: string[] = [];
  for (let k = 0; k < RACES; k++) {
    const seed = 100003 + k * 6007, r = await raceLevel(l, seed), s = Math.min(3, stars(l, run, r));
    got[s]++;
    if (s < 3) short.push(`seed ${seed}: ${s} stars ${JSON.stringify(r)}`);
  }
  console.log(`${l.id} ${l.name}: passed ${RACES - got[0]} of ${RACES}, three stars ${got[3]}${short.length ? '\n   ' + short.slice(0, 3).join('\n   ') : ''}`);
});
