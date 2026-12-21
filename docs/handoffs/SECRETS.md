# Toys with secrets

Owner's request, 2026-12-21 (game designer doc, then the brainstorm doc
https://claude.ai/artifact/UFdmmE6FC8f5PkwfQsMipM, where he picked every idea but two: the wishing well's coins and the
Lazy Susan's cookie). Hidden things the pieces do now and then, for a player to stumble on and try to make happen again,
and a Secrets book that keeps the ones found.

## Rules

- **A secret never changes who wins.** Everything is drawing and sound: no secret moves a marble or changes a
  mechanism's timing, so races, challenge levels and every physics test play exactly as before. (The doc's "Ride"
  secrets, the claw grabbing a toy and the pinball tilt, are done as drawing: the toy rides along beside the marble.)
- Learnable triggers (three marbles at once, midnight) beat pure chance; chances stay rare (1 in 4 to 1 in 25).
- Found, not announced: the book's button appears with the first find; a "Secret found!" note shows (held until the race
  is over if one is on), and Marblebot beeps.

## Files

| File | What |
| --- | --- |
| `src/core/secrets.ts` | The catalog (`SECRETS`: id, pieces, name, line, hint, trigger, `built`), the record of finds (`SecretLog`, localStorage `marblemoose.secrets`: finds, bests, running counts) and small pure helpers. Only `built` secrets show in the book. |
| `src/secrets3d.ts` | `SecretsView`: watches the mechanisms' events (`hear`) and public state (`update`) and plays the secrets (props, animation, sound). `rnd` is the chances' dice. |
| `src/secretSounds.ts` | The sounds, through `Sound.fx()` (a small accessor added to audio.ts). |
| `src/secretsBook.ts` | The book (built in code, its button inserted after Watch), the found note, the ride photo card. |
| `tools/sfx/secrets.py` | Adds the `secret-*` recordings (CC0, Freesound) to public/sfx without rebuilding the others. |
| `tools/dev/shots/secret_shot.cjs` | Pictures of secrets: builds a run, makes every chance come up, drives the game's own frame loop. |
| `test/secrets.test.ts` | Catalog, log, words, scores. |

Hooks in shared files (all additive): `Duck.riders` (machines.ts), `MachineView.parts` and the jack's `parts.head`
(machines3d.ts), `View.onMachines`, `View.machineViewList`, `View.skinId` (view.ts), the bridge troll and
`sightSound.troll/found` (railSights3d.ts), and main.ts (create, `hear` before events are cleared, `update` before
drawing, the ride photo after drawing, the book's note and photo when a race ends).

## Built (batch 1)

Duck's quacking song (three aboard), claw's lucky toy, the Twister's cow, the jack's surprise heads, domino words,
frog's fly, trampoline judges, pinball EXTRA BALL and high score, Big drop ride photo, troll under the bridge, the
midnight ghost train (12:00 to 12:15 AM, the player's clock).

## Waiting on other work

Marble-design secrets (royal flush for the poop marble, toasted pizza, the nervous duck, space helmets, dizzy face
marbles) wait for the marble designs (marble picker thread). Prize marbles at 10 and 25 finds (`PRIZE_AT`) wait for
the prize system. Secrets are saved on the device only; the account copy waits for the server.
