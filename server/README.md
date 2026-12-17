# marblemoose server

The API behind the game's gallery, shared builds and cloud saves: Django 5.2 (LTS), Postgres, Strawberry GraphQL. The design, agreed with the owner, is [docs/handoffs/SERVER-DESIGN.md](../docs/handoffs/SERVER-DESIGN.md); progress is at the end of [docs/handoffs/SERVER.md](../docs/handoffs/SERVER.md).

## Run it locally

Needs Python 3.13, [uv](https://docs.astral.sh/uv/) and a Postgres server (the default address is `postgres://postgres:postgres@localhost:5432/marblemoose`; set `DATABASE_URL` for another).

```sh
cd server
uv sync
DJANGO_DEBUG=1 uv run python manage.py migrate
DJANGO_DEBUG=1 uv run python manage.py createsuperuser   # for /admin
DJANGO_DEBUG=1 uv run python manage.py runserver         # API at http://localhost:8000/graphql (GraphiQL in debug only)
uv run pytest                                            # tests (a test database is made and dropped)
uv run ruff check . && uv run ruff format --check .
```

## Layout

| Path | What it is |
|---|---|
| `config/` | Settings (all from environment variables), urls, the GraphQL schema (`schema.py`) |
| `accounts/` | Parents, linked devices and their tokens, Google sign-in, invites, rate limits, CORS. Not game-specific: it goes into the template for the owner's other apps. |
| `gallery/` | Child profiles, builds, +1s, reports, the word lists (`words.json`) and the shape check for a build's data |
| `schema.graphql` | The API as exported. A test fails if it is out of date; re-export with `DJANGO_SETTINGS_MODULE=config.settings_test uv run python -m config.export_schema` |

## Settings

| Variable | Meaning |
|---|---|
| `DJANGO_SECRET_KEY` | Required in production |
| `DJANGO_DEBUG`, `DJANGO_DEV` | `1` for local work; `DJANGO_DEV` allows a fixed dev key without debug |
| `DATABASE_URL` / `DB_SOCKET` | Postgres address; on Cloud Run, the Cloud SQL socket directory |
| `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` | The service's own host names (for admin) |
| `GAME_ORIGINS` | Pages allowed to call the API (default: the GitHub Pages site and the Vite dev server) |
| `GOOGLE_CLIENT_ID` | The OAuth client the game's sign-in button uses |
| `SIGNIN_INVITE_ONLY` | Default on: only emails added under Invites in admin can sign in, until the children's privacy question is settled |
| `CHECKER_KEY` | Key for `recordFit`; empty turns it off |

## Word lists

`gallery/words.json` only grows: append words, never remove or reorder them. A word that turns out badly goes in a `retired` list in the same file: it is no longer offered, old names keep working, and names can be rerolled in admin.
