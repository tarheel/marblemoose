import { describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import { voiceKey, voiceHash } from '../src/voiceKey';
import { Voice, clipsFor } from '../src/voice';
import { allRacerNames } from '../src/core/marbles';
import { allLines } from '../src/commentary';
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

  test('any racer the player makes can be named: the line, or the words around the name and the name itself', () => {
    const clips = JSON.parse(fs.readFileSync('public/voice/manifest.json', 'utf8')) as Record<string, number>;
    expect(clipsFor('Red wins!', clips)).toEqual([[voiceHash('red wins')]]);                     // recorded whole
    expect(clipsFor("Black Cat's eye wins! Your marble won!", clips)).toEqual([[voiceHash('black cats eye wins')], [voiceHash('your marble won')]]);
    expect(clipsFor('Now Orange Cat is winning!', clips)).toEqual([[voiceHash('now'), voiceHash('orange cat'), voiceHash('is winning')]]);
    for (const n of allRacerNames()) for (const t of [`${n} wins!`, `${n} made it home!`, `${n} came 2nd. So close!`, `${n} wins! Your marble won!`, ...allLines([n]).flatMap(l => l.split(/(?<=[.!?])\s+/))])
      expect(clipsFor(t, clips), t).not.toBeNull();
  });

  test('lines wait their turn: a guide line is never cut off, and a button name never interrupts one', async () => {
    const said: string[] = [], stopped: string[] = [];
    const lines = ['Too slow. Add a chute first.', 'Red wins!', 'Loop', 'Track', 'No room. Try a turn.'];
    const clips = Object.fromEntries(lines.map(t => [voiceHash(voiceKey(t)), 1]));
    vi.stubGlobal('fetch', async (url: string) => ({
      json: async () => clips,
      arrayBuffer: async () => url.split('/').pop()!.replace('.mp3', ''),
    }));
    const byHash = Object.fromEntries(lines.map(t => [voiceHash(voiceKey(t)), t]));
    const ctx = {
      decodeAudioData: (h: string, ok: (b: unknown) => void) => ok({ duration: 0.05, h }),
      createBufferSource() {
        const src = {
          buffer: null as null | { h: string }, onended: null as null | (() => void), connect() {},
          start() { said.push(byHash[src.buffer!.h]); setTimeout(() => src.onended?.(), 50); },
          stop() { stopped.push(byHash[src.buffer!.h]); },
        };
        return src;
      },
    };
    const v = new Voice({ voiceOut: () => ({ ctx: ctx as unknown as BaseAudioContext, bus: {} as AudioNode }), duck: () => {}, muted: false });
    v.speak('Too slow. Add a chute first.');
    v.speak('Loop', 'ui');                  // dropped: the guide line is talking
    v.speak('Red wins!');                   // waits
    await new Promise(r => setTimeout(r, 600));
    expect(said).toEqual(['Too slow. Add a chute first.', 'Red wins!']);
    expect(stopped).toEqual([]);
    v.speak('Track', 'ui');
    await new Promise(r => setTimeout(r, 10));
    v.speak('No room. Try a turn.');        // a guide line cuts a name short
    await new Promise(r => setTimeout(r, 300));
    expect(said.slice(2)).toEqual(['Track', 'No room. Try a turn.']);
    expect(stopped).toEqual(['Track']);
    vi.unstubAllGlobals();
  });
});
