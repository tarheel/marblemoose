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
  button, tab or piece card (`controlNames`: `data-say`, `aria-label`, first span, then text). A message from the same tap
  (a refusal) cuts the name off.
- A guide line with no recording is read by the device's own voice (British, pitched up) and kept in `Voice.missing`;
  a control with no recording stays quiet.

## The voice

Kokoro v1.0 (Apache 2.0), British voice "bf_alice", then "little robot": 3 semitones up (librosa) and two
short metal combs (3.1 and 4.7 ms) mixed in at 35%. The owner chose it from a listening page of 17 effects
(https://claude.ai/artifact/PwCW3Fn869vbMucGNgr1Rr). Every clip is trimmed and set to the same loudness, mono MP3 32 kbps.

Round 2 (owner, 2026-12-18: "a bit rushed", "doesn't pause at the end of a sentence", "its next statement cuts off the
previous one"): each sentence is recorded on its own at 0.92 speed (exclamations 1.0 and a semitone higher) with a pause
after it (0.38 s after a full stop, 0.42 after !, 0.45 after ?, 0.3 after : and ;); `STYLE` in build.py. Lines now wait
their turn: a guide line is never cut off; a new one waits (at most 2 wait, one older than 6 s is skipped); a button's
name never interrupts a guide line, and a guide line cuts a name short; `speakAll` stops what was being said first.

## Adding lines (any stream that adds text the player sees)

1. `npx vitest run --config tools/voice/vitest.config.ts` writes `tools/voice/lines.json`: quoted sentences and labels
   from src/ and index.html, plus lines built the way the game builds them (piece refusals, "Red wins!", challenge goals
   and guide lines), plus `tools/voice/extra.txt`. A new template string in the game needs a matching line in
   `tools/voice/lines.test.ts`.
2. `pip install kokoro-onnx soundfile scipy librosa` (and ffmpeg), then `python3 tools/voice/build.py`. It records only
   new lines (about 1 s each on 4 cores), removes clips no longer used, and rewrites `public/voice/manifest.json`. The
   model (350 MB) downloads from GitHub to ~/.cache/kokoro once.
3. Commit `public/voice` and `tools/voice/lines.json`.

Not recorded on purpose: refusals about railway and coaster lines for every piece ("would be inside a railway"), test
and report pages, music data.

## Ideas not done

- Marblebot's face (splash, guide bubble) could move its mouth or glow while it talks (`Voice` knows when a clip plays).

Round 3 (owner, 2026-12-18 afternoon): the calmer, slower takes were dropped; back to the quick 1.05 speed. Every
sentence, and each half of a sentence split at a comma when both halves have three or more words, is recorded on its
own, with a pause after it (0.3 s after ., 0.32 after !, 0.35 after ?, 0.25 after : and ;, 0.12 after a comma).
Recording "Too slow." on its own was the only way that sounded right: splicing a pause into one take cut words
("Too", "Hi"), because Kokoro leaves almost no gap between sentences and a fricative is quieter than the gap. A phrase
said on its own that starts with a vowel or "h" ("Hi!", "I'm", "Hill", "Open") begins with a stray burst ("T-hi"):
`deblip` cuts it (10 of 270 phrase-starting words in the game have it).

Round 4 (owner, 2026-12-22: "Your marble won" sounded like "wons"; "the hiss needs to show up in exactly zero lines"):
Kokoro adds a breathy hiss after many last words. `dehiss` in build.py cuts it by the phrase's last sound (not its
spelling): after the voice stops, `HISS_OK` says how much hiss that sound may have (an "s" its length, a "t" a 20 ms
softened tap, a vowel or "n" none). It also drops the stray "uh" after some last "t"s. `phrase` stops the build if any
is left. All clips were re-recorded and every sentence ending in the finished MP3s measured: none left. A speech
recognizer (sherpa-onnx with Parakeet, from GitHub releases) is a good second ear: it heard "once" in the bad take.
Send the owner the file from public/voice itself, never a test take.
