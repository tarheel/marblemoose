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
- Second round (2026-12-21, owner: "another round of replacing generated sounds"): marble knocks (the glass, steel and
  bubble recordings from round one had been built but never wired into `clack`), knocks for the newer materials (wood
  and cheese, stone, ice, slime and mud; diamond uses glass; map `CLACKS` in audio.ts), marble rolling and the coaster's
  roar (loops kept running and turned up and down by `loopRec`, pitch following speed), harness puff, steam whistle
  (pitch per engine), level crossing bell, start beeps (red and green cut from one countdown recording), pinball lanes
  and jackpot. First picks by Claude; the owner can swap any on the second picker page (project files sfx/picker2).
- Still made up on purpose: Marblebot's beeps (a robot's voice), and the tunes (fanfare, prize, jack-in-the-box,
  Ferris wheel), which belong to the music stream.
- Night (owner, 2026-12-24: "excessive", "too loud", crickets less continuous): `NIGHT` in audio.ts holds the loudness of
  crickets, wind and calls per land; `src/nightSounds.ts` holds how long crickets sing and rest and how rarely others call.

## Rebuilding

1. `npx vite --port 5199`, then `node tools/sfx/loudness.cjs` (records the made-up sounds into tools/sfx/.cache/now).
2. `python3 tools/sfx/build.py` (downloads the recordings into tools/sfx/.cache, cuts, loops and levels them).
   To swap a recording, change its Freesound id in `SOUNDS` in build.py. Without step 1 it uses tools/sfx/levels.json.

The listening page the owner chose from is the artifact "Marble run sound picker"; its clips are in the project's
files under sfx/picker.
