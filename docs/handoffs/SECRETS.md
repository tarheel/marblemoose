# Toys with secrets

Owner's request, 2026-12-21 (game designer doc, then the brainstorm doc
https://claude.ai/artifact/UFdmmE6FC8f5PkwfQsMipM, where he picked every idea but two: the wishing well's coins and the
Lazy Susan's cookie). Hidden things the pieces do now and then, for a player to stumble on and try to make happen again,
(A Secrets book of the ones found was built, then dropped on 2026-12-22: players missed the secrets, so a list to fill
in did not work. Secrets are now quiet surprises.)

## Rules

- **A secret never changes who wins.** Everything is drawing and sound: no secret moves a marble or changes a
  mechanism's timing, so races, challenge levels and every physics test play exactly as before. (The doc's "Ride"
  secrets, the claw grabbing a toy and the pinball tilt, are done as drawing: the toy rides along beside the marble.)
- Learnable triggers (three marbles at once, midnight) beat pure chance; every secret that happens by itself or by chance is 1 in 100 (`RARE`, Louis 2026-12-25); looks like the
  nightcap come up for a whole race, 1 race in 100. Taps and clock secrets are not held back.
- Quiet surprises (Louis, 2026-12-22): no Secrets book, no "found" notes. `SecretLog` still records which happened and
  keeps the running counts (duck riders, train laps). The catalog's names and hints are kept for reference.

## Files

| File | What |
| --- | --- |
| `src/core/secrets.ts` | The catalog (`SECRETS`: id, pieces, name, line, hint, trigger, `built`), the record of finds (`SecretLog`, localStorage `marblemoose.secrets`: finds, bests, running counts) and small pure helpers. Only `built` secrets show in the book. |
| `src/secrets3d.ts` | `SecretsView`: watches the mechanisms' events (`hear`) and public state (`update`) and plays the secrets (props, animation, sound). `rnd` is the chances' dice. |
| `src/secretsToys.ts` | `ToySecrets` (batch 2, owned by SecretsView): the rest of the toys, including the ones a tap on a piece plays. |
| `src/secretKit.ts` | Shared shapes, canvas textures, floating word signs. |
| `src/secretSounds.ts` | The sounds, through `Sound.fx()` (a small accessor added to audio.ts). |
| `src/ridePhotoCard.ts` | The ride photo card, shown when the race is over. |
| `tools/sfx/secrets.py` | Adds the `secret-*` recordings (CC0, Freesound) to public/sfx without rebuilding the others. |
| `tools/dev/shots/secret_shot.cjs` | Pictures of secrets: builds a run, makes every chance come up, drives the game's own frame loop. |
| `test/secrets.test.ts` | Catalog, log, words, scores. |

Hooks in shared files (all additive): `Duck.riders` (machines.ts), `MachineView.parts` and the jack's `parts.head`
(machines3d.ts), `View.onMachines`, `View.machineViewList`, `View.skinId` (view.ts), the bridge troll and
`sightSound.troll/found` (railSights3d.ts), and main.ts (create, `hear` before events are cleared, `update` before
drawing, the ride photo after drawing, the book's note and photo when a race ends).

## Built (batch 1)

Duck's quacking song (three aboard), claw's lucky toy, the Twister's cow, the jack's surprise heads, domino words,
frog's fly, trampoline judges, pinball EXTRA BALL and high score, Big drop ride photo (dropped 2026-12-21: a marble has no face to pull), troll under the bridge, the
midnight ghost train (12:00 to 12:15 AM, the player's clock).

## Built (batch 2)

Duckling every 100th rider and the duck's nightcap (9 PM to 6 AM); claw SO CLOSE and its coin jingle (tap); gumball
real gumball bubble (every 100th coin); royal flush (poop marble), plunger (five plops in 4 s), toilet lid at
night between races; drum solo (four hits in 1.5 s) and the last marble's rimshot; frog chorus at night and its burp;
low Moon boings; volcano KABOOM (three in the crater), Candy sprinkles, night marshmallow, smoke ring (tap); well echo
(tap); stretched marble, lost sock, wormhole between two black holes; Lazy Susan dinner bell (tap, empty); pile-up JAM
and crossing guard; pinball TILT (two taps); plinko DEAD CENTER and giggling pegs; rainbow Twister (five inside); jack's
music box (tap); astronaut, flag every 100th flight, Moon alien, space helmets for face marbles; trebuchet test cabbage
and HUZZAH; full Ferris wheel (the waltz up two semitones for a turn, `Sound.waltzLift`, a crash, flashing lights) and
night chase lights; hamster's seed between races and its wave (tap); gondola passenger and yodel.

More hooks: taps reach `SecretsView.tap` from main.ts's piece pick; `parts` on the duck (`duck`), rocket (`ship`) and
wheel views (`frame`; the hamster's `torso` and `wave`); `SecretLog.add/counts`; `SecretHost.design` (lineup).

Not built: the drums on the music's beat (needs the music's beat clock) and the wobbly domino (the tiles are drawn
from their physics bodies, so a wobble would mean touching the physics).

## Built (batches 3 to 5)

`src/secretsTrack.ts` (`TrackSecrets`): air lift sock or leaf and its hiccup (four inside); WHEEE in the loop (three);
dizzy stars on face marbles out of a corkscrew, helix or spiral; HIGH FIVE side by side on the lanes; a gnome every
100th marble over the cobbles; "ooh" over the bumps; the chute's falling whistle; a bugle before some races; DEAD HEAT;
the coaster's ride photo (riders' faces on a tall drop, see RACE-END.md) and loop cheer (four aboard); a duckie with a duck right after a toilet; the
frog prince's crown (frog next to the well; `parts.head` with `userData.crown` on the frog's view); fire Twister after
a volcano; star trail for a rocket after a black hole; every toy in one run makes Marblebot dance (`SecretHost.bot`);
toasted pizza marble; the duck's panic at a cat marble; a wolf on a real full moon at night; the Ferris wheel's noon
bell; ten quick taps on Marblebot. In railSights3d.ts: the bird on the signal arm, the water tank's rainbow, cows at
the old gates, crossing cars that honk and every 100th trip an ice cream truck (`sightSound` hooks). In secrets3d.ts:
the gold engine every 100th lap.

Not built: the rare creature riding the gondola or wheel (needs the rare creatures' models in a small size).

## Waiting on other work

Marble-design secrets (royal flush for the poop marble, toasted pizza, the nervous duck, space helmets, dizzy face
marbles) wait for the marble designs (marble picker thread). Prize marbles at 10 and 25 finds (`PRIZE_AT`) wait for
the prize system. Secrets are saved on the device only; the account copy waits for the server.
