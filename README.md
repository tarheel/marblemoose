# marblemoose

A 3D marble run toy for the browser. Trace a line on the board and it becomes a raised, banked track. Press GO to drop marbles, and switch between Earth, Moon, and Jupiter gravity.

Status: first prototype. Not yet tested on an iPad.

## Run

It is one self-contained file. Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
```

The only outside dependencies are three.js r128 from cdnjs and two Google Fonts, so the first load needs a connection.

## Test

The physics lives in its own `<script id="physics">` block with no rendering in it, so it runs headless:

```sh
node test/physics.test.js
```

The test builds a spiral, a hairpin zigzag, and 60 random scribbles, drops marbles under all three gravities, and checks that every marble reaches the end of its track with no NaNs and no gained energy.

## How it works

- **Track:** the traced line is smoothed until no turn is tighter than about one track width, then given a constant downhill slope. The track is a cut-open pipe swept along that path.
- **Collision:** worked out from the pipe's exact shape, not from triangles, so there are no seams for a marble to snag on.
- **Banking:** curves lean like a bobsled run. The lean that keeps a marble centered depends only on how far it has dropped, so one lean suits every gravity.
- **Slosh damping:** side-to-side swing across the trough is damped so marbles settle on the wall of a curve.

## Known limits

- Where tracks cross at similar heights, marbles pass through the other track.
- Support posts are decoration, not obstacles.
- No sound.
- Tracks are saved in `localStorage` on the device only.
