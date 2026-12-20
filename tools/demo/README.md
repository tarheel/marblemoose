# Watch mode's library

Watch mode (src/demo.ts, src/core/demo.ts) shows runs from `src/demoRuns.json`. They are made here, offline:

    # candidates: random runs on random lands and sceneries, each raced three times with ten marbles at its scenery's
    # gravity (about 7 s each on one core; run several at once with different seeds)
    DEMO_SEED=100 DEMO_RUNS=70 npx vitest run --config tools/demo/vitest.config.ts make
    # the library: the best clean ones, no two alike, no land more than a third
    DEMO_KEEP=60 npx vitest run --config tools/demo/vitest.config.ts pick

A candidate is kept only if all three races are clean (all ten home, none off the track, none stuck), the winner
takes at least 15 s and the last marble at most 110 s. Score: different thrills, toys and lifts (x2), lead changes,
a close finish, a tunnel, a railway or coaster line; less for a long race. Builder: 8 to 14 pieces, at most four toys
and lifts (they let marbles through one at a time and string a race out), no piece twice except plain track, a lift
likely when the track runs low, now and then a railway or coaster line, at most two tunnels.

After a rule change, test/demo.test.ts checks each run still builds whole; if one no longer does, remake the library.

## Seen while making the first library (2026-12-20)

Of 289 candidates, 218 were clean. Four had a race where no marble got further for 40 s (left for the chaos runs to
look at; none is in the library):
- summit/3, Jupiter scenery, start 18: start hamster spiral-l hole drop duck gondola wave lanes camelback helix-l uturn-l chute finish
- hills/224468, Jupiter, start 26: start hamster rocket jack lift wave rough spiral-r lanes finish
- hills/0, Snow, start 26: start drums wave well lanes volcano gumball straight tornado finish
- canyon/9, Meadow, start 18: start wave gondola rocket hole drums camelback uturn-l helix-r rough trebuchet wheel helix-l lift finish

The Moon is left out of the sceneries: at its gravity long random runs left marbles behind too often.
