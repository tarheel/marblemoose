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
- **Test scenes** (`src/testScenes.ts`; since 2026-12-25 a fourth, Tunnels: see TUNNELS.md): three fixed runs, each played for 20 seconds after 1 second to settle, with 10 marbles racing and a camera that moves the same way every time (half a turn round the run, rising and falling a little):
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

### A3. Stalls: the stall log, and the cause of the 1.4 s freezes (2026-12-17)

**What the iPads showed.** Two 8-core iPads, Chrome (WebKit), Graphics Best, version 98d0c51: 55 to 60 fps on average, per frame physics 0.3 to 0.6 ms, drawing 1.0 to 3.5 ms, idle 13 to 15 ms, yet the slowest frame was 1409 ms and 1396 ms in Medium, 616 ms and 609 ms in Large (1% low 7 and 11), and 163 ms and 20 ms in Small. A 4-core iPad at the older 16e2bdb: Medium slowest 24 to 50 ms, Large 620 ms at Best, 376 ms at Simple, 49 ms at Nice. The average hides these; a child sees them.

**The stall log** (`StallLog`, `FrameNotes`, `probeAudio` in `src/perf.ts`; filled in `src/testScenes.ts` and the frame loop in `main.ts`). Each measured scene keeps its 8 longest frames over 100 ms in fixed storage (nothing made per frame). The result screen and Copy text have a third table:

```
Stalls (frames over 100 ms)
Scene   at s  frame  phys  draw  other idle  busy  held by
Large   17.5  350    2.0   56.4  0.6   291   364   page
    2 new shaders; 7 new shapes
```

(that row is a real one, headless, before the fix). How to read it:

- **at s**: seconds into the scene. **frame**: how long the picture stood still, ms.
- **phys, draw, other**: the game's own work in the frame callback *before* the long gap. A frame's interval runs from one picture to the next, so it holds the callback before it, not its own; the log pairs them that way.
- **idle**: the rest of the long frame.
- **busy**: the longest gap between ticks of a 10 ms timer that runs while the scenes play. Near the frame's length means the page itself was held (the game, memory clean-up, sound being prepared); small means the page was free and the wait was on the graphics chip or the screen.
- **held by**: `game` when phys + draw + other is at least half the frame, else `page` when busy is at least half, else `graphics`.
- The line under a row: shaders, textures and shapes the renderer took on in that frame (`renderer.info` before and after `render`), sound work during the long frame (buffers made, recordings handed to the decoder and decodes finished, reverbs set up, ms spent inside those calls; counted by wrapping the browser's Web Audio calls once, no audio file changed), and the mechanism event types of that frame.
- Under the table, how long each scene took to get ready (built, shaders prepared) before it was measured.

The report's second line now says whether sound is on and which music is chosen ("Sound on, music: Matches the land"). Note: with sound off the music still runs, silent (`Sound.setMuted` only turns a gain down), so sound work happens either way.

In headless Chrome every frame is "page" and over 100 ms: SwiftShader draws on the processor and holds the main thread. Only frames far longer than their neighbours mean anything there. On an iPad the column should separate the cases.

**Cause 1, proven in headless: the first frame of a scene compiled its shaders and was counted.** three prepares a material's shader the first time something using it is drawn. The scene is built in one frame (not counted), drawn the next (not counted), and the next frame's interval holds that draw. The settling second was counted in real time, so a first draw longer than one second (`t += dt` jumps past `SETTLE_SECS` in one frame) became the scene's slowest frame. Headless at Best, before the fix: Medium's first draw prepared 12 new shader programs and the next frame was 967 to 1033 ms; Large's prepared 9 and was 1017 to 1283 ms. When it went past one second it was the report's "slowest" (Medium 1033 ms at Best, 1% low 1; Large 1017 ms at Simple, 1% low 1). This fits Medium's 1409/1396 ms on the iPads (inferred, not measured on an iPad): one fixed event per scene, the same on two iPads of the same kind, and absent when the first draw happens to stay under one second (which is why the 4-core iPad did not show it in Medium, and why it varied by level there: shaders prepared once stay cached for the session). No commit between 16e2bdb and 98d0c51 changed drawing; the recorded-instrument commit only changes sound. The Medium stall did not come with a commit.

This one is also real in the game: opening or building a run with many mechanisms freezes for that long once, as the run appears.

**Cause 2, proven in headless: shaders prepared mid-race.** Things that start hidden or outside the camera's view are prepared when they are first drawn. Headless at Best, before the fix: Large at 17.1 to 18.7 s, 1 to 4 new shaders and draw 56 to 147 ms in that frame (the volcano, first drawn as the camera's half turn brings it into view; identified by marking each object's first draw); Small at 9.9 s, 1 new shader (draw 21 ms), and new shaders in the passers-by group (`life3d.ts`, instanced meshes that stay hidden until one walks on) at about 8 s into Large and near the end of Medium in other runs. Software shader compiles are quicker than an iPad's, which prepares shaders slowly (WebKit turns them into Metal); a few at once plausibly make Large's 609 to 620 ms and Small's 163 ms. That last step is inferred, not measured.

**The fix** (`View.warm`, `src/view.ts`). After anything new is built (`setRun`, `setMachines`, `setSkin`, `setQuality` ask for it), the next render first hands the whole scene to `renderer.compileAsync`, which takes every material, hidden and off-screen ones included, plus a never-drawn holder with one mesh per marble material (marbles are added later). The graphics chip prepares them together while the run is built, not one at a time during play. Cost on the main thread when nothing is new: about 6 ms for the Medium scene's 696 objects on this desktop (a few times that on an iPad), only after a build. The test scenes now wait for the warm-up (at most 5 s) before starting the race and the settling second, report that time on its own line, and count only frames that begin after the settling second.

**Before and after, headless** (SwiftShader, 1024 x 768, ratio 1, sound on, music Matches the land; absolute times mean nothing for an iPad):

| Run | Small slowest / 1% low | Medium | Large | new shaders mid-scene |
|---|---|---|---|---|
| Best, before | 267 ms / 4 | **1033 ms / 1** | 433 ms / 2 | Small 1 at 9.9 s; Large 1 + 2 at 17.1 and 17.5 s |
| Best, after | 267 ms / 4 | 300 ms / 3 | 450 ms / 2 | none |
| Simple, before | 217 ms / 5 | 217 ms / 5 | **1017 ms / 1** | |
| Simple, after | 200 ms / 5 | 250 ms / 4 | 317 ms / 3 | none |

After the fix, getting ready took Small 0.4 to 0.5 s, Medium 0.8 to 1.1 s, Large 1.2 to 1.3 s (building included). The other slow frames are the usual software-drawing frames, 1.2 to 1.5 times their neighbours.

**Suspected, not proven:**

- **Shapes uploaded on first view.** The camera's half turn on the Mountain still brings 10 to 27 new shapes (geometry buffers) into a frame at 16 to 18 s in Large; `compileAsync` prepares shaders, not geometry. Cheap in headless (no outlier); unknown on an iPad.
- **Shadow depth shaders.** One shader program is still made on the first draw of each scene that `compile` does not foresee; most likely the shadow map's depth variant for the casters. Small.
- **Sound (music thread, not changed here).** Each new studio song (the "Matches the land" playlist plays each once, then the next) builds a new desk in `StudioPlayer`'s constructor (`src/studio/engine.ts`): a reverb impulse made in JavaScript and handed to a ConvolverNode (10 to 16 ms in headless for the buffer set alone), and its recorded instruments start 50 to 200 `decodeAudioData` calls at once the first time they are used (`loadRec`, `src/studio/samples.ts`). Chrome decodes off the main thread and headless showed no outlier from it; whether WebKit on an iPad does the same is not known. The stall log will show it: "decodes N begun" or "reverb" under a row held by `page`. Proposed to the music thread if it shows: cache impulses by (length, brightness, sample rate), decode a few recordings at a time, and fetch the next playlist song's instruments a while before it starts.
- **Garbage collection** from per-frame allocation (`[...sim.marbles]`, `sim.machines.map` for the wind) and **the camera's occlusion check**: no outlier in headless; on an iPad they would show as `page` with no notes.

**Not verified:** nothing here ran on an iPad. Whether `KHR_parallel_shader_compile` exists in WebKit on iPad decides whether the warm-up overlaps with play or blocks once at build time; either way the cost moves to when the run is built.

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

### G. Toy redraws, first batch (2026-12-17)

Six things no other thread owns, worst-looking first, with the kit. Drawing only: nothing in `src/core` changed, every animation keeps its pivot and timing, see-through parts keep their render order, and no see-through area grew (two got smaller: the start pen's floor and the finish tub's floor are now opaque). Numbers are per piece, counted in the page as meshes drawn in the main pass (an instanced mesh counts once) and their triangles; shadows add a pass on top for shadow casters. Pictures in `/mnt/project-files/looks/`, named `toy-<piece>-{before,after}-<view>-{simple,nice}.png` (views: `wide` three-quarter, `close`, and `anim` mid-animation at Nice).

| Piece | Draws before / after | Triangles before / after | What changed |
|---|---|---|---|
| Feeder (`feederView`, in ten pieces) | 10 / 11 | 788 / 3,768 | Drum in glossy paint with every edge rounded inward (the lower lobes are extruded with an inward bevel, so nothing reaches past the solid drum), a turned cap, a cream stripe and a chrome boss on top so its turning shows; chrome rims round the top and bottom of the glass case, running inside the fixed wall's thickness; the trapdoor a steel drawer. Glass unchanged. |
| Supports (view.ts, instanced) | 1 / 4 for all posts of a run | 608 / 11,704 for 19 posts | A turned foot on the ground (sunk 0.03 for sloping ground), a thicker cream plastic post, a collar, and a saddle hugging the trough's underside square to the track; foot, collar and saddle in the piece's paint. The post is still the first prop and a stretched cylinder, so `postsOf` and the disasters read it as before. |
| Toilet (`toiletView` and its fixed parts) | view 9 / 10; fixed 6 / 6 | view 1,652 / 4,368; fixed 1,524 / 2,484 | Bowl in smooth white porcelain, tank a porcelain box with rounded edges (same size), seat in the piece's paint, porcelain lid, chrome lever, plate and hatch rim. |
| Start (`gateView` and the pen) | gate 11 / 10; pen 3 / 4 | gate 888 / 3,744; pen 582 / 2,442 | Pen floor an opaque molded tray with a thickness (marbles sit on it); walls still clear, lighter and smooth (no creases); a round rail in the track's color along the wall tops, outside the walls. Barrier rounded, red and white as two shapes (were six), on a chrome hub; painted post on a turned foot; rounded lamp housing with hoods. |
| Finish (the tub) | 2 / 7 | 940 / 6,072 | Floor in glossy paint, walls clear and tinted (opacity 0.3, was 0.55), a round lip along the wall top outside it, and a chequered flag on a chrome pole behind the high back. |
| Trebuchet (`trebuchetView`, with its feeder) | 60 / 35 | 3,849 / 15,413 | Varnished wood (`wood()`) frame and arm with rounded ends, steel axle, caps, hub, bands and hangers, cup and counterweight in glossy paint with rounded edges inside their physics shapes. The wheel is one shape (was 13), the target's striped rim two (was 16). |
| Dominoes (`dominoesView`) | 29 / 29 | 5,700 / 14,232 | Tiles with rounded edges (inside their physics boxes) and the line across each face, wood rails, steel legs, rounded yellow flap on a painted frame, round red button in a chrome cup. |

The game's own test scenes (headless, SwiftShader, Nice, ratio 1; draws and triangles a frame, shadow pass included; frame rates there mean nothing for an iPad): Small 68 draws and 121k triangles before, 85 and 152k after; Medium 926 and 342k before, 965 and 420k after; Large 315 and 854k before, 319 and 971k after. Most of the added draws are the supports' three new instanced parts and the finish, each also drawn into the shadow map; most of the added triangles are the supports (about 620 a post) and the rounded dominoes. Segment counts were trimmed once after the first measurement (Small was 160k, Medium 452k).

How the fixed parts are drawn: `src/fixed3d.ts` has `fixedLook(id, k, extra, geometry, paint, trim)`, called from one place in `View.setRun`'s loop over the pieces' fixed parts; it returns a mesh for the start's pen, the finish's tub and the toilet's bowl and tank, or null for the usual tinted sheet. Each returned mesh keeps the solid's shape (or one inside it) in world coordinates, so taps, the see-through ordering and the disasters' toppling copies still work. Rails, lips and the flag are children of that mesh: hidden with it, but a toppling copy shows only the main mesh.

Kit additions: `kept(key, make)` for a piece's own fixed-size shapes, `merged(key, parts)` to merge small static parts into one shape, `clear(color, opacity, both)` for a single clear sheet seen from both sides. `View.setRun` no longer disposes the kit's shared materials and shapes.

Judgment calls:

- **The toilet's tank is now opaque.** Before it was white at 0.55 opacity, so marbles in the bowl showed dimly through it from the tank's side. The follow camera already treats the tank as solid (its blobs in `core/pieces.ts` are what `pickVantage` steers round), and from every other side the bowl is open from above, so this was kept. The bowl is opaque porcelain too; marbles in it show from above and from the sides the camera uses (picture `toy-toilet-after-anim-nice.png`).
- **The start pen's walls stay clear** (marbles line up behind them); only the floor is opaque.
- **The finish tub's walls stay clear** (the winners are in it).

Tried and dropped: a saddle as an open arc of a torus (its cut ends read as horns; now it has rounded ends); a first case rim whose side bars stopped short of the ring (gap at each end); a light steel trapdoor (it merged with the white floor beside it; now a darker steel).

Not checked or not done:

- Changing the graphics level redraws the mechanisms but not the track, so the supports' and fixed parts' kit materials stay as they were made: the finish pole's chrome keeps reflecting the room after a change from Simple to Nice until the run is rebuilt. Fixed in H.
- The disasters' fallen posts are still the old thin white sticks (`disasters3d.ts` has its own post shape; not changed here). Done in I.
- The pile-up's pen gate (`penGateView`, which the dominoes share) is not redrawn: it is shared with the pile-up. Done in H.
- Nothing ran on an iPad. The cost rules were followed (no new see-through surfaces, less see-through area, no clearcoat outside `paint()`), but the cost on an iPad is not measured.

### H. Toy redraws, second batch (2026-12-17)

The same job and rules as G, for the next unclaimed pieces, in the order asked. Drawing only: nothing in `src/core` changed, every animation keeps its pivot and timing, see-through parts keep their render order, no see-through surface was added or grown, and three got smaller (the floors below). Numbers are per piece in a `start long <id> long` run, counted the same way as G (meshes drawn in the main pass, an instanced mesh once, its triangles times its instances), the mechanism's view and the piece's fixed parts together. Pictures in `/mnt/project-files/looks/`, `toy-<piece>-{before,after}-{wide,close,anim}-{simple,nice}.png` (anim at Nice only), and the sheet `toy-batch2-before-after.jpg`. Befores were taken from a checkout of main at the same time.

| Piece | Draws before / after | Triangles before / after | What changed |
|---|---|---|---|
| Lazy Susan (`susanView`, fence, tray, feeder floor) | 52 / 40 | 19,628 / 25,036 | Turned wood table whose top is a shallow cone 0.01 under the pockets' leaning floors (the old flat top stood 0.03 above them at the edge, and its rim stood up where marbles roll off), a painted band round the edge below the floor, the eight dividers one shape in glossy paint with rounded edges (0.05 thick and no taller than their physics boxes), a turned hub, a porcelain bowl with a rolled rim, grapes and bananas one shape each (the fruit itself, by the leftovers thread, is otherwise unchanged), a turned pedestal on a painted foot. Fence still clear (marbles ride behind it), lighter, with a rail on top outside it where the fence is. |
| Plinko (`pegsView`, board, wedges) | 12 / 6 | 602 / 2,012 | Pegs turned with a rounded top, no wider than the physics pegs, a color per row, one instanced shape (were nine). Board: see "boards and trays" below. Wedges glossy yellow plastic, flat faces. |
| Pile-up and the pen gate (`penGateView`, `pileupView`, board) | 16 / 14 | 934 / 3,996 | The gate a white board with rounded edges banded in red (two shapes, were eight boxes), inside the old board's size; painted posts with chrome caps (two shapes); the pile-up's post, a rounded lamp housing with hoods. The dominoes share the gate and the board: dominoes now 27 draws and 16,568 triangles (were 29 and 14,232 after G). |
| Twister (`tornadoView`) | 25 / 17 at rest, 40 / 21 blowing | 3,012 / 3,844 at rest, 3,192 / 5,628 blowing | Cloud one puffy shape (was eight); leaves glossy plastic and splinters wood, one instanced shape each, moved with exactly the old numbers; a rounded toy cow (patches, ears, horns, pink muzzle, tail) in four shapes (was twelve boxes). The funnel bands are unchanged. |
| Rings round tube track (lifts' hoops; view.ts) | 1 / 1 for all rings | 448 / 392 a ring | A glossy plastic collar with rounded edges in the piece's color, from just outside the marbles' room (R + 0.06) to outside the tube wall. |
| Gumball (tray, feeder floor) | 22 / 24 | 8,190 / 9,206 | Feeder floor opaque cream plastic; tray as below, rails on its long sides only. |
| Trebuchet (funnel, feeder floor) | 38 / 40 | 15,681 / 18,497 | Funnel cone opaque glossy (a target bowl under the striped rim), its throat still clear; feeder floor opaque. |
| Rocky road (board) | 4 / 6 | 10,364 / 11,196 | The narrowing's floor opaque, in a sand color that goes with the cobbles; clear walls with rails. |

**Boards and trays** (`sheetLook` in fixed3d.ts): the triangles facing up or down more than sideways are the floor: opaque glossy plastic with a thickness, in the paint, or a soft tint of the track's color when the player chose none. The rest are the walls: clear and lighter (as the start pen's), smooth, carrying the floor and a round rail in the track's color along each top edge, outside the wall. A board's back wall gets no rail (the track comes in over it), nor do a tray's front walls (either side of the track going on). The walls stay the returned mesh, so the see-through ordering and taps work as before; a disaster's toppling copy shows only the walls (as with the tub). Pieces' extras are matched by id, index and vertex count, so a change to their shapes in core falls back to the old sheet rather than drawing wrong.

**Graphics level and the track** (G's gap, fixed): `relook(material)` in looks.ts gives the kit's material of the same kind and color for the current level; `View.setQuality` passes every track mesh through it. Checked in the page: with an environment set (`setEnv`), going from Simple to Nice swaps the finish pole's chrome for one reflecting that environment; on main it kept reflecting the room.

Test scenes (headless, SwiftShader, Nice, ratio 1; draws and triangles a frame, shadow pass included): Small 84 and 153k before, 83 and 154k after; Medium 963 and 419k before, 930 and 435k after; Large 323 and 977k before, 324 and 965k after. The run, save, camera and skin come back afterward as before.

Judgment calls:

- **Floors made opaque**: plinko's, the pile-up's, the dominoes' and the rocky road's boards, the Susan's and gumball's trays, the feeder floors of those three pieces, and the trebuchet's funnel cone. Marbles lie on these or roll inside them, seen from above; before they were 55% opaque tinted sheets. A marble on track passing under one of them is now hidden from above (before it was dimmed). The funnel's outside now hides marbles inside it from a low side view, as the toilet bowl does. Walls stayed clear everywhere.
- **The twister's cloud stays a little see-through**: the spiral's top, where marbles leave it, runs into it.
- **Fruit**: the leftovers thread drew it recently; only grapes and bananas were merged (same shapes), and the bowl redrawn.

Not done or not checked: the dropped pen gate now hides below the opaque board floor (before it showed through it): intended. The lanes piece's board (`lanes`) and railway or coaster trays are not redrawn. Done in I. Nothing ran on an iPad.

### I. Toy redraws, batch 3 (2026-12-18)

The same job and rules as G and H: the railway's and the coaster's fixed parts, the split lanes' board, the twister's funnel bands, and two small leftovers in the disasters' drawing. Drawing only: nothing in `src/core` changed, no shape marbles touch moved or grew, every animated part keeps its pivot, see-through parts keep their render order. Numbers counted as in H (meshes drawn in the main pass, an instanced mesh once, triangles times instances), in `start long station rail rail-l rail station-end long finish`, `start long coaster cst-track cst-lift cst-drop cst-l cst-loop cst-track cst-end long finish` and `start long lanes long finish`; "piece" is the piece's drawn meshes from `meshesOf` (its stretch of track included) and what rides on them. Pictures in `/mnt/project-files/looks/`: the sheet `toy-batch3-before-after.jpg` (Nice, before on top), and `toy3-<view>.png` after (`rail-wide`, `rail-st`, `rail-end`, `rail-end2` from the far side, `cst-wide`, `cst-st`, `cst-end`, `lanes`, `tw`, `disaster-copy`). Befores were taken from this branch before any edit.

| Piece | Draws before / after | Triangles before / after | What changed |
|---|---|---|---|
| Railway lines (`rails3d.ts`, both stations, all piers) | 50 / 25 | 9,712 / 23,056 | Stations: rounded blocks in glossy plastic (cream deck, platform with a yellow safety edge, red house with cream trim and window frames, a blue bevelled roof, green door, canopy and posts, a clock with a cream rim), merged into one shape per color and kept, built once per end (each station was about 22 meshes, now 9). Piers (line and station ones, which were separate meshes and are now in the one instanced set): cream posts with rounded upright edges, a green cap and foot inside each pier's length. Ties varnished wood (plain boxes: there are hundreds), rails the kit's steel. Ballast unchanged. |
| Railway station's chute (`station`, fixed parts) | 4 / 5 | 308 / 2,164 | The clear tube lighter and smooth, with a collar in the track's color round its bottom and an open-ended one round its top (the tube is open at the back there), both outside the tube and within its height. Guide plates unchanged. |
| Railway end station's tray (`station-end`) | 2 / 4 | 738 / 3,349 | As H's trays: opaque glossy floor with a thickness, walls clear and lighter, rails on the long sides; none on the back wall, over which the tipping cars' edges pass. |
| Coaster lines (`coaster3d.ts`) | 6 / 6 | 38,280 / 39,072 | The merged supports, catwalks and platforms glossier (roughness 0.32, was 0.6). Platform legs and roof posts in the station's color (red at the Coaster station, blue at the End), the deck's lower edge banded in it (within the old deck's thickness), a footing under every platform leg and every lattice leg. The lattice stays white; the cars, rails and sign are unchanged. |
| Coaster station's chute (`coaster`) | 4 / 5 | 512 / 2,368 | As the railway's chute. |
| Coaster End station's tray and screen (`cst-end`) | 3 / 6 | 672 / 3,198 | The tray as the railway's; the clear screen along its far side lighter, with a rail along its top on the outside. |
| Split lanes (`lanes`) | 4 / 6 | 748 / 2,104 | The board as H's boards: opaque floor (both lanes and the shared stretches), walls clear with rails; no rail on the step off the slow lane (marbles drop off it) or the back wall (the track comes in over it). Divider and ribs glossy orange plastic with flat faces. The cover unchanged. |
| Twister funnel (`tornadoView`) | 14 / 14 | same | The 14 bands alternate pale and slate (were all one gray), a little glossier, and share two materials (were 14; the see-through amount is set on the two). |

Whole scenes (Nice, the same cameras, everything drawn): railway 400 draws and 151k triangles before, 358 and 186k after (the trains are most of the rest and were not touched); coaster 141 and 220k before, 146 and 228k after; lanes 80 and 125k before, 84 and 127k after.

Disasters (`disasters3d.ts`; the disasters thread is finished and nothing in PARALLEL.md claims the file): the fallen support posts are the drawn posts' size (radius 0.08, was 0.06) in the kit's cream plastic (no foot or collar; they are a stick as before). A toppling copy of a piece now carries the children of each drawn mesh (a toy floor, rails, lip, flag), sharing their shapes and materials: the finish tub falls with its floor and flag (picture `toy3-disaster-copy.png`). And a fix found on the way: a wildfire chars a burning piece by darkening its meshes' materials, which for the kit's shared materials darkened every piece using them; such a mesh now gets its own copy to char.

Kit plumbing: `View.drawLines` no longer disposes the kit's kept shapes when it redraws the lines after a disaster (it disposed every geometry). The lines' kit materials are swapped at a change of level by `setQuality`'s pass over the track, as the other fixed parts are.

Judgment calls:

- **The end stations' tray floors and the lanes' floor are now opaque** (were 55% white sheets). Marbles lie on them, seen from above. On the coaster End station the white lattice bents under the track stand inside the tray's area, as they did before; with the floor opaque they now read as standing in the tray. They are drawn by `supports()` wherever `postBlocked` (core) lets them; not changed.
- **Chutes stay clear** (marbles fall through them into the cars); only the collars are added.
- **The coaster's lattice stays white** (that is how real wooden-look coasters read, and it is one merged mesh); only gloss and footings.
- **The railway's ballast keeps its own matte material**, and the trains (engines, wagons, gate, door, steam) are not redrawn: they are a mechanism's view, not fixed parts, and are a large share of the railway's draw calls (each engine is about 30 meshes). A good next job.
- The twister's bands stay see-through and separate (each turns at its own speed).

Not done or not checked: Simple and Nice pictures were looked at for all of the above; Best was not. Nothing ran on an iPad. The pier caps and feet add two instanced draws (and their shadow passes) to any run with a railway.

### J. Toy redraws, batch 4 (2026-12-18)

Two goals of equal weight: pieces that read as polished toys, and fewer draw calls (a base iPad is at its frame budget). Drawing only: nothing in `src/core` changed, no shape marbles touch or ride in moved or grew, every moving part keeps its pivot and update code (the wheel's buckets now get the same position and turn written into an instanced shape instead of a group), see-through parts keep render order 2. Pictures in `/mnt/project-files/looks/`: the sheet `toy-batch4-before-after.jpg` (Nice, before above after) and `toy4-<view>.png` after (`rail-anim` a train under way, `rail-side`, `rail-st`, `rail-close`, `wheel-wide`, `wheel-close`, `wheel-anim` turning with a race on, `hamster`; `rail-side-simple` and `wheel-close-simple` at Simple). Befores were taken from this branch before any edit.

What changed:

- **Trains** (`rails3d.ts`, `engine`, `wagon`). Everything on an engine or wagon moves together (the wheels do not turn), so each is one merged shape per material, made once and shared by every train (`SHAPES`). Engine: boiler, side tanks and cab in the livery as glossy paint with rounded edges; black running board, smokebox with a domed door, a flared chimney (still under 1.1, below the chute), cab roof, cylinders and hubs; red plastic wheels with rounded rims, buffer beams and cowcatcher; brass (tinted chrome) dome, boiler bands, whistle, door handle and lamp rim; clear-blue windows; steel rods; the lamp. Seven meshes (were 32); the brass, glass, rods and lamp cast no shadow. Wagon: the five planks in varnished wood (`wood()`, the tint lightened by 1.3 because the grain darkens it) with rounded edges inside the old boxes; plank lines, straps, frame and wheels one black shape. Two meshes (were 22). The loading gate and its housing are rounded kit shapes (same sizes, still two meshes, no shadow as before); the chute's door and the steam are unchanged.
- **Ferris wheel and hamster wheel** (`wheelView` in machines3d.ts; the hamster itself is not touched). The turning part is three shapes: painted rims with hub caps, cream plastic spokes, inner rings and bucket axles (and the hamster wheel's 48 rungs), and a chrome hub (was a dark cylinder). The four legs are one painted shape with turned feet. The eight buckets are two instanced shapes: an opaque one (floor, a rim round the top and corner posts, all inside the old walls) in each bucket's color, and the clear walls between them, tinted per bucket, render order 2, no shadows as before. Both set `frustumCulled = false` because they move. `View.setMachines` now calls `dispose()` on instanced meshes it clears (their per-instance buffers).

Draw calls and triangles a frame per machine (Nice, ratio 1, headless; a `start long <id> long finish` run, camera 45 from the run's middle; counted as `renderer.info` with the run's mechanism views shown minus hidden, so main pass and shadow pass together, less the start gate's 17 draws and 6,732 triangles). Only the railway and the wheels changed; the rest is the list asked for, measured the same way:

| Machine | Draws before / after | Triangles before / after | Notes |
|---|---|---|---|
| Railway (`station rail rail-l rail station-end`, 2 trains) | 211 / 31 | 8,096 / 29,368 | trains, gate, door |
| Ferris wheel | 206 / 33 | 18,192 / 25,904 | with its feeder (about 20 draws) |
| Hamster wheel | 354 / 103 | 43,288 / 48,056 | the hamster itself is about 70 of what is left |
| Gondola (own thread) | 1,031 | 165k | not touched |
| Claw crane (own thread) | 898 | 197k | not touched |
| Drums (own thread) | 131 | 18k | not touched |
| Rocket (own thread) | 130 | 14k | not touched |
| Jack (own thread) | 112 | 18k | not touched |
| Bullfrog (own thread) | 95 | 39k | not touched |
| Trampoline (own thread) | 91 | 13k | not touched |
| Duck (own thread) | 80 | 44k | not touched |
| Trebuchet (G) | 69 | 31k | |
| Lazy Susan (H) | 68 | 46k | |
| Pinball (own thread) | 35 | 2k | |
| Coaster cars (`coaster` ... `cst-end`) | 45 | 22k | cars not redrawn |
| Dominoes (G) | 45 | 27k | |
| Gumball (G) | 42 | 15k | |
| Hole (own thread) | 34 | 5k | |
| Twister (H) | 33 | 5k | at rest |
| Toilet (G), pile-up (H) | 18 each | 9k, 6k | |
| Volcano (own thread) | 6 | 3k | |
| Plinko | 2 | 2k | |
| Well, rocky road, lanes, lift | 0 | 0 | drawn with the track |

Medium test scene (its ids built as a run in the page, flat ground, camera 70 from the middle, Nice, everything drawn): **854 draws and 421k triangles before, 767 and 430k after** (the mechanisms alone 599 before, 512 after; the Ferris wheel is the change). A railway scene: 434 draws and 219k triangles before, 254 and 241k after.

Judgment calls:

- **The wheel's buckets have opaque floors and colored rims** (they were all see-through with a line outline): a marble riding in one shows through the clear walls and from above, not from below. The outline lines are gone (rims and corner posts do that job).
- **The wheel's hub is chrome**, not dark blue-black.
- **The hamster wheel's structure is merged and glossier too** (it is the same code as the Ferris wheel). The hamster, its dust, streaks and sweat are exactly as the leftovers thread drew them.
- **Wagons are varnished wood with grain**, a shade redder than the flat brown before.

Not done or not checked: the remaining big counts are all pieces with their own threads (gondola and claw above all, then drums, rocket, jack, bullfrog, trampoline, duck); the redrawn trebuchet and Susan could still lose some draws by merging. Remaining unclaimed wins are small, so this batch stopped. The coaster's cars are not redrawn (45 draws). In a headless shot after stepping the physics, a wagon on the curve near the first station rides visibly above the rails; the same in the before picture, so not from this change (not looked into). Best was looked at once (railway); Simple for both pieces. Nothing ran on an iPad.

### K. Batch 5: gondola and claw crane draw calls (2026-12-18)

The two costliest pieces by far, drawing only (nothing in `src/core` changed; every moving part is placed each frame from the same machine numbers with the same pivots; see-through parts keep render order 2). Measured as in J: a `start long <id> long finish` run, Nice, ratio 1, headless, camera 45 from the run's middle, `renderer.info` with the piece's view shown minus hidden (main and shadow passes together, its feeder included).

| Piece | Draws before / after | Triangles before / after | Meshes before / after |
|---|---|---|---|
| Gondola | 1,031 / 43 | 164,672 / 164,672 | 603 (361 casting) / 24 (15), 7 of them instanced |
| Claw crane | 898 / 63 | 196,712 / 197,000 | 478 (416 casting) / 37 (22), 2 instanced |

About 19 of each after is the standard feeder (11 meshes, untouched). Simple counts the same (shadows are drawn there too). Whole scene at the shots' cameras: gondola about 1,170 draws before, 183 after; claw 1,025 before, 190 after.

**Why they were expensive.** Gondola: 16 cabins, each 25 separate meshes (belly, four window panes, six posts, stripe, roof, dome, door, two racks, eight skis), plus a grip and a hanger of six rods: 31 meshes a cabin, 496 in all, 21 a cabin casting shadows; the terminals, canopy, tower and ladder another 90 or so. Claw: the prize pile. About two dozen plush toys of about 20 spheres each, 14 eggs (3 meshes) and 10 small toys (2 to 5), every one its own mesh and nearly all casting shadows (455 meshes in the cabinet, 404 casting), each drawn twice.

**What was done.**

- `bake(root)` in looks.ts (and `dropBaked` to free what it replaced): static meshes under a group baked into one mesh per look. Materials that differ only in color share one material with the colors written into the shape (vertex colors on a copy, so the picture is the same); casting and non-casting meshes and render orders stay apart. Used for the claw's whole cabinet (cabinet, marquee, star, slots, prize door, ledge, button, rails, lid, and the prize pile: 455 meshes to 18) and the joystick (stick and knob, one), and for the gondola's terminals, canopy, tower, wheel trains, ladder and rope (about 90 meshes to 6).
- Gondola cabins (`cabinShapes`): one kept shape per material in the cabin's frame (paint: belly, corner posts, roof; white: middle posts, stripe, dome; dark: door, racks; glass: the four panes), each one InstancedMesh over all cabins, the cabin's paint as instance color. The skis one instanced shape (8 a cabin, colors per instance), the grips one, the hanger segments one (96). `update` writes each instance the matrix the old mesh got (same quaternion order, the same rod formula for the segments). The instanced parts share one bounding sphere round the rope's loop (so the gondola is still left out when off screen).
- Claw: the head and its cap one shape (the cap 0.08 above the head's middle, as before); the three fingers (shaft and hook) one instanced shape and the knuckles another, written from `cl.finger(k)` as the finger groups were. The 12 marquee lamps are 3 shapes: lamp k lights when `(k + step) % 3 === 0`, so lamps with the same k % 3 always light together; each lamp's color is in its vertices, and the material's glow is multiplied by that color (a one-line shader change), so color and glow are as before. The bridge, trolley and cable are unchanged.
- Kit materials (glossier): gondola housings, cross arm and canopy `paint`, cabins `paint` (instance colored), white parts `plastic`, rope, grips, door lines and racks `plastic(INK)`, steel `steel(0x9aa4b1)`, skis `plastic`; claw cabinet `paint`, marquee board `plastic`, rails, bridge and fingers `chrome()`, head, cap and knuckles brass (`chrome(0xffc94d)`), trolley and stick `plastic`. Plush, eggs, toys, snow and glass keep their own materials.

**Shadows.** None turned off. Added: the claw's cap and finger hooks now cast (they are in the same shape as the head and the shafts); inside the head's and fingers' own shadow, not visible.

**Looks and motion.** Before and after from the same cameras, at rest and mid-motion (a cabin carrying a marble up the climb, one tipping at the top, the claw carrying and the claw lowered and gripping), at the same tick of a deterministic race: the same apart from gloss. Visible differences: the claw's rails and bridge are mirror chrome (were flat grey), its head and knuckles brighter brass; the gondola's steel (tower, wheels, hangers) a lighter, shinier grey, most of all at Simple where it reflects the room. Pictures in `/mnt/project-files/looks/`: the sheet `toy-batch5-before-after.jpg` (before above after) and `toy5-gondola-{rest-wide,rest-close,anim-close,anim-wide,anim-tip,simple}.png`, `toy5-claw-{rest-wide,rest-close,anim-carry,anim-close,simple}.png`.

**Known gaps.** The instanced cabins are culled all together (any part of the loop in view draws all 16), where before each cabin was culled on its own; triangles drawn in a close-up of the gondola are a little higher (about 165k for the piece whenever any of it is in view). The claw's fingers and knuckles are never culled (frustumCulled off; tiny). Triangles were not reduced (the plush toys' spheres are most of the claw's). Best was not looked at. Nothing ran on an iPad.

### L. Batch 6: draw calls of the mid-sized pieces (2026-12-18)

Drawing only: nothing in `src/core` changed, nothing a marble touches or rides in moved or changed size, every moving part keeps its pivot, rotation order and timing (the update functions are unchanged apart from writing instance matrices from stand-in objects placed by the old code). Measured as in J and K: a `start long <id> long finish` run (the coaster: `start long coaster cst-track cst-lift cst-drop cst-l cst-loop cst-track cst-end long finish`), Nice, ratio 1, headless, camera 45 from the run's middle, `renderer.info` with the piece's view shown minus hidden (main and shadow passes, its feeder included). Simple counts the same.

| Piece | Draws before / after | Meshes before / after (casting) | What was merged |
|---|---|---|---|
| Feeder (shared, in about ten pieces) | 19 / 9 | 11 (8) / 5 (4) | drum one mesh per material (paint, cream stripe); the three glass panes one; rims and the chrome boss one |
| Drums | 131 / 44 | 90 (38) / 30 (13) | each drum or cymbal (shell, head, hoops, lugs) one mesh per material in its moving group; stands, kick drum, pedal, stool one per look |
| Rocket | 130 / 34 | 84 (62) / 21 (16) | pad and tower one per look; the rocket (body, stripes, fins, nose, porthole, ring, floor, glass band) one per look; the 16 smoke puffs two instanced shapes (beyond and before the flame's glow, sorted far to near each frame as the separate meshes were) |
| Jack-in-the-box | 112 / 31 | 71 (25) / 20 (9) | box, legs, trim, dots; crank; lid; hat walls, stripes, band, floor and brim; head with face and ruff |
| Hamster wheel | 103 / 62 | 60 (39) / 38 (22) | the hamster's torso and the still parts of its head one per look (limbs, ears, tongue, streaks, dust and sweat untouched) |
| Bullfrog | 95 / 22 | 56 (39) / 15 (7) | body, head, eyes, arms one per look (the mottled skin's own vertex colors kept); each hind leg; the jaw. Throat and pad as they were. Not restyled |
| Trampoline | 91 / 21 | 74 (12) / 13 (5) | frame, legs, shoes, pad, poles, net one per look; the 40 springs one mesh moved as their group (they all moved by the same amount) |
| Duck | 80 / 28 | 39 (27) / 14 (10) | body, head, bill, eyes, wings; the bucket's five clear sides one mesh and its edges one set of lines; the two feet one instanced shape; bath water, foam, rims |
| Trebuchet | 69 / 31 | 35 (31) / 16 (14) | still frame (oak and dark wood one mesh, colors in vertices), arm, counterweight, the striped rim (red and white one) |
| Lazy Susan | 68 / 30 | 34 (31) / 15 (14) | the turning table with its fruit one per look; the pedestal |
| Coaster cars | 45 / 28 | 31 (18) / 17 (11) | instanced: both frames, the four wheel sets, the four links (a hidden link shrunk to nothing), both clear screens, the four lap bars' pads and plates |
| Dominoes | 45 / 25 | 23 (21) / 13 (11) | deck, rails, legs, cup and rod; flap frame; flap; the pen gate's board (white and red one, shared with the pile-up) |
| Gumball | 42 / 14 | 31 (28) / 17 (14) | lid, finial, collar, body, plinth, feet, plate, screws, slot, hatch one per look; the dial one (the hand, sleeve and coin untouched) |

Triangles are unchanged (the coaster about 130 more: hidden links drawn at zero size). Medium test scene (its ids built as a run, camera 70 from the middle, Nice, everything drawn): **766 draws and 494k triangles before, 453 and 494k after** (the mechanisms alone 512 before, 199 after).

**How.** `bakeInto(root, parts)` in looks.ts: `bake()` for meshes at any depth under a root that do not move relative to it, baked into the root's own frame (for a rigid moving part, its children; for a piece's still parts, a list). `bake` now keeps a shape's own vertex colors (the frog's and the fruit's mottled skins) and multiplies in the material's color when colors are merged; a copy of the kit's chrome or steel made for merged colors follows the environment like the kit's own. Nothing old is disposed (it was never drawn).

**Looks and motion.** Before and after from the same cameras at the same tick of a seeded race, at rest and mid-motion (drum just hit, rocket lifting off in its smoke, jack popped, frog spitting and hopping, trampoline bouncing a marble and throwing, duck out and wobbling, coaster under way and tipping, trebuchet throwing, Susan turning, dominoes falling, hamster running): pixel differences under 0.06% of the picture above a level of 24 in all but the duck (0.03%), mostly single-pixel edges and the order in which see-through parts overlap (the feeder's glass over a glass marble, the coaster's clear plates). Known differences: the feeder's chrome boss no longer turns with the drum (it is round about the axis; only its faint faceted reflection would show it); the rocket's smoke is sorted per frame from the camera at the last picture. Shadows: none turned off, none added.

**Checked.** Picking selects each changed piece; a meteor on the drums (machines rebuilt after the break) and an earthquake under the frog draw their pieces' falling copies; Simple builds and counts the same with no errors; `tsc`, build, and the drums, mechanisms, throwers, coaster, coaster looks, hold and pen tests. Pictures: `/mnt/project-files/looks/toy-batch6-before-after.jpg` (before above after). Not checked: Best; an iPad. Left: the hamster's limbs, ears and effects (about 30 draws; the effects each fade on their own), the gumball's glove (four fingers, shown only during a coin), the rocket's three lamps.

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
- Redraw more pieces with the kit, one thread per piece (claw, hamster, bullfrog, wishing well, volcano, trampoline, drums, gondola, jack and pinball belong to other threads). Done so far: gumball, feeder, supports, toilet, start, finish, trebuchet, dominoes (G above); lazy Susan, plinko, pile-up and pen gate, twister, tube rings, and the trays, boards and feeder floors of unclaimed pieces (H); railway and coaster stations, chutes, trays and piers, split lanes, the twister's funnel (I); the trains, the Ferris and hamster wheels' structure (J). The biggest remaining draw counts are the gondola and claw crane (each about 900 to 1,000 a frame), both with their own threads.
- Draw calls in mechanisms: merging repeated parts would help the Medium scene most.

## Tools

- `tools/dev/shots/looks_shot.cjs`: one view at several levels, and `variants` to try other light numbers without changing code (`View.LIGHT`).
- `tools/dev/shots/test_scenes.cjs <level> [pixel ratio]`: plays the test scenes headless, prints the result text, and checks the player's run, save and camera come back. `SOUND=1 MUSIC=land` plays with sound and the default music; `LONGTASKS=1` lists the page's long tasks; `OUTLIERS=1` lists frames far longer than their neighbours.
