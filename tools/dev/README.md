# Development helpers

Scripts agents wrote while building and checking the game. They are kept as working examples, not as polished tools: read one before using it, and expect to adapt paths (most write to /tmp).

- `shots/`: headless-Chrome scripts (Python, Playwright) that load a saved run into the game, step its clock by hand, set the camera and save a picture or render sound offline. They need the dev server: `npx vite --port 5199`. Software rendering is slow, so render few frames.
- `checks/`: throwaway vitest files for wide checks (hundreds of random races through a piece or a coaster line, counting lost, stranded and left-aboard marbles). Copy one into `test/` to run it, and remove it afterward: they are too slow for the normal suite. Vitest swallows `console.log`, so they log with `fs.appendFileSync` to a file.
