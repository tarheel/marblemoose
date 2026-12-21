# Music: the studio engine and songs in many styles

Project thread "Produce better music in many styles" (owner's ask, 2026-12-17): much better music, songs in many styles to hear what comes out best. Branch `claude/project-thread-bwyl6w`.

## Why a new engine

The old player (`src/audio.ts`) makes every note from a few plain oscillators, straight to the speakers: no reverb, no stereo, no real drums, no guitars or pianos. That was the real limit, so the new songs use a separate engine in `src/studio/`. The old tunes, the Ferris wheel's waltz and MIDI imports are untouched.

## How it works

Three kinds of instrument. Recorded instruments (`src/studio/samples.ts`, files in `public/samples/`) are used wherever realism matters: guitars, brass, saxes, orchestra, piano, electric piano, organ, choir, basses. Synthesized buffers and live synth voices cover synths (where a synth is the authentic sound) and the drum kits.

- `public/samples/` and `tools/samples/build.py` (owner's ask 2026-12-17: authentic guitar and brass matter more than having no sound files): 34 recorded instruments cut from the Musyng Kite General MIDI soundfont as rendered in gleitz/midi-js-soundfonts (CC BY-SA 3.0, see public/samples/LICENSE.md; FluidR3 in the same repo is CC BY 3.0 but sounds plainer). One mono 80 kbps MP3 every three semitones, about 25 KB each, about 13 MB in all. Held sounds loop over a crossfaded stretch (the loop survives the MP3 decoder's start delay because the crossfade is far longer). Fetched only when a song that uses them is chosen, and kept for the page. Songs name them `rec:trumpet` etc. To add one: an entry in `INSTS` in build.py and in `REC` in samples.ts, then `python3 tools/samples/build.py <name>` (needs ffmpeg, numpy, and raw.githubusercontent.com).

- `src/studio/instruments.ts`: instruments made by synthesis into sample buffers, in plain JavaScript (no sound files): Karplus-Strong strings (nylon and steel guitar, muted funk guitar, pizzicato, harp, upright and finger bass, clavinet), an additive piano (stretched, beating partials, hammer knock, two velocity layers), FM electric pianos (70s tines with bark, bright 80s), mallets from their bars' real overtones (vibes, marimba, glockenspiel, celesta, kalimba, tubular bells), short analog synths made ahead (synth bass, Moog-style bass, arpeggio, pluck; a filter sweeping live on every note cost far too much CPU), and drum kits (acoustic, rock, Linn with gated snare, boom hip-hop, lo-fi, brushes, disco). One buffer per instrument per three semitones; playback speed covers the rest.
- `src/studio/engine.ts`: the song format (tracks of notes in sixteenths), live synth voices for sustained sounds (saw and square leads, G-funk whistle with glide, pads, strings, brass, drawbar organ, flute, choir, distorted guitar), and a mixing desk: per track volume, pan, reverb and delay sends, inserts (amp drive and cabinet, low-pass, auto-wah, chorus, tremolo); a convolution reverb (generated impulse, mono send), ping-pong tempo delay, master compressor, and a lo-fi tape option (low-pass, wow, record crackle). `StudioPlayer` plays in the game (same fade and Ferris-wheel takeover as the old player); buffers are made a few per frame before the first note. At most 96 nodes sound at once.
- `src/studio/compose.ts`: writing helpers: note strings (`mel`), chord symbols voiced near a center (`voicing`), comping rhythms, bass patterns by degree, arpeggios, drum grids.
- `src/studio/songs/`: one file per song; `index.ts` lists them. Settings shows them under "New styles", labelled by style.
- Loudness: each song's `level` is set so it measures -38 dB A-weighted at the default settings, like the old tunes. `node tools/dev/studio.mjs [ids]` (needs `NODE_PATH=$(npm root -g)` for playwright in the cloud container) renders songs in headless Chromium and prints loudness, peak, the node count and the level to use; it writes WAV and MP3 to /tmp/studio. `--stems` prints each track's loudness alone, for balancing.
- Tests: `test/studio.test.ts` (instruments in tune and clean, drums clean, chord helpers, songs' notes in range and inside the loop).

## Batch 1 (2026-12-17, merged)

Bossa nova ("Copacabana Marbles", D, 132), 80s synth pop ("Neon Run", A minor, 118), lo-fi ("Rainy Window", C, 78), G-funk ("Westside Roll", C minor, 92), acid jazz funk in a Jamiroquai vein ("Cosmic Roller", E dorian, 116), and Grieg's "In the Hall of the Mountain King" (public domain; four rounds, louder and faster, accelerando written into note times). All originals except the Grieg. MP3s of one time round are in the project files, `music/batch1/`.

Owner's feedback on batch 1 (2026-12-17): bossa good but not the flute; 80s lead sounded like a poor stand-in for vocals; lo-fi style good but the tune too random; G-funk bass lines dull and the whistle too dominant; acid jazz didn't fit together and was overwhelming; Mountain King too sparse, wanted symphonic. And: more authentic guitar and brass.

## Batch 2 (2026-12-17)

- Bossa: piano plays the tune (octaves the second time), recorded nylon guitar, upright bass, vibes.
- 80s: rewritten as an instrumental: brass-section riff, FM piano calls and brass answers in the verse, a staccato square hook doubled an octave up in the chorus. Synths stay synths.
- Lo-fi: one repeating kalimba motif moved to fit the chords; the piano walks a three-note fall in the bridge. Recorded electric piano and upright bass.
- G-funk: bass written out bar by bar (octave pops, runs, chromatic approaches), whistle quieter and only in the second half of each A, violins carry the bridge, recorded electric piano and strings.
- Acid jazz: stripped to drums, finger bass locked to the kick, muted guitar, electric piano, string swells, brass stabs, and the tune on trumpet and tenor sax in unison.
- Mountain King: a full orchestra of recorded instruments, 18 parts (woodwinds, horns, trumpets, trombones, tuba, pizzicato and bowed strings, timpani, cymbals and bass drum), building over four rounds.
- New: yacht rock ("Harbor Lights", D, alto sax lead), psychedelic ("Slow Orbit", D minor, 64, organ, choir, sequence, overdriven guitar solo with bends), 90s guitar rock ("Static Sky", E flat, fuzz walls left and right, singing lead).
- Not done: Entry of the Gladiators. No reliable source for its notes was reachable from the cloud container (score sites are not on the network allowlist), and writing it from memory risked wrong notes.

Owner's feedback on batch 2: psychedelic great (make it a full song that loops smoothly); bossa good; 80s pretty good; guitar rock too poppy, wants heavier and more distortion; G-funk sparser, closer to the Chronic 2001 era instrumentals. Above all: leads sounded like stand-ins for vocals. These are ambient mood instrumentals; repetition is fine.

## Batch 3 (2026-12-17)

- Leads sit inside the band, at or below the accompaniment while they play (measured with `--stems`). Yacht rock's sax only answers with a short four-bar phrase in the choruses. Acid jazz horns, 80s hook, lo-fi kalimba and bossa piano turned down. Psychedelic lead left as it was.
- 90s rock rewritten heavy: drop D at 120, palm-muted fuzz chugs on a sixteenth grid (`riff()` in grunge.ts), extra amp drive on both fuzz guitars and the bass, sustained power chord wall in the chorus, a quiet droning lead, no tune.
- G-funk rewritten sparse, A minor, 94: hard boom kit, a deep moog bass mostly on the root, one staccato piano riff in octaves repeating throughout, strings only in the breakdown and last section.
- Psychedelic is now a 3.5-minute song: intro, verse, bridge (new choir line), solo, a spacey break with a heartbeat kick, verse, a higher second solo, and an outro on the intro's chords that leads back into the start. Studio test now allows songs up to 240 s.

## Batch 4: music by land (2026-12-17)

Owner's direction (12:33 AM PT): a loop of several songs per land type, matched by theme. Space psychedelic; desert like Calexico and the Allman Brothers; island reggae, Beach Boys, yacht rock; candy poppy and upbeat (Tragic Kingdom No Doubt, Madonna); snow wintry but not Christmasy; other lands eclectic. Bass-heavy suits most styles. The 90s rock's distortion was right but he disliked the song: wanted it more like Siamese Dream.

- Music choice "Matches the land" (`LAND_SONG = 'land'`, now the default for new players) plays `landPlaylist(skin, map)` from `src/studio/songs/index.ts`: each song once (`StudioPlayer.once`, `ended`), then the next, starting at a random one. The skin decides; the plain Meadow look on the Island map gets the island list. main.ts calls `sound.setLand(skin, terrain.id)` each frame (cheap: compares a key).
- Playlists: moon psych, starfield; desert desert (Calexico-style waltz in 3/4), southern (Allman-style twin guitars); island reggae, surf (Beach Boys-style), yacht, bossa; candy ska (Tragic Kingdom-style), dance (early Madonna-style), synthpop; snow snow (winter waltz, celesta, sleigh bells), snowday (jazz trio); meadow lofi, funk, gfunk, grunge, bossa, mountainking, yacht.
- 90s rock rewritten in E at 116: every chord keeps open B and E ringing on top, layered fuzz walls, rolling drums, a half-time bridge.
- New recorded instruments: celesta, accordion, harmonica (unused so far), steel drums (unused so far). New drum: `jingle` (sleigh bells). `form()` in compose.ts lays out tracks section by section.
- Bass and kick sit higher in the new mixes.

## Feedback round on the land songs (2026-12-17 midday)

Owner: desert waltz solid (brush must be very subtle); his "more interesting bass" note was for G-funk only, and "bass-heavy" was overweighted, so bass parts stay simple and underneath. Southern rock should feel like "Jessica" (bright, galloping, acoustic, piano, twin guitars). Reggae wants the classic "chk" guitar and the bass back. California pop sounded Christmasy (sleigh bells, glockenspiel), its lead synthetic, and the choir too like the space songs: surf guitar lead chosen. Jazz trio brushes too loud. Space 2 good (Stranger Things-like sequencer), pads repetitive. 90s rock closer; steady strum and full-bar chords felt plodding. He wants a short back-and-forth on feedback before big rewrites.

- New recorded instruments: oohs, warmpad, polypad, halopad, synthstrings, harpsichord, jazzgtr.
- Southern rewritten (D, 124, galloping acoustic, twin guitars, piano ride). Reggae: clipped clean-guitar skank, bass down. Surf: oohs and ba-ba voices, surf guitar lead, harpsichord, no jingle or glock, simple bass. Ska: plain quarter-note bass. Snowday: brushes ~13 dB down. Starfield: halo, warm, synth-strings pads per section, choir once. 90s rock: chords every half bar with borrowed D and C, pushed strum.

## Not known

Nobody has heard these on an iPad. CPU: offline renders here take 5 to 25 percent of one desktop core; older iPads are slower.

## Race themes (2026-12-18)
Three race themes, each arranged in every scene's style (meadow hip hop, desert western, snow sleigh ride, moon
theremin, Jupiter storm orchestra, candy ska-pop, island surf): the original Marble Run theme (race.ts), Mozart's
Rondo alla Turca and Comet Chase (racekit.ts builds the styles, raceideas.ts the themes). All at 168 bpm. Races take
them in turn (`raceThemes(skin, map)` in songs/index.ts, rotation in audio.ts). Louis's notes: race music needs
urgency, so the Meadow hip hop versions use a straight double-time beat, not a swung half-time one. Slipstream
(drum and bass on a real loop) wasn't urgent enough for a race; its full version `slipstream` is on the Jupiter playlist.

## Night (2026-12-21)
After dark (view.day.night, from the day-and-night clock) `Sound.night()` fades in a night-sound loop per land (public/sfx
night-*, owl, coyote; CC0 Freesound; Moon and Jupiter silent) and, once properly dark, switches the land to its night
playlist (`NIGHT_PLAYLISTS` in songs/index.ts) when the current song ends. Night songs: nocturne.ts (Chopin Op. 9 No. 2),
gnossienne.ts (Satie Nos. 1 and 3), lullaby.ts (Brahms), night.ts (ten originals). Night songs sit at about -39 dB A,
a dB under the day songs. Notes of the Chopin and Satie pieces were read from Mutopia editions (CC BY-SA 4.0:
Renato Biolcati Rinaldi; Frédéric Duperray and others); the Brahms edition is public domain.
