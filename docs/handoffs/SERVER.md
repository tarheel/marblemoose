# Handoff: server and gallery

For a separate session. Read README.md, docs/HANDOFF.md (how the owner wants work done) and docs/PARALLEL.md first. The server lives in its own repo; the game's client side of it goes on branch `stream/gallery` here. Write progress at the end of this file.

## What the owner wants (2026-12-16)

- A social side to the game: share your creations with the world; other people try them and +1 them. It also gives a more reliable way to save work than the browser's local storage.
- None of it may block anyone from building and playing. Sign-in is only for sharing, voting and cloud saves.
- No free text anywhere a stranger can see it.
  - Usernames are chosen from word lists (for example an adjective, an animal and two digits, with a reroll).
  - Each shared run is named by a sequence of three words, each chosen from a long list: not overwhelming, but enough that finding a unique name is quick. About 60 words a slot gives about 216,000 names. The server refuses a name already taken.
- Sign-in: little kids cannot do sign-in themselves. A parent signs in and creates one or more child profiles. He would like both Google sign-in and email with password; starting with Google alone is fine if that is easiest. After that the device stays linked, so a child picks a profile and never types a credential.

## Stack and hosting (agreed)

- Django, Postgres, and Strawberry GraphQL, matching his work stack. Any admin or web UI on the server side in React if needed; the game itself stays the static site in this repo.
- He has other apps coming to the same platform, including two old Java/JSP sites to rewrite in Django, Postgres and React. He wants one hosting approach for all of them, with each app in its own GitHub repo.
- Agreed shape: one repo, one Django project and one Cloud Run service per app, each with a minimum of one instance so nobody waits on a cold start; one shared Cloud SQL Postgres instance with a database per app; a small shared template (Dockerfile, settings pattern, GitHub Actions deploy) copied into each repo. Not expecting heavy traffic on any of them.
- Prices found 2026-12-16 (check again before quoting): Cloud Run idle time on a minimum instance is listed at $0.0000025 per vCPU-second and per GiB-second under request-based billing, which works out to roughly $10 a month for a warm 1 vCPU, 512 MB instance; Google's pricing examples list a shared-core Postgres test instance with 10 GB at $9.37 a month in us-central1.

## Needed from the owner before code can deploy

- A Google Cloud project with billing; its ID and region.
- A repo for the server (sessions cannot create repos). Suggested name: `marblemoose-server`.
- A Google OAuth client for sign-in, once the service has a URL.
- Whether the game should move to a custom domain (cookies and CORS are simpler when the game and the API share a site).

## Design questions this session should settle in a written design first

He prefers a written design agreed before code for anything this size. Cover at least:

- Data model: parent account, child profile, build (the run as saved today: see `src/save.ts`, key `marblemoose.v2`: piece ids, colors, marble count; plus later the terrain map id and seed), name, published flag, +1s (one per profile per build), play counts, created and updated times.
- The save format's future: pieces get added and occasionally reshaped, so a shared build can stop fitting (the rules may refuse a piece that used to fit). Store the game version with each build and decide what the gallery does with one that no longer builds (the game already truncates a run at the first piece the rules refuse).
- API (Strawberry): sign in; list, create and switch child profiles; save, load, list and delete my builds; publish and unpublish; browse the gallery (newest, most +1s, random); +1 and undo; report a build.
- What a parent sees and controls: profiles, what each has published, delete a profile and its data.
- Abuse: rate limits; one +1 per profile; a hidden flag the owner can set in Django admin. With no free text, the content of a build is only pieces, so the risk is low but not zero (shapes drawn with track).
- Privacy: the parent account holds an email (from Google); child profiles hold no personal information. Children's privacy law (COPPA in the United States) may apply to a game aimed at young children once it is public. This needs the owner's attention before a public launch; say so plainly and do not give legal advice.
- Client: a Gallery screen and a Share flow in the game; cloud saves merged with local ones (local stays the default and works offline); the settings panel has sections ready for an account section.
- Tests and deploy: pytest for the API; GitHub Actions builds the image and deploys to Cloud Run on `main`; migrations run as a release step.
- The template: what gets copied into the next app's repo, and how.

## Not decided

- Email and password sign-in in the first version, or Google only.
- Word lists for usernames and build names (write them; keep them friendly and impossible to combine into anything rude; have the owner skim them).
- Whether the gallery shows a picture of each build (a thumbnail rendered in the browser when publishing would need image upload and storage) or a live preview.

## Progress



- 2026-12-17: stream claimed by the project thread "Build the gallery and server". Design written for the owner to approve: [SERVER-DESIGN.md](SERVER-DESIGN.md), word lists in [server/gallery/words.json](../../server/gallery/words.json). Waiting on the owner for the design, a Google Cloud project and region, and the server repo. No code yet.
- 2026-12-16 (owner's evening): design approved with answers (section 0 of the design). The server is in `server/` in this repo (owner's choice: monorepo), with its own workflow (`.github/workflows/server.yml`) that runs only on server changes; the game's workflow now skips server-only pushes. Server built: models, the whole API in the design, admin, 39 pytest tests against Postgres, Dockerfile. Not deployed: waiting on the Google Cloud project ID. Next: the game's side (account, cloud saves, share, gallery).
- 2026-12-17: setup scripts (`server/infra/shared.sh`, `bootstrap.sh`, for Cloud Shell) and the Cloud Run deploy job (in `server.yml`, waits on the project number). Game side built in `src/cloud/`: Players section in Settings with the grown-ups gate and screen, cloud saves (union by device-made id, queued deletes), Share with three word columns, Gallery with top-down drawings, visiting a shared run (+1, Make it mine, Back; own run set aside, also in storage), `?build=<id>` links, plays counted at the first GO. Hooks in main.ts are a few lines; `save.ts` gained optional cloud fields on slots and `patchSlot`. Off until `src/cloud/config.ts` has the server's address. Checked end to end in headless Chrome against a local server with two families (save, upload, share, gallery, visit, +1, own-family +1 refused, Back restores the run, grown-ups screen and gate). Not checked: Google's sign-in button (needs the OAuth client), anything on an iPad.
- 2026-12-18: parent corner (package H of the owner's beta-test review), in `src/parent/`. The last section of Settings opens a grown-ups page behind the multiplication question: what the game keeps (said plainly, including that fonts load from Google), All sound and Music switches that mirror the Settings switches by id, a play timer (Off, 15 to 60 minutes; counts only while the page is visible; after the race in progress it covers the game until a grown-up answers the question, then offers 15 more minutes or timer off; kept in `marblemoose.timer` so a reload neither resets nor lifts it; owner chose the lock over a reminder), what strangers can see in the gallery plus a switch to hide the Gallery button on the device (`marblemoose.parent`), the account (sign-in and the players-and-devices screen moved here from the Players section, which now only switches player), and an Add to Home Screen tip. Owner's request the same day (all sound off disables the music controls) was built on main by another stream (`soundOff` in main.ts); the grown-ups page's Music switch follows it. Checked in headless Chrome against a local server; not on an iPad.
- 2026-12-24: owner asked to gate the parent corner behind a URL parameter for now. It shows only with `?grownups` (or `?debug`), `src/parent/flag.ts`; without it no section, no play timer and no gallery switch take effect, and sign-in plus the grown-ups account screen are back in Settings, Players.
- 2026-12-24: owner approved gating the whole online side behind `?online` (also on with `?grownups`, `?debug`, or a `?build=<id>` link). Without it `startCloud` returns null: no Players section, no sign-in, no Gallery button, no uploads; saves on the device work as before. `onlineOn()` in `src/cloud/config.ts`.
- 2026-12-25 (built 2026-12-21, merged with the owner's OK while the online side is hidden): `Profile.progress` (migration gallery 0002) and `saveProgress(profileId, progress)`: a player's challenge stars, prizes and marble lineup, merged server-side (gallery/progress.py) and returned only to the family. Game side src/cloud/progress.ts. Built by the marbles thread; see docs/handoffs/MARBLES.md.
