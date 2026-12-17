# Disasters round 3: design for approval

From the disasters thread, 2026-12-17. Nothing here is built or run. "Fact" means read in the code today; the rest is proposal. The scenery and ground hooks (`cutTrench`, `view.setGround`, `view.scenery.props/take/hide/restore`) are agreed but not on this branch yet, so items 2 and the scenery section wait for them. Six questions for Louis are at the end.

Rules that stay: logic in `src/core/disasters.ts` with the seeded random source; drawing in `src/disasters3d.ts`; breaking is still `Sim.breakPieces`; start and finish never break; a hit on a line wrecks the whole line; Rebuild mends everything; no new lights; everything drawn in bulk (instanced).

## 1. Survivors that should fall

**What you'll see.** About a third of a second after a piece breaks, any piece left hanging tips over toward the gap, swings down for half a second, and bursts into rubble. The collapse can run on down the line like dominoes, then stops at the first piece that stands on its own.

**How it works.** Fact: posts are drawn per piece, about one every 12 samples, only under open, level-ish track more than 0.3 above the ground and not over other track. Tubes, steep pieces and pieces over other track have none, and those are the "floating" ones. The rule, checked after every break:

- A piece *stands by itself* if it has two or more posts, or one post and is under 4 high, or rests on the ground, or is a mechanism with its own tower or base. Start and finish always stand.
- Any other piece needs a standing neighbour: it may hang one piece out from a self-standing piece (a cantilever), or sit in a bridge of up to two pieces held at both ends.
- Everything else falls, nearest the gap first, 0.35 s apart, in at most three waves (each wave lays the collider again, so waves are few).

The post rule moves into a shared core function so the picture and the rule always agree. Physics breaks the piece at the *start* of its topple; the tipping is drawn only (fact: the view already has one mesh per piece, so it can be turned about its held end, posts with it). Marbles on it drop at once as real bodies, with a small shove in the direction of the fall. Mechanisms do not tip; they crumble. Fallen pieces go on a new list (`fell`), separate from `hit`, so the existing tests (for example "the flood breaks exactly the pieces under its line") still hold. New test: after any disaster, no standing piece fails the rule.

**Cost on iPad.** The check is a walk along the pieces: negligible. Up to three more collider swaps per disaster; the cost of one on a long run is still unmeasured.

## 2. Earthquake fault line

**What you'll see.** One second into the shaking, a dark jagged line races across the grass through the run with puffs of dust. At 1.5 s it bangs open into a crack about 5 wide and 6 deep, with a dark bottom and crumbling edges. Track above it drops in; marbles, rubble, trees and rocks roll over the edge. The crack stays until Rebuild.

**How it works.** The path is a zigzag of 5 to 7 points through the middle of one target piece (so something is always hit), on a seeded heading, each point nudged sideways up to 3. It keeps 14 from the start and 6 from the finish; if no heading of eight tried is clear, the quake runs without a crack. The racing line is drawing only. The ground is swapped once, at full size (`cutTrench`, then `sim.setTerrain(cut)` and `view.setGround(cut)`), hidden by the dust and the hardest camera shake. Opening in steps would mean three ground swaps for little gain. Every standing piece with any point over the crack breaks, then rule 1 takes its neighbours. The quake's random share drops from a third to a fifth so the total damage stays similar. Marbles fall in by real physics (sleeping marbles are woken at the swap) and are tidied away at rest as today. Rubble uses the cut ground, so chunks land at the bottom. If the crack dips below a map's water level it fills, and marbles float in it. A later quake cuts the already-cut ground; at most three cracks. Rebuild hands back the run's own terrain.

Risk: fact: the Flat map has no height grid (the physics uses one big box). `cutTrench` must return a gridded ground for Flat, or Flat gets no crack. To settle with the terrain thread.

**Cost on iPad.** One rebuild of the ground's physics and mesh (181 by 181 points): expect a visible hitch, masked by the bang; unmeasured. Dust reuses the crater's smoke puffs.

## 3. Tsunami

**What you'll see.** A low rumble, the camera turns to the sea, and a tall blue wall with a white foam crest rolls in, crosses the run in about 4 seconds, leaves it flooded for 2, then pours back out to sea over 3. Low pieces wash away; marbles are swept along, bob, and are carried out as it recedes. About 11 seconds in all.

**How it works.** The crest height is set just above one of the three lowest standing pieces (as the flood does), so something is always hit. Each piece whose lowest point is under the crest breaks as the wall reaches it. Fact: the water line in the physics is one number for the whole map (`sim.water`), which cannot be a moving wall. Proposal: one small additive hook, `sim.waterAt(x, z)`, defaulting to today's number and used in the four places that read it; the tsunami supplies "crest behind the front, sea level ahead". Marbles then float by the existing code. On top, the tsunami drags marbles at the front toward the wave's speed, and back toward the sea while it drains. Fallback with no sim change: treat it as a fast flood once the wall has passed.

Fact: a map only says "water at this height"; ponds, river, lake and sea look the same to the code. Only Island has a sea, so the picker offers Tsunami on Island only.

**Cost on iPad.** One see-through mesh (about 40 by 8 squares) moved as a whole, up to 60 foam blobs, the flood's existing disc for the water left behind. Sound: rumble, a rising roar, a crash, a long hiss.

## 4. Wildfire

**What you'll see.** A spark lands in the grass near the run. Flames creep to the track and along it; each burning piece darkens over about 2.5 seconds, then breaks with a pop. Smoke rises, embers drift, the grass is left with black patches, and trees in the way burn to black sticks. After at most 14 seconds it burns out.

**How it works.** The whole fire is planned when it starts, from the seed: the target piece always catches; each burning piece lights each neighbour (next along the run, or within 2.5) with a 3 in 4 chance after 1.2 to 2.2 s, a little more readily downwind. At most half the standing pieces burn. The step only carries out the plan, breaking in batches no more often than every half second. Marbles roll on a burning piece until it breaks. Scenery plays no part in the logic: the drawing burns any prop inside the fire's circles. The darkening needs a small "tint this piece" call in the view. Offered on the Meadow and Desert looks only (nothing burns on Snow or the Moon).

**Cost on iPad.** Flames are unlit cones, at most 120; smoke 60 puffs; embers 80; ground patches 40 flat discs. No lights: the flames are simply bright. Sound: crackle, a soft roar, pops.

## 5. Beavers

**What you'll see.** Eight or so round beavers with big teeth waddle in from the edge, each to a post. Chomp, chomp, chomp: wood chips fly, the post gets thinner with each bite, and on the third the piece tips over and falls. Low pieces get bite marks, then break. After about 15 seconds each beaver waddles off with a stick, slapping its tail. A marble on the ground next to a beaver gets a tail slap that pops it into the air.

**How it works.** Beavers are walkers, not a flock: each walks straight over the ground to its job. Targets are standing pieces with a post or within 2 of the ground; if there are none, they stack up to reach the lowest piece. Three bites of a second each, then `breakPieces` and the topple from item 1. They eat up to 8 pieces, or half of what stands. Beavers are drawn only; the tail slap is a small real impulse. Locusts would work as a second variant for high pieces (a cloud of dots that follows the track), later if wanted.

**Cost on iPad.** One instanced mesh of at most 10 beavers, chips from the existing rubble mesh. Sound: chomps, a squeak, tail slaps.

## Scenery reactions

`take(id)` gives us a mesh to move, but each is its own draw, so at most 12 per disaster; the rest are hidden with a puff (`hide(id)`). Rebuild calls `restore()`.

| Disaster | Scenery |
|---|---|
| Tornado | Trees in the core are taken and whirl up with the track bits, then land on their sides |
| Meteor | Trees in the blast are flattened pointing away from the crater; plants in it vanish |
| Wildfire | Trees turn black and lose their tops; plants vanish in a puff |
| Earthquake | A few trees topple; props over the crack fall in |
| Tsunami and flood | Props under the water wash away with the current |
| Beavers | Each fells one tree on the way; plants get eaten |
| Lightning, hail | Nothing |

## Build order

1. Supports and toppling (everything else leans on it).
2. Scenery reactions for the six disasters already built, once the hooks land.
3. Fault line.
4. Beavers.
5. Wildfire.
6. Tsunami (needs the one new hook in the physics; Island only).

## Questions for Louis

1. **How much extra should fall?** Recommended: the modest rule above (pieces with no posts and no standing neighbour), with the quake's random share cut to a fifth.
2. **Marbles on a toppling piece drop at once, while the piece is drawn tipping for half a second.** Recommended: yes; riding the tipping piece means moving track, which changes the physics.
3. **Cracks stay until Rebuild, and each new quake adds one, up to three?** Recommended: yes.
4. **Tsunami on Island only?** Recommended: yes to start; a smaller "big wave" from the Mountain lake or Canyon river later.
5. **Wildfire on Meadow and Desert only?** Recommended: yes; Candy could get a "melting" version later.
6. **Beavers first, locusts later?** Recommended: yes. And the picker grows to nine: hide a disaster the current world cannot have, dim the breakers when nothing stands.
