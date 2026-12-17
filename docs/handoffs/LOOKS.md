# Looks pass, first steps

Written 2026-12-17 on branch `claude/project-thread-hhbiwg`. The owner chose the art direction "toys in a realistic setting". This stream is the groundwork for it: a way to measure how well the game draws (A), scene light for two new graphics levels (B), and a kit for redrawing pieces as polished toys (F). The realistic setting itself (sky, ground, trees, passers-by) belongs to the terrain and scenery thread, in `sky3d.ts`, `terrain3d.ts`, `scenery3d.ts`, `core/scenery.ts` and `life3d.ts`; none of those files were changed here. Nothing in `src/core` changed: physics and rules are as they were.

## What was built

### A. Graphics setting, frame rate readout, test scenes

- **Settings, Graphics section** (for the parent): Auto, Simple, Nice, Best; a "Show frame rate" switch; a "Test scenes" button. Saved with the other settings as `graphics` (default `auto`) and `showFps` (default off). Settings saved before these fields load with the defaults for them.
- **Levels** (`View.setQuality`, `LIGHT` in `src/view.ts`):
  - **Simple**: the look the game has always had. The only changes from main are a 1024 shadow map (was 2048) and at most 1.5 screen pixels per page pixel (was 2). Checked: with main's shadow map set to 1024 and a pixel ratio of 1, Simple and main draw the same picture, 0 pixels different out of 786,432.
  - **Nice**: the scene light below, 2048 shadow map, at most 1.5 pixels per page pixel.
  - **Best**: Nice at up to 2 pixels per page pixel (a Retina iPad's full sharpness), 2048 shadow map, and a clear lacquer coat on the kit's painted metal. A 4096 shadow map was not tried, because nothing here can measure its cost on an iPad; Best stays at 2048.
  - **Auto** starts at Nice. While a race runs, it skips the first 1.5 seconds and averages the frame rate over the next 4 seconds of racing. Under 45 frames a second, it steps down to Simple. Either way it has then decided and never moves again in that session (`AutoGraphics` in `src/perf.ts`). Choosing Simple, Nice or Best is never overridden. The level can be changed in Settings at any time without reloading.
- **Frame rate readout** (`FpsReadout`, `FrameMeter`): a small dark label near the top middle of the screen, under the top buttons: frames per second over the last second, the slowest frame of the last 3 seconds, draw calls and triangles. It takes no touches and changes its text twice a second. The meter writes into fixed arrays; nothing is made per frame.
- **Test scenes** (`src/testScenes.ts`): three fixed runs, each played for 20 seconds after 1 second to settle, with 10 marbles racing and a camera that moves the same way every time (half a turn round the run, rising and falling a little):
  1. Small: `start straight curve-l chute curve-r finish` on Flat.
  2. Medium: ten mechanisms on Flat (toilet, drums, plinko, frog, trampoline, Lazy Susan, gumball, Ferris wheel, dominoes, wishing well, with lifts between).
  3. Large: 45 pieces on the Mountain (its own seed), with frogs, tornadoes, toilets, plinko, the Ferris wheel, a volcano, pile-up and lifts.
  `test/testScenes.test.ts` checks each builds in full to a finish. A bar across the top says which scene is playing and has a Stop button; the rest of the screen takes no touches while they play. Scenes use the Meadow look whatever skin is chosen, so numbers from different devices can be compared.
- **Afterward** the player's run, its paint, its ground, the camera, Follow and the skin come back. Nothing is saved while the scenes play (the saved current run is never written), and the Undo list is not touched. A race that was going is not brought back. Checked in headless Chrome by `tools/dev/shots/test_scenes.cjs` (saved run, run, colors, camera, focus, skin and Undo all the same afterward, at four levels and pixel ratios). Not covered by a vitest test: that code is in `main.ts` and needs a page.

### Reading the result screen

```
Scene   fps   slowest   1% low  draws  triangles
Small   60    33 ms     41      61     52k
```

- **fps**: frames per second over the scene's 20 seconds. 60 is as smooth as an iPad's screen goes (120 on a ProMotion iPad Pro). Under about 30 a race looks jerky.
- **slowest**: the longest single frame, in milliseconds. Anything over about 100 ms is a visible hitch. The first frame of each scene (when its pieces appear) is not counted.
- **1% low**: the frame rate of the slowest 1% of frames, averaged: how bad the stutters are.
- **draws**: draw calls a frame, on average. Each is one thing handed to the graphics chip; on iPads this is often what costs most.
- **triangles**: the most triangles drawn in one frame.
- **Load time**: from opening the page to the first picture drawn.
- **Graphics**: what Settings says and the level in effect, for example "Auto, running Nice".
- **Pixels**: the picture's size in real pixels, the screen's pixel ratio, and the ratio it is drawn at (the level caps it).
- **Device** and **Graphics chip**: what the browser says about itself. Chrome on an iPad says "CriOS"; an iPad that asks for desktop sites calls itself a Mac, so the touch points tell them apart. Safari reports the chip as "Apple GPU" only.
- **Version**: the build's date and commit.

Copy copies the same text. On a browser that blocks the clipboard the button says "Select and copy" and the text is selected.

### A2. Time breakdown (2026-12-17)

The frame loop now times its own parts with `performance.now()` (no allocation; `FrameCost` in `src/perf.ts`): **physics** (the `while (acc >= STEP ...)` loop, disaster steps included) and the **steps** it took, **drawing** (`view.render`: scene update plus submitting draw calls, the CPU side only), **other** (the rest of the frame callback), and **idle** (the frame interval less the whole callback: time the page waited on the GPU, the compositor or vsync). **slow-mo** counts frames where the step loop hit its cap of 8 steps, so the game ran slower than real time. The result screen and Copy text have a second table with these per scene (average ms per frame, average steps), under the first, with one plain sentence on how to read it. The frame rate readout has a second line with the same numbers over the last half second (only while "Show frame rate" is on).

How to read it: physics + drawing + other is what the processor needs for a frame. If that sum is well under the frame interval and idle is the big number, the limit is the graphics chip or the pixel count (try a lower Graphics level or pixel ratio). If physics is the big number, it is the simulation (many marbles or mechanisms); if drawing is, it is the number of draw calls and objects. Steps near 8 with a nonzero slow-mo means physics cannot keep up. Caveat: `performance.now()` can be coarsened by the browser, so very small times are rough, and drawing is only the CPU side: the GPU's own work shows up as idle (or as a slow next frame). The Graphics line of the report now says what Settings has and what is in effect ("Auto, running Nice").

First real iPad numbers, for the record (before this breakdown existed): 2026-12-17, owner's recent iPad, Chrome, 2360x1364 drawn at pixel ratio 2, Graphics Best, version 16e2bdb: Small 39 fps (slowest 54 ms, 65 draws, 122k triangles); Medium 28 fps (50 ms, 938 draws, 339k); Large 21 fps (slowest 620 ms, 1% low 4, 359 draws, 857k); load 6.4 s.

Checked in headless Chrome (software GL, numbers say nothing about an iPad): idle was 127 to 232 ms against 2 to 9 ms of physics and drawing, as expected when the "GPU" is the CPU.

### B. Scene light (Nice and Best)

- The environment (`scene.environment`) is the RoomEnvironment the marbles already reflected, at intensity 0.35; the hemisphere light is cut from 1.9 to 0.6 to keep the brightness. Neutral tone mapping (ACES washed out the bright toy colors, the owner found). Shadow edges softer: `shadow.radius` 3. Track trough roughness 0.35 to 0.12, so the clear plastic shows highlights.
- **Storms**: `render()` still applies the storm's dark and the lightning's flash to the hemisphere light and the sun, and now to the environment too (dark by the same factor; the flash adds 0.3).
- **Steel and bubble marbles** reflect the room at Simple, as always, and the environment in use at Nice and Best.
- **`View.setEnv(texture | null)`**: replaces the environment that lights everything and shows in shiny parts at Nice and Best (null puts back the room). For the terrain and scenery thread to call with each skin's sky (`view.sky.env()`); nothing calls it yet. At Simple it is kept for later and nothing changes.
- **Shadows in three 0.187**: `PCFSoftShadowMap` is gone (three swaps in `PCFShadowMap` and warns). `PCFShadowMap` now takes 5 samples spread by `shadow.radius` with a per-pixel rotation, so radius is the only softness control. `blurSamples` only applies to VSM, which was not tried. The view now asks for `PCFShadowMap` directly, which is what three drew anyway (the Simple picture is unchanged), and the warning is gone.
- **Shadow camera following the zoom: not done.** It stays a fixed box 110 across round the point being looked at. Shrinking it with the zoom would sharpen close-up shadows, but shadows of things outside the smaller box would vanish and the shadows would swim while the camera eases in and out; that could not be judged from stills.

**Brightness and hue, Simple against Nice** (one camera on the demo run; patches of ground, track pieces and a shadow; change in luminance, hue shift under 6 degrees everywhere except where noted):

| Look | Worst patch | Notes |
|---|---|---|
| Meadow | +5% | track blue -5% |
| Desert | +6% | green track hue +10 degrees (warmer) |
| Snow | -5% | ground less saturated (it is near white) |
| Moon | +11% | the shadow +11%, ground +7%: the environment lifts the dark Moon a little |
| Candy | +5% | pastel ground less saturated |
| World look Jupiter | +3% | |
| World look Moon | +11% | as the Moon skin |
| Storm (dark 0.8) | -7% | |
| Lightning flash | +14% | the flash looks whiter at Nice: bright colors are rounded off toward white instead of clipping |

The game plays on Earth's look always (`PLAY` in main.ts); the other two world looks were set by hand for this check.

Checked with pictures at Simple and Nice: storm dark, lightning flash, the selection glow and its arrow, the ride view, and the see-through track's drawing order. All looked right.

### F. Toy looks kit (`src/looks.ts`)

Materials, each shared (the same kind and color gives the same material):

| Call | What | Notes |
|---|---|---|
| `plastic(color)` | glossy molded plastic | roughness 0.26 |
| `paint(color)` | painted metal | clear lacquer coat (MeshPhysicalMaterial) only at Best; a plain standard material at Simple and Nice |
| `chrome(tint?)` | mirror chrome | reflects at full strength: the room at Simple, the environment in use at Nice and Best |
| `steel(tint?)` | brushed steel | as chrome, rougher |
| `rubber(color?)` | matte rubber | |
| `wood(color?)` | varnished wood | a grain drawn on a 64 by 256 canvas once, no image file |
| `clear(color?, opacity?)` | clear glass or plastic | writes no depth: keep a render order |

Shapes, cached by size: `roundedBox(w, h, d, radius)`, `lathe(profile)` (a turned shape from `[radius, height]` pairs), `dome(radius)`, `ball(radius)`, `post(radius, height)`, and `rod(a, b, radius, material)` (a capsule between two points, as a mesh). `part(geometry, material, x, y, z)` makes a shadow-casting mesh in place.

Shared materials and shapes are marked `keep`; `View.setMachines` no longer disposes them when it clears the old mechanisms. A change of graphics level drops the shared materials, and the game redraws the mechanisms straight after (`applyQuality` in main.ts), so painted metal gets its lacquer coat at Best and loses it below.

**Rules for anyone redrawing a piece with the kit:**

1. A drawn part may not reach past the solid part it stands for anywhere marbles pass. Marbles hit the physics shapes in `src/core`, not the drawing; a drawn part that sticks out shows marbles going through it.
2. Nothing in `src/core` changes. A redraw is drawing only.
3. Keep every animated part's pivot (the group it turns about and that group's position), so the animation code works unchanged.
4. A see-through part keeps its render order (or gets one), because it writes no depth and must draw after what is behind it.
5. Keep any size that hides machinery (the gumball's body hides its feeder).
6. Never change a shared material or shape after getting it; ask for another color instead.
7. Each small part is a draw call. The gumball went from 75 to 102 draw calls in its close-up (four screws and four feet are eight of them). If a piece has many repeated small parts, merge them into one shape.

**Proof, the gumball machine** (`gumballView` in `src/machines3d.ts`): rounded body in glossy paint, the same size as the old box so it still hides the feeder and the top of the chute; a rounded plinth on four rubber feet; a domed lid with a chrome finial where the old cap was; a turned chrome collar; a chrome coin plate with four screws, a rounded coin slot, and a bevelled chrome dial with a rounded handle and a boss. The dial, hand and coin animations are the same code with the same pivots, and line up in the pictures. Pictures in `/mnt/project-files/looks/`: `kit-gumball-before-{simple,nice}.png`, `kit-gumball-after-{simple,nice}.png`, and close-ups `kit-gumball-{before,after}-close-{simple,nice}.png` (before at Nice is main's gumball under the new light).

## Measured numbers: desktop software rendering, not an iPad

These were measured in headless Chrome on a 4-core Linux container drawing with SwiftShader (software, no graphics chip). They show only that the scenes run and that the levels differ in cost in the expected direction. **They say nothing about how any iPad will do.** Page 1024 by 768.

| Level, pixel ratio | Small fps / slowest / draws | Medium fps / slowest / draws | Large fps / slowest / draws | Triangles S / M / L |
|---|---|---|---|---|
| Simple, 1 | 9 / 183 ms / 71 | 7 / 233 ms / 932 | 5 / 317 ms / 315 | 123k / 342k / 866k |
| Nice, 1 | 6 / 217 ms / 70 | 5 / 250 ms / 927 | 3 / 383 ms / 319 | same |
| Simple, 2 (drawn at 1.5) | 4 / 317 ms / 66 | 4 / 1100 ms / 921 | 2 / 1233 ms / 320 | same |
| Nice, 2 (drawn at 1.5) | 3 / 467 ms / 68 | 2 / 550 ms / 920 | 2 / 700 ms / 309 | same |
| Best, 2 (drawn at 2) | 2 / 1067 ms / 66 | 2 / 800 ms / 919 | 1 / 1283 ms / 324 | same |

Load time (page open to first picture) 1.6 to 2.3 s. What stands out: the Medium scene's ten mechanisms take about 920 draw calls a frame, against about 70 for plain track. On a real iPad that is the first thing to watch.

## Tried and dropped

- The brief's starting numbers (environment 0.55, hemisphere 0.9) came out 15% to 23% brighter than Simple on the ground and in shadows on Meadow. A sweep of seven settings settled on environment 0.35 with hemisphere 0.6 (within about 5% on four of five skins); environment 0.3 with hemisphere 0.9 was as close but gave less shine.
- An environment flash of 0.9 for lightning washed the whole picture out at Nice; 0.3 is used.

## Left to do

- Run the test scenes on the owner's iPads (he will send screenshots). Auto's 45 frames a second floor is a guess until then.
- The skins' skies as the environment (`setEnv`), by the scenery thread.
- Shadow camera following the zoom (above).
- Redraw more pieces with the kit, one thread per piece (claw, hamster, bullfrog, wishing well, volcano, trampoline, drums, gondola, jack and pinball belong to other threads).
- Draw calls in mechanisms: merging repeated parts would help the Medium scene most.

## Tools

- `tools/dev/shots/looks_shot.cjs`: one view at several levels, and `variants` to try other light numbers without changing code (`View.LIGHT`).
- `tools/dev/shots/test_scenes.cjs <level> [pixel ratio]`: plays the test scenes headless, prints the result text, and checks the player's run, save and camera come back.
