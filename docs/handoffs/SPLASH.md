# Splash screen, name and logo

Project thread "Add splash screen and logo", branch `claude/project-thread-hnnadk`.

## Name, logo and guide
The owner (2026-12-18) chose a robot guide whose head is a marble that looks like the Earth (his pick "A2"), Marblebot;
the game is Marblebot 3000 (his choice, 2026-12-18); the game's world is the robot's home planet. All of it is drawn in `src/brand.ts`: `GAME_NAME`,
`logoSvg()` (Marblebot waving beside the name), `botSvg()`, and `botFaceSvg()`, which challenge mode's guide uses
(`botFace` in guide.ts). Each call makes a fresh copy with its own gradient ids, since several show at once.

## Splash screen (`src/splash.ts`, `src/splash.css`)
Shows each time the game opens, from the first line of `boot()`, so it covers the loading; its buttons say "Loading…"
until the game is ready. Logo, three lines (pieces at the bottom build, GO drops marbles, tap a piece to change it),
**Show me how** and **Play**. Its first tap also unlocks sound. The **?** button beside the gear brings it back.

**Show me how** opens the tutorial (`openTutorial` in challengePanel.ts, since 2026-12-21; see CHALLENGE.md, last section).
The logo's Marblebot is a picture of the 3D robot. An earlier stand-alone tutorial (`src/tutorial.ts`, commit 13b0ac3, never merged) was handed to that stream.

Shared-file changes: main.ts (the splash at the top of boot, two lines at the end), index.html (the ? button).

## Marblebot in the world (`src/bot3d.ts`)
A 3D toy Marblebot 3000 stands on the ground beside the start (owner asked for "a more realistic-looking version"
after the splash). Its head is a glass marble with the Earth inside: NASA's Blue Marble (public domain, from Wikimedia
Commons "Whole world - land and oceans 12000.jpg", 1280 px thumbnail, oceans brightened) at `public/bot/earth.jpg`
(85 KB), turning slowly behind a face on the glass. It picks the side of the start with the most room from low track,
hides the scenery props where it stands, turns to face the camera, sways, waves now and then, and cheers (arms up, hops)
when a race is won. Drawing only. Hooks in main.ts: create and add to the scene, `standBot()` in `rebuilt`,
`bot.update` before `view.render`, `bot.cheer()` with the winner's fanfare; `bot` in the dev-only `window.marblemoose`.

Third look (owner's notes, 2026-12-18): the whole head is the Earth, see-through; the face is a glowing screen inside the
globe drawn on a small canvas (`FaceScreen`): eyes blink, turn happy when cheering, and the mouth moves while talking.
`bot.talk(secs)` makes it talk; the voice (voice.ts) calls it as each spoken line starts (`talker.onTalk` in main.ts), so the mouth moves only when Marblebot really speaks.
