# Music: the studio engine and songs in many styles

Project thread "Produce better music in many styles" (owner's ask, 2026-12-17): much better music, songs in many styles to hear what comes out best. Branch `claude/project-thread-bwyl6w`.

## Why a new engine

The old player (`src/audio.ts`) makes every note from a few plain oscillators, straight to the speakers: no reverb, no stereo, no real drums, no guitars or pianos. That was the real limit, so the new songs use a separate engine in `src/studio/`. The old tunes, the Ferris wheel's waltz and MIDI imports are untouched.

## How it works

- `src/studio/instruments.ts`: instruments made by synthesis into sample buffers, in plain JavaScript (no sound files): Karplus-Strong strings (nylon and steel guitar, muted funk guitar, pizzicato, harp, upright and finger bass, clavinet), an additive piano (stretched, beating partials, hammer knock, two velocity layers), FM electric pianos (70s tines with bark, bright 80s), mallets from their bars' real overtones (vibes, marimba, glockenspiel, celesta, kalimba, tubular bells), short analog synths made ahead (synth bass, Moog-style bass, arpeggio, pluck; a filter sweeping live on every note cost far too much CPU), and drum kits (acoustic, rock, Linn with gated snare, boom hip-hop, lo-fi, brushes, disco). One buffer per instrument per three semitones; playback speed covers the rest.
- `src/studio/engine.ts`: the song format (tracks of notes in sixteenths), live synth voices for sustained sounds (saw and square leads, G-funk whistle with glide, pads, strings, brass, drawbar organ, flute, choir, distorted guitar), and a mixing desk: per track volume, pan, reverb and delay sends, inserts (amp drive and cabinet, low-pass, auto-wah, chorus, tremolo); a convolution reverb (generated impulse, mono send), ping-pong tempo delay, master compressor, and a lo-fi tape option (low-pass, wow, record crackle). `StudioPlayer` plays in the game (same fade and Ferris-wheel takeover as the old player); buffers are made a few per frame before the first note. At most 96 nodes sound at once.
- `src/studio/compose.ts`: writing helpers: note strings (`mel`), chord symbols voiced near a center (`voicing`), comping rhythms, bass patterns by degree, arpeggios, drum grids.
- `src/studio/songs/`: one file per song; `index.ts` lists them. Settings shows them under "New styles", labelled by style.
- Loudness: each song's `level` is set so it measures -38 dB A-weighted at the default settings, like the old tunes. `node tools/dev/studio.mjs [ids]` (needs `NODE_PATH=$(npm root -g)` for playwright in the cloud container) renders songs in headless Chromium and prints loudness, peak, the node count and the level to use; it writes WAV and MP3 to /tmp/studio. `--stems` prints each track's loudness alone, for balancing.
- Tests: `test/studio.test.ts` (instruments in tune and clean, drums clean, chord helpers, songs' notes in range and inside the loop).

## Batch 1 (2026-12-17)

Bossa nova ("Copacabana Marbles", D, 132), 80s synth pop ("Neon Run", A minor, 118), lo-fi ("Rainy Window", C, 78), G-funk ("Westside Roll", C minor, 92), acid jazz funk in a Jamiroquai vein ("Cosmic Roller", E dorian, 116), and Grieg's "In the Hall of the Mountain King" (public domain; four rounds, louder and faster, accelerando written into note times). All originals except the Grieg. MP3s of one time round are in the project files, `music/batch1/`.

Next, if the owner likes the direction: yacht rock, Pink Floyd-style psychedelic, 90s guitar rock, more classical (Entry of the Gladiators, others), and whatever styles he picks to push further.

## Not known

Nobody has heard these on an iPad. CPU: offline renders here take 5 to 25 percent of one desktop core; older iPads are slower.
