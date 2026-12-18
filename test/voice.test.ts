import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import { voiceKey, voiceHash } from '../src/voiceKey';
import { Voice } from '../src/voice';
import { WHY } from '../src/core/run';
import { RACERS } from '../src/core/constants';
import { DEFAULT_SETTINGS } from '../src/settings';

describe("Marblebot's voice", () => {
  test('a line is filed by its words, the same way tools/voice/build.py files it', () => {
    expect(voiceKey('Too slow. Add a chute first.')).toBe('too slow add a chute first');
    expect(voiceKey('too slow, add a CHUTE first!')).toBe('too slow add a chute first');
    expect(voiceHash(voiceKey('Too slow. Add a chute first.'))).toBe('d939ee1d');   // build.py's fnv() gives the same
    expect(voiceHash(voiceKey("Hi! I'm Marblebot."))).toBe('cb1f27fa');
  });

  test('the setting decides what is said: Everything, Guide only or Off, and nothing while Sound is off', () => {
    const out = { voiceOut: () => null, duck: () => {}, muted: false };
    const v = new Voice(out);
    expect(DEFAULT_SETTINGS.talk).toBe('all');
    v.talk = 'all'; expect([v.wants('guide'), v.wants('ui')]).toEqual([true, true]);
    v.talk = 'guide'; expect([v.wants('guide'), v.wants('ui')]).toEqual([true, false]);
    v.talk = 'off'; expect([v.wants('guide'), v.wants('ui')]).toEqual([false, false]);
    v.talk = 'all'; out.muted = true; expect(v.wants('guide')).toBe(false);
  });

  test('the game\'s messages have recordings', () => {
    const clips = JSON.parse(fs.readFileSync('public/voice/manifest.json', 'utf8')) as Record<string, number>;
    const lines = [...Object.values(WHY), ...RACERS.map(r => `${r.name} wins!`)];
    for (const t of lines) expect(clips[voiceHash(voiceKey(t))], t).toBeGreaterThan(0);
    for (const h of Object.keys(clips)) expect(fs.existsSync(`public/voice/${h}.mp3`), h).toBe(true);
  });
});
