# Recorded sound effects

Owner's ask (2026-12-17): replace as many made-up sound effects as possible with realistic recordings from free
sound sites, letting him choose between options. Tunes (jack-in-the-box, Ferris wheel, fanfares, prize, jackpot)
belong to the music stream and were left alone.

## How it works

- `public/sfx/`: 57 sounds from 53 Freesound recordings, all CC0. One-shots are MP3; loops (rumble, flood, fire,
  hailstorm, wind) are WAV, because MP3 adds a short gap each time a loop repeats. Several short hits have 2 or 3
  takes cut from one recording (steel clack, domino, chain, ratchet, hail); a random take plays each time, with a
  small random change of pitch.
- `src/sfx.ts` (`SfxBank`) loads them all on the first touch (`Sound.unlock`). Each effect method in `src/audio.ts`
  first tries its recording (`this.rec(...)`) and, until it has loaded or if it fails, makes its old sound.
  `Sound.recorded = false` forces the made-up sounds.
- Loudness: `manifest.json` holds a gain per sound that makes it as loud as the made-up sound was (both weighed
  roughly as the ear hears them), so the mix stays as it was. Adjust a sound by its `vol` in audio.ts.
- Still made up, by the owner's choice: marble rolling, coaster roar, harness puff, train whistle; not offered:
  start beeps, pinball lanes and jackpot, fanfare, prize.

## Rebuilding

1. `npx vite --port 5199`, then `node tools/sfx/loudness.cjs` (records the made-up sounds into tools/sfx/.cache/now).
2. `python3 tools/sfx/build.py` (downloads the recordings into tools/sfx/.cache, cuts, loops and levels them).
   To swap a recording, change its Freesound id in `SOUNDS` in build.py. Without step 1 it uses tools/sfx/levels.json.

The listening page the owner chose from is the artifact "Marble run sound picker"; its clips are in the project's
files under sfx/picker.
