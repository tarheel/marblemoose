# Marblebot's voice

Owner's ask (2026-12-18): the robot guide speaks, so younger players who cannot read yet can play. It says the names of
buttons and pieces as they are tapped, the game's messages and refusals, and the guide's lines in the tutorial and
challenge mode.

## What is in

- `src/voice.ts`: `Voice.speak(text, 'guide' | 'ui')`, `speakAll(texts)`, `stop()`, `speaking`, `onTalk(secs)`. Lines are recorded clips in
  `public/voice/<hash>.mp3` (hash of the line's words, `src/voiceKey.ts`), fetched the first time a line is said and kept.
  Lines queue (see round 2 below); the music dips while Marblebot talks (`Sound.duck`); the same line within 1.5 s is not
  repeated. It plays through Sound's output (`Sound.voiceOut`), so Sound off silences it, and nothing plays before the first touch.
- Settings, Sound: "Marblebot talks": Everything (default: also the name of each control tapped), Guide only (its own lines
  and messages), Off. Saved as `settings.talk`.
- Hooks: every `say()` message in main.ts; every guide line (`voice` in src/guide.ts, used by challenge mode); the
  challenge card's "Read it to me" (now Marblebot's voice, line by line); a capture click listener in main.ts names each
  piece, piece tab, paint color, terrain, scenery, disaster and marble picker choice, and no other button (`NAMED`; owner, 2026-12-24) (`controlNames`: `data-say`, `aria-label`, first span, then text). A message from the same tap
  (a refusal) cuts the name off.
- A guide line with no recording is read by the device's own voice (British, pitched up) and kept in `Voice.missing`;
  a control with no recording stays quiet.

## The voice (new on 2026-12-24)

Supertonic 3 (sherpa-onnx, preset voice 4, the owner's "C"), five half steps up, then the "Doubled" robot effect at
strength 4: two swaying copies and a twin an octave lower. It replaced Kokoro "Alice", which adds a breathy hiss after
many last words ("Your marble wons") that no trimming removed cleanly. The model's license (Open RAIL-M) appears to ask
that people are told the speech is machine-made, so Settings, Sound says so.

`tools/voice/build.py` says each sentence on its own, up to 20 times, and keeps the first take that passes every check.
Each check comes from something the owner heard:

- A speech recognizer (Parakeet) must hear the right words before and after the effect, and no hiss may follow the end.
- Pace is counted in syllables a second (`PACE`), not in sounds: questions 4.0 to 4.6, nothing faster than 5.
  Each take has about a second of silence in it, so a small change of speed changes the words a lot.
- `tidy`: no gap inside a phrase, no hissing sound held long, no long soft stretch between two words ("blows ... a
  bubble"), the same pause at every comma, and a longer one at a colon.
- Pitch goes up by speaking slower and playing faster. A pitch filter blurred the words.
- `SAY_AS` respells words the voice gets wrong (gondola, chute, trebuchet, undo, zebra, meteor). Marblebot speaks
  with a British accent, and that is fine: respell only words an American child might not understand (owner, 2026-12-24). The recognizer cannot judge which
  syllable is stressed. Only a person can, so send the owner a few spellings to pick from.

A line that is hard to say is often better reworded ("The next loop would be too slow", not "The loop after it would...").
When the owner says a line sounds wrong, ask what is heard before fixing it. Send the owner the finished files, never test takes.

## Adding lines (any stream that adds text the player sees)

1. `npx vitest run --config tools/voice/vitest.config.ts` writes `tools/voice/lines.json`: quoted sentences and labels
   from src/, plus lines built the way the game builds them (piece refusals, "Red wins!", challenge goals
   and guide lines), plus `tools/voice/extra.txt`. A new template string in the game needs a matching line in
   `tools/voice/lines.test.ts`.
2. `pip install sherpa-onnx kokoro-onnx scipy soundfile pyworld` (and ffmpeg), then `python3 tools/voice/build.py`. It records only
   new lines (5 to 8 s each on 4 cores), removes clips no longer used, and rewrites `public/voice/manifest.json`. The
   two models (770 MB) download from GitHub to ~/.cache/marblebot-voice once.
3. Commit `public/voice` and `tools/voice/lines.json`.

Not recorded on purpose: refusals about railway and coaster lines for every piece ("would be inside a railway"), test
and report pages, music data.

## Ideas not done

- Marblebot's face (splash, guide bubble) could move its mouth or glow while it talks (`Voice` knows when a clip plays).
