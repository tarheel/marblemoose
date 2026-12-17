# Design: server and gallery

Written 2026-12-17 for the owner to approve before any code. The brief is [SERVER.md](SERVER.md). The word lists are in [server/gallery/words.json](../../server/gallery/words.json).

Everything here is **(proposed)** until approved. Statements about today's code are facts, checked against the repo on this date. **(speculation)** marks things believed but not checked. Section 15 lists what was not verified.

## 0. The owner's answers (2026-12-16)

Approved, with these answers to section 17 and the asks in SERVER.md:

- **Monorepo.** The server lives in `server/` in this repo, not in a repo of its own. Server CI runs only on changes under `server/`; the game's workflow ignores them. Wherever this document says "the server repo", read `server/`. The template (section 13) is extracted from `server/` when the next app starts.
- Stay on `tarheel.github.io` with bearer tokens. No custom domain for now.
- Google sign-in only in the first version.
- COPPA: the owner will look at it later. Invite-only sign-in until then.
- Rocket, Pink and the other words left out stay out.
- The multiplication gate is enough for the Grown-ups screen.
- Region us-central1. The Google Cloud project exists with billing on; its ID is still to come.

## 1. Decisions to approve

| Topic | Recommendation |
|---|---|
| Where the game lives | Stay on `tarheel.github.io`. The API is a separate origin, reached with a bearer token and CORS. No cookies. |
| Sign-in | Google only in the first version. The model leaves room for email and password. |
| Device link | A long-lived device token, made at parent sign-in, kept in the browser, revocable by the parent. |
| Cloud builds | Never edited after saving. That matches local slots today and removes sync conflicts. |
| Published builds | Frozen. A build is named only when published. |
| Gallery pictures | A top-down line drawing made in the browser from the build's data. No image upload. |
| A build that no longer fits | Shown truncated, with a note. Never deleted by the server. |
| Word lists | One copy, in the server repo, served by the API. Append-only. |
| Parent screens | In the game, plain DOM like the other sheets. No React needed yet. The owner uses Django admin. |

## 2. Data model

One Django project with two apps: `accounts` (reusable, see section 13) and `gallery`.

| Model | Fields | Notes |
|---|---|---|
| `User` (the parent; custom user model) | `email` unique, `google_sub` unique nullable, `is_active`, `is_staff`, `date_joined`, `last_seen_at` | No name or picture is stored. `google_sub` is Google's ID for the account; nullable so email and password can be added later. |
| `Device` | `user`, `token_hash` unique, `kind`, `created_at`, `last_used_at`, `revoked_at` | `token_hash` is SHA-256 of the device token. `kind` is one of a fixed set (iPad, iPhone, Mac, Windows, Android, Other), worked out by the server. |
| `Profile` (a child) | `parent`, `username` unique, `can_publish`, `created_at` | At most 6 per parent. Nothing else: no age, name or birthday. |
| `Build` | `id` UUID, `profile`, `client_id` UUID, `data` JSON, `format` int, `game_version`, `piece_count`, `name` unique nullable, `published`, `published_at`, `hidden`, `hidden_note`, `plus_count`, `play_count`, `report_count`, `fits` nullable, `checked_version` nullable, `created_at`, `updated_at` | Unique on (`profile`, `client_id`). At most 100 per profile, 30 of them published. |
| `PlusOne` | `profile`, `build`, `created_at` | Unique on (`profile`, `build`). Not allowed on a build from the same family. |
| `Report` | `build`, `profile` nullable, `reason` (RUDE, BROKEN, OTHER), `created_at`, `resolved` | Unique on (`build`, `profile`). No free text. |

- `data` is exactly today's `SavedRun` from `src/save.ts`: `ids`, `colors`, `world`, `count`. Terrain adds optional `terrain: { map, seed }` later.
- Deleting a profile or a parent deletes everything under it (builds, +1s given, reports), for real, and recounts the `plus_count` of builds that lose a +1.
- `hidden_note` is typed by the owner in admin and shown to nobody else.

## 3. Save format and builds that stop fitting

Facts today: saves are format 2 (`marblemoose.v2`). `new Run(ids)` appends pieces in order and stops at the first one the rules refuse, so an old build loads as a shorter run. `src/core/run.ts` has no physics-engine import, so it can run in Node.

- **The server does not know the rules or the piece list.** It checks shape only: `ids` is 1 to 500 short lowercase slugs, `colors` is the same length (each null or a color number), `world` is a slug, `count` is 1 to 10, the whole thing is under 64 KB. Adding a piece never needs a server deploy.
- **Two version fields per build.** `format` is the save format number (2). `game_version` is a string the game's build stamps in by itself (date and commit, such as `20261217.5e733af`), so nobody has to remember to bump it.
- **Format changes.** Adding an optional field does not change `format`. A breaking change does, and the game converts old formats when it loads them, in `src/save.ts`, for local and cloud saves alike. The server never rewrites `data`.
- **First version: truncate and say so.** When the game opens a build and fewer pieces go on than were stored, it plays what fits and shows "Made with an older version: 14 of 20 pieces fit." If the build's `game_version` is newer than the running game, it says "Reload to get the newest pieces" instead.
- **Second step, when a piece is first reshaped: a checker.** A script in the game repo's deploy fetches every published build, runs `new Run(ids)`, and sends back how many pieces fit (`fits`, `checked_version`). The gallery then lists whole builds first and badges the rest. The two fields exist from the start so this needs no migration.
- **A rule for the game, not the server:** a piece id is never reused for a different piece. When a reshape would break many shared builds, keep the old piece under its old id (off the strip) and give the new shape a new id.

## 4. Names and word lists

`words.json` has five lists of 60 words. All words are capitalized, one word, letters only.

| List | Grammar | Example | Combinations |
|---|---|---|---|
| `usernameAdjectives` + `usernameAnimals` + two digits | mood or motion, then animal | BouncyOtter42 | 360,000 |
| `buildName1` + `buildName2` + `buildName3` | mood, motion or size; then color or material; then a thing or place | Wobbly Golden Spaceship | 216,000 |

- The server holds the only copy and serves it (`wordLists`). The game does not bundle one, since naming needs the network anyway. The file here is the draft for the owner to skim; it moves to the server repo.
- **Lists only grow, by appending.** Names are stored as text and checked against the lists on every write. A word that turns out to be a problem goes on a `retired` list: never offered again, and the owner rerolls the affected names from admin. One more word in a build slot adds 3,600 names.
- A build name is reserved at first publish, kept through unpublish, and freed when the build is deleted.
- Left out on purpose, because of what they combine into: Rocket, Pink, Black, White, Brown; water words (River, Fountain, Puddle); people; body words; Party, Road, Town, Kingdom and others that complete a brand, a title or a bad phrase with a color. The check script also looked for rude letter runs inside words and across the join in usernames. "Rocket" is a piece in the game; say so if it should come back.

## 5. Auth and devices

**Sign-in.** The game shows Google's sign-in button (Google Identity Services, a script loaded only when the Account section opens). Google hands the page a signed ID token; the game sends it to `signInWithGoogle`; the server verifies it, finds or creates the `User`, creates a `Device`, and returns a device token (32 random bytes). No client secret and no redirect page. The server keeps only the token's hash.

**Staying linked.** The game stores the device token and the active profile id in `localStorage` and sends `Authorization: Bearer <token>`. A child opens the game, sees who is playing, and can switch player from big buttons. No credential is ever typed. Switching player is client state only.

**Revoking.** The parent screen lists devices (kind, last used) with Remove. Sign out removes this device. A token unused for 400 days stops working.

**What the token allows.** Everything for that family except deleting the account, which needs a fresh Google sign-in. The Grown-ups screen sits behind a simple adult gate in the game (a multiplication question). That stops a young child. It does not stop anyone who can do the sum and holds the unlocked iPad.

**Same site or not.**

| | A. Stay on `tarheel.github.io` (recommended) | B. Custom domain |
|---|---|---|
| How | Bearer token in a header. CORS allows that one origin. | Game at `play.<domain>`, API at `api.<domain>`. HttpOnly cookie. CORS with credentials, plus a CSRF or Origin check. |
| Cost and work | None. | A domain (about $12 a year **(speculation)**), DNS, and a way to put the domain on Cloud Run. |
| Weak point | Any script on the page can read the token. The game loads no third-party scripts except Google's sign-in, and shows no user-written HTML. | More moving parts. Safari may still shorten the cookie's life because the game and the API sit at different hosts **(speculation)**. |

Why A: cookies cannot work while the game is on `github.io` (the API would be a different site, and Safari blocks cookies across sites), a bearer token needs no CSRF defense, and nothing is wasted if the game moves later, because the same token can ride in a cookie.

One Safari rule matters either way. WebKit's published policy deletes a site's `localStorage` after seven days of Safari use without a visit to that site; a page added to the Home Screen is exempt. That applies to today's local saves as well, and is a reason for cloud saves. If it happens, the parent signs in again and the cloud builds are still there. Advice for the family iPad: add the game to the Home Screen.

## 6. API (Strawberry GraphQL)

One endpoint, `POST /graphql`. "Device" means a valid device token; every `profileId` must belong to that device's family. Expected failures come back as a code in the payload (`NAME_TAKEN`, `SHARING_OFF`, `LIMIT`, `RATE_LIMITED`, `NOT_FOUND`, `INVALID`), never as text.

| Query | Arguments | Who | Returns |
|---|---|---|---|
| `wordLists` | | anyone | version and the five lists |
| `me` | | device | email, profiles, devices; null without a valid token |
| `usernameSuggestions` | `count = 6` | device | free usernames (the reroll) |
| `buildNameSuggestions` | `count = 3` | device | free three-word names |
| `myBuilds` | `profileId`, `first`, `after` | device | that profile's builds, newest first |
| `build` | `id` | anyone, if published and not hidden; the family otherwise | one build |
| `buildByName` | `words` (three) | anyone | a published build, so a child can tell a friend its name |
| `gallery` | `sort` (NEWEST, TOP, RANDOM), `first = 12` (max 24), `after`, `viewerProfileId` | anyone | builds with `data`, author username, counts, `plusedByMe` |

| Mutation | Arguments | Who |
|---|---|---|
| `signInWithGoogle` | `idToken` | anyone; returns the device token and `me` |
| `signOutDevice` | | device |
| `revokeDevice` | `deviceId` | device |
| `createProfile` | `username`, `canPublish` | device |
| `updateProfile` | `profileId`, `canPublish` | device |
| `deleteProfile` | `profileId` | device |
| `deleteAccount` | `idToken` (fresh) | device |
| `saveBuild` | `profileId`, `clientId`, `data`, `format`, `gameVersion` | device; sending the same `clientId` again returns the same build |
| `deleteBuild` | `buildId` | device |
| `publishBuild` | `buildId`, `name` (three words) | device |
| `unpublishBuild` | `buildId` | device |
| `plusOne`, `removePlusOne` | `buildId`, `profileId` | device; repeating either changes nothing |
| `recordPlay` | `buildId` | anyone |
| `reportBuild` | `buildId`, `reason`, `profileId` (optional) | anyone |
| `recordFit` | list of `buildId`, `fits`, `checkedVersion` | the checker's service key (section 3, second step) |

In production: no schema introspection or playground, a query depth limit, request bodies capped at 100 KB.

## 7. What a parent sees and controls

The Grown-ups screen, behind the gate:

- The signed-in email.
- Each profile: username, a "Sharing allowed" switch, its published builds (name, +1s, plays) with Unshare on each, and Delete player (removes its builds and +1s).
- New player: shows a username with a reroll button and the "Sharing allowed" switch, on by default since the parent is the one creating it.
- Devices, with Remove. Sign out on this device. Delete my account and everything in it.

## 8. Abuse

| Measure | Detail |
|---|---|
| No free text | Usernames and build names come from the lists. Report reasons are a fixed set. |
| One +1 per profile per build | Database constraint. None on a build from the same family. |
| Rate limits | Sign-in 10 an hour per address. Save 60 an hour per profile. Publish 10 a day per profile. +1 120 an hour per profile. Report 10 a day. Gallery reads 120 a minute per address. Plays 60 a minute per address. Kept in a Postgres cache table; no Redis. |
| Report | Three reports from different families hide a build until the owner looks. Reports without a profile go in the queue but do not count toward hiding, so one stranger cannot hide builds. |
| Owner controls in Django admin | Hide or unhide a build; a queue of reported builds, each with a link that opens it in the game; reroll a name; deactivate a parent, which hides all their builds and rejects their devices. |
| Frozen published builds | A build cannot change after the owner has looked at it. |

The risk left is a shape drawn with track. Report and hide cover it.

## 9. Privacy

- Stored about a parent: email, Google's account ID, sign-in times, devices (kind and last use). Stored about a child: a username from the lists and the sharing switch. Builds hold pieces, colors, a gravity and a marble count.
- Not stored: names, pictures, ages, birthdays, locations, free text. Network addresses are used for rate limits and are not written to the database. Cloud Run's own request logs do contain them, for 30 days by default **(speculation)**.
- Delete means delete: no soft delete of profiles or accounts.
- The game needs a short privacy page saying the above. Google asks for a privacy link when a sign-in app is opened to the public **(speculation)**.
- **COPPA.** The United States children's privacy law may apply to an online service aimed at young children once strangers can use it. This design keeps children's data close to none and puts a parent in front of every account, but whether that is enough, and what notices or consent steps the law requires, is not something this document can settle. It is not legal advice. The owner should look at this, or ask someone qualified, before the gallery is public. Until then, sign-in can be limited to a list of invited emails.

## 10. Client

All on branch `stream/gallery`. New code goes in `src/cloud/` (API calls, account state, sync) plus one file each for the gallery screen, the share flow and the run drawing. Small additive changes to `save.ts`, `main.ts` and `index.html`. With no API address configured at build time, none of it shows. Nothing waits on the network at startup, and every cloud call fails quietly.

- **Account section in Settings.** Signed out: "Sign in (grown-ups)". Signed in: who is playing, Switch player, Grown-ups.
- **Cloud saves.** Local slots work exactly as today and stay the default. Each slot gains an optional `cid` (an id made on the device) and the profile it was uploaded for; the store stays `v: 2`. With a player active, saving also uploads, and anything not uploaded yet goes up at the next chance. Slots are never edited today (only added and removed), and cloud builds are the same, so merging is a union by `cid` with nothing to resolve. The Saves sheet lists this iPad's slots first, then that player's cloud builds that are not on the iPad. Deleting a slot deletes its cloud copy, queued if offline. The run being worked on (`current`) is not synced.
- **Share.** A Share button on a saved slot. Needs a player with sharing allowed; otherwise it says to ask a grown-up. Three columns of words to scroll, a dice button for a free random name, then Share. A taken name says so and offers another.
- **Gallery.** A button beside Saves opens a full-screen grid: Newest, Top, Surprise me. Each card has the drawing, the name, the builder's username, +1s and plays. Tapping one opens it in the real 3D view as a visitor: GO, +1, "Make it mine" (copies it into the builder as a new local run), Back. The child's own run is put aside and comes back on Back. A play is counted at the first GO. Without a player, +1 says to ask a grown-up; browsing and playing need no sign-in.
- A link of the form `?build=<id>` opens one build. Admin uses it for review.

## 11. Thumbnails or live preview

Recommended: neither an uploaded picture nor live 3D on every card. Draw each card in the browser from the build's data: a top-down outline of the run in its paint colors. The strip already draws each piece this way (`icon()` in `src/main.ts`); a whole-run version is new but small.

- An uploaded image needs storage, and it is the one place a stranger could put arbitrary content in front of a child. Not worth it.
- Live 3D on every card means many WebGL scenes at once, too heavy for an iPad **(speculation)**.
- The drawing always matches the current game, including a truncated build.

## 12. Tests and deploy

- **Tests:** pytest with pytest-django against real Postgres. Cover every mutation's permissions (another family's profile is refused), name and username uniqueness, word validation, +1 once only, limits, hidden builds invisible to strangers, payload shape checks, cascade deletes. The schema is exported to a file in the repo and a test fails if it drifts.
- **CI:** GitHub Actions runs lint and tests on every push, with a Postgres service container.
- **Deploy on `main`:** build the image, push to Artifact Registry, run the `migrate` Cloud Run job (same image, `manage.py migrate`) and wait for it, then deploy the service. GitHub signs in to Google Cloud with workload identity federation, so no key file is stored in GitHub.
- **Migrations** must work with the previous code still running (add a nullable column first, tighten later), because the old revision serves until the new one is up.
- **Runtime:** gunicorn, Django LTS, WhiteNoise for admin's static files, one minimum instance. Cloud Run reaches Cloud SQL through its built-in connector. Secrets (Django key, database password, checker key) live in Secret Manager. Daily automatic backups on the SQL instance.

## 13. The template for the other apps

Build `marblemoose-server` first, keeping the reusable parts separate, then copy them into a GitHub template repository. The owner starts the next app with "Use this template" (sessions cannot create repos).

| Copied | What it is |
|---|---|
| `Dockerfile`, `.dockerignore`, `pyproject.toml` with a lockfile | The image and dependencies |
| `config/` | One settings file driven by environment variables; urls; wsgi |
| `accounts/` | User, Device, Google sign-in, device tokens, the rate limit helper. Delete it if the app needs no sign-in. |
| `.github/workflows/ci.yml`, `deploy.yml` | Test every push; deploy on `main` |
| `infra/shared.sh` | Run once per Google Cloud project: APIs, the SQL instance, the GitHub trust |
| `infra/bootstrap.sh <app>` | Run once per app: database and role on the shared instance, service account, secrets, image repository, Cloud Run service and migrate job |
| `README` checklist | The steps for a new app, in order |

Each app's role owns only its own database. Fixes to the template do not flow to apps already made; they are copied by hand. That is acceptable for a handful of apps.

## 14. Costs

Figures from SERVER.md, found 2026-12-16; recheck before relying on them.

| Item | A month |
|---|---|
| Cloud Run, one warm instance (1 vCPU, 512 MB), per app | about $10 |
| Cloud SQL, shared-core Postgres with 10 GB, us-central1, shared by all apps | $9.37 |
| Image storage, secrets, logs, traffic at this scale | under $1 **(speculation)** |
| **marblemoose alone** | **about $20** |
| Each further app | about $10 |

## 15. Not checked

- Nothing was tested on an iPad: Google's sign-in button in Safari and from a Home Screen page, and the seven-day storage rule (stated from WebKit's published policy, from memory).
- Prices beyond the two figures in SERVER.md. Whether Cloud Run can take a custom domain directly in the chosen region.
- That the whole-run drawing reads well for big runs.
- The word lists were checked by script for duplicates, format and rude letter runs, and by reading. A second reader will find things; the owner's skim is part of the plan.

## 16. Build order

1. Server repo: models, API, tests, CI. No deploy needed to get this far.
2. Deploy, once the Cloud project, repo and OAuth client exist (the list in SERVER.md).
3. Game: account section and cloud saves.
4. Game: share flow and gallery.
5. Extract the template.

## 17. Open questions for the owner

1. Stay on `tarheel.github.io` with bearer tokens (recommended), or move to a custom domain now?
2. Google only in the first version (recommended)?
3. COPPA: who looks at it, and should sign-in be invite-only until that is done (recommended)?
4. Skim `words.json`. Should Rocket and Pink come back?
5. Is the multiplication gate enough for the Grown-ups screen, or should it take a fresh Google sign-in every time?
6. Region: us-central1, where the quoted prices apply, unless another is preferred.
