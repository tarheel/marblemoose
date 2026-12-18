# Splash screen, name and logo

Project thread "Add splash screen and logo", branch `claude/project-thread-hnnadk`.

## Name, logo and guide: being chosen
The owner (2026-12-18) chose a robot guide whose head is a giant marble, Marblebot, likely also the game's name, and
said the game's world is the robot's home planet. He asked for head "A" with a Planet Earth design; two versions (Earth
inside a glass marble, or the whole marble as Earth) are with him, with "Marblebot" or "Marblebot 3000". Until he picks,
the name and logo are placeholders in one file, `src/brand.ts` (`GAME_NAME`, `logoSvg()`). Challenge mode's guide
face is a stand-in in `src/guide.ts` (`BOT_FACE`); swap the final drawing in there too.

## Splash screen (`src/splash.ts`, `src/splash.css`)
Shows each time the game opens, from the first line of `boot()`, so it covers the loading; its buttons say "Loading…"
until the game is ready. Logo, three lines (pieces at the bottom build, GO drops marbles, tap a piece to change it),
**Show me how** and **Play**. Its first tap also unlocks sound. The **?** button beside the gear brings it back.

**Show me how** calls `openChallengeLevel(1)` (challengePanel.ts): challenge mode's chapter 1 is the tutorial, guided by
Marblebot. An earlier stand-alone tutorial (`src/tutorial.ts`, commit 13b0ac3, never merged) was handed to that stream.

Shared-file changes: main.ts (the splash at the top of boot, two lines at the end), index.html (the ? button).
