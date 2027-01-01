# redis-client-v1

[![CI](https://github.com/donagarcia/redis-client-v1/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/donagarcia/redis-client-v1/actions/workflows/ci.yml)

A fast, local-first Redis inspector and editor. Point it at a Redis server, browse keys in a nested folder tree, read and edit values of any type, create and rename keys, and make small operational changes — change expirations, delete keys, label Stage/QA vs Production connections — without the usual client ceremony.

Built with **ASP.NET Core (.NET 10)** + **StackExchange.Redis** on the API side and **React 19 + TypeScript + Vite + Tailwind CSS 4** on the UI.

Want a tour first? [Demo videos](#demo-videos) covers every major feature in 16 scripted 30-second clips you can regenerate locally.

Deploying it for a team? See the [Production deployment guide](docs/PRODUCTION_DEPLOYMENT.md).

## Screenshots

All four are captured from the deterministic demo seed with `npm run demo:screenshots` from `web/` while the local stack is running. They are shown full width so the 1120x720 UI captures stay readable.

**Light mode: key browser and hash editor**

![Light mode showing the user:1 hash and Stage/QA connection](docs/screenshots/light-overview.png)

**Light mode: nested key hierarchy**

![Light mode showing demo* keys grouped into nested folders](docs/screenshots/light-key-hierarchy.png)

**Dark mode: formatted JSON**

![Dark mode showing pretty-printed JSON for config:json](docs/screenshots/dark-json-editor.png)

**Delete guard: type the exact key name**

![Delete dialog requesting the exact key name before enabling delete](docs/screenshots/delete-confirmation.png)

## What it does

| Area | Capability |
| --- | --- |
| Key browsing | Cursor-based `SCAN` (never `KEYS *`), pattern search with debounce, matching keys grouped into collapsible, nested prefix folders (e.g. `app:test*` groups `app:test:2026` and `app:test:2027` under `app:test`, while `demo*` nests shared segments at every level, including separate folders for `:`, `_`, `-`, and `|` variants; any non-alphanumeric character is treated as a separator), filter by Redis type, load-more paging, "Rescan" button to pick up external changes |
| Key summary | Type badge, TTL pill (updates every second), server DB size / version / latency after connecting |
| Create key | "New" button in the sidebar creates a `string`, `hash`, `list`, `set`, `zset`, or `stream` key with an optional TTL. Creation is atomic and refuses to overwrite an existing key; the new key opens automatically |
| Rename key | Pencil button beside the key name renames it without overwriting an existing destination; value, type, and remaining TTL move with the key and it stays selected |
| Strings | View and edit text or JSON (with pretty-print formatting and byte-size readout). Saving keeps the existing TTL unless you change it |
| Hashes | View all fields, edit values inline, add/update fields, delete a field (two-step confirm) |
| Lists | View by index, edit an item in place, push to head or tail (`LPUSH`/`RPUSH`), delete an item |
| Sets | View members, add members (`SADD`), remove members with confirm (`SREM`) |
| Sorted sets | View in score order, add/update members and scores, remove members |
| Streams | Read-only view of newest entries (field/value pairs) — editing is intentionally out of scope for v1 |
| Expiration | Change TTL with presets (1m, 5m, 1h, 1d, 7d) or a custom number of seconds; remove expiry with `PERSIST` |
| Delete key | "Danger guard": the delete button stays disabled until you type the exact key name; the server independently checks that `confirm == key` |
| Connections | Host/port/db, optional environment label (Development, Stage/QA, Integration, Production — or any custom name) saved with the connection and shown in the header, optional username, password, SSL, and allow-self-signed. Password is kept in memory for the tab only; "Remember password on this device" is opt-in (`localStorage`) |
| UX | Accessible labels and keyboard-visible focus rings, lightweight toasts, error states for unreachable servers and wrong types, responsive layout with a mobile back button |
| Theme | Light and dark modes, with light as the default. The header toggle saves your choice in `localStorage`; an inline script applies dark mode before first paint so reloads don't flash |

## Themes

The UI ships with **light mode as the default** and an optional **dark mode**. Use the sun/moon button in the header; it stays in place on every workspace screen.

- **No flash on load.** An inline script in `web/index.html` reads the saved theme and adds the `dark` class to `<html>` before the page paints, so dark-mode users don't see a white flash on refresh.
- **Remembered per browser.** Your choice is stored under the `redis-client-theme` key in `localStorage`; clear site data or open a private window to return to the light default. The preference is not synced across devices.
- **System preference is not auto-applied.** Light stays the default regardless of the OS setting — only an explicit toggle turns dark mode on.
- **How it's implemented.** `web/src/theme.tsx` provides the `ThemeProvider` context; `web/src/components/ThemeToggle.tsx` renders the header button. Dark colors come from the `.dark` variable remapping in `web/src/index.css`, so cards, inputs, tables, dialogs, and toasts all re-theme without per-component classes. The `color-scheme` property and `<meta name="theme-color">` are updated alongside the class.

## Repo layout

```
src/RedisClient.Api/        ASP.NET Core minimal API
  Endpoints/RedisEndpoints.cs   All Redis operations (JSON over HTTP)
  Connections/                  Connection multiplexer cache + error messages
  Contracts/Models.cs           Request/response DTOs
web/                        React + Vite UI
  src/theme.tsx               Theme context, localStorage persistence, <html> class + theme-color updates
  src/components/             Sidebar, key detail, dialogs, shared UI
  src/components/ThemeToggle.tsx  Header light/dark toggle button
  src/components/editors/     String, Hash, List, Set, ZSet, Stream editors
  src/api/                    Typed fetch client for the API
  e2e/smoke.cjs               Playwright end-to-end smoke test
  scripts/demo/               Scripted 30-second demo-video recorder, voice-over narrator, README screenshot capture, and Redis seed
scripts/dev-up.sh           One-command local start: Redis + API + UI
scripts/smoke-containers.sh End-to-end smoke test for the production container stack
compose.prod.yml            Hardened API + web container stack for shared/internal deployments
web/Dockerfile, web/nginx.conf  Production UI image and its reverse-proxy config
.env.production.example     Example environment settings for compose.prod.yml
docs/PRODUCTION_DEPLOYMENT.md  TLS/auth ingress, hardening, operations, troubleshooting
docs/demo-videos/           Pre-recorded 30-second demo clips linked from this README
docs/screenshots/           README stills (light and dark) captured from the demo seed
```

The browser never talks to Redis directly. Each API request carries its own connection details; the API keeps a connection multiplexer per server and never persists credentials.

## Quick start

Prerequisites: **Git**, **Docker**, **.NET SDK 10** (pinned in `global.json` to 10.0.405), and **Node 20+** (includes npm).

```bash
git clone https://github.com/donagarcia/redis-client-v1.git
cd redis-client-v1
./scripts/dev-up.sh
```

That one command starts a throwaway Redis on `:6379`, the API on `:5195`, and the UI on `:5174`. The first run also installs the web dependencies. Open **http://localhost:5174**, enter `localhost` / `6379`, optionally label it `Stage/QA`, and connect. Press **Ctrl+C** in the terminal to stop the UI; the script also stops the API and removes the Redis container.

No Docker? Start any Redis 7+ on `localhost:6379`, then run the API and UI manually.

<details>
<summary>Manual startup (three terminals)</summary>

```bash
# Terminal 1 — Redis (skip if you already have one on :6379)
docker run --rm -d --name redis-client-test -p 6379:6379 redis:7

# Terminal 2 — API on :5195
dotnet run --project src/RedisClient.Api --urls http://localhost:5195

# Terminal 3 — UI on :5174 (Vite proxies /api to :5195)
cd web
npm install
npm run dev
```

</details>

To try the production bundle instead, run `npm run build && npm run preview` in `web/` (preview serves on `:4173`; add `-- --port 5174` to reuse the API proxy port).

## Production deployment

For a shared internal deployment, `compose.prod.yml` runs the API and a production nginx image for the UI, with only nginx bound to `127.0.0.1:8080` and `/api` proxied internally. It has **no built-in authentication** — put an authenticating TLS ingress in front of it and never expose it publicly.

```bash
cp .env.production.example .env   # set ALLOWED_HOSTS to your public DNS name
docker compose -f compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:8080/health
```

`ALLOWED_HOSTS` uses ASP.NET Core's semicolon-separated format, e.g. `redis.example.internal;redis.internal` (a comma-separated value is treated as one literal host and rejects every request).

To verify the built containers end to end — health, SPA routing, host filtering, security headers, container hardening, and a Redis write/read/scan/delete round trip through the `/api` proxy — run `./scripts/smoke-containers.sh` (it starts an isolated copy of the stack plus an ephemeral Redis on `127.0.0.1:8080`, then removes both). It requires Docker, `curl`, and `python3`; set `SMOKE_SKIP_BUILD=1` to reuse already-built local images, or override `SMOKE_PROJECT` / `SMOKE_REDIS_IMAGE` as needed.

The full guide covers ingress/TLS options, image publishing, configuration, network and Redis hardening, monitoring, updates, and troubleshooting: [docs/PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md).

## API

All endpoints are `POST` and accept JSON. Every request includes a `connection` object:

```json
{ "connection": { "host": "localhost", "port": 6379, "db": 0, "environment": "Stage/QA" } }
```

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Liveness check |
| `POST /api/connect` | Verify a connection, return version / db size / latency |
| `POST /api/disconnect` | Drop the cached multiplexer |
| `POST /api/keys/scan` | `{ connection, pattern, type, cursor, count }` → keys + next cursor |
| `POST /api/key/read` | Read any key's value by type (collections capped at 2,000 entries, flagged `truncated`) |
| `POST /api/key/create` | Create a new key (`type` is `string`, `hash`, `list`, `set`, `zset`, or `stream`) with an optional `ttlSeconds`; returns `409` if the key already exists |
| `POST /api/key/rename` | Rename an existing key (`key`, `newKey`) atomically without overwriting a destination, preserving value, type, and TTL; returns `404` if the source is missing and `409` if the destination exists |
| `POST /api/key/string` | Set a string value; `ttlSeconds: null` keeps the existing TTL |
| `POST /api/key/ttl` | Set expiry (`ttlSeconds`) or remove it (`null` → `PERSIST`) |
| `POST /api/key/delete` | Delete a key; requires `confirm` to equal the key name |
| `POST /api/key/hash/field`, `/api/key/hash/field/delete` | Set or remove a hash field |
| `POST /api/key/list/item`, `/api/key/list/push`, `/api/key/list/item/delete` | Edit, push (head/tail), or delete a list item |
| `POST /api/key/set/member`, `/api/key/set/member/delete` | Add or remove a set member |
| `POST /api/key/zset/entry`, `/api/key/zset/entry/delete` | Add/update or remove a sorted-set member |

Errors come back as `{ "error": "..." }` with a non-2xx status.

## Unit tests

`tests/RedisClient.Api.Tests` contains xUnit tests for the pure key-creation, key-rename, and key-delete validation logic (supported types, required fields, TTL rules, score handling, rename guards, exact-name delete confirmation, and culture-invariant formatting). They run without Redis or a browser:

```bash
dotnet test
```

Frontend unit tests for key grouping live in `web/tests/groupKeys.test.mjs` and use Node's built-in test runner (no browser or Redis needed):

```bash
cd web
npm run test:unit
```

They cover wildcard-scope grouping (including a single match under `app:test*`), nested folders for shared deeper segments, per-separator sibling folders when `:`, `_`, `-`, and `|` variants coexist, trailing separators, keys outside the searched scope, first-seen ordering, exact searches, empty scans, and non-colon separators (`_`, `-`, `|`, `/`, `.`, `~`, spaces, and other punctuation). Any non-alphanumeric character is treated as a group separator, so grouping is not limited to `:`.

## Smoke test

`web/e2e/smoke.cjs` drives the real UI in headless Chromium against the API and a Redis container. It verifies search, type filters, every editor's read/edit/add/delete round-trip **against Redis itself** via `redis-cli`, TTL changes, the delete-key guard, rescanning, mobile navigation, theme behavior (light default, metadata updates, persistence across reload, pre-paint dark application, and fallback for invalid stored values), and that the browser reports no console errors. It currently runs **30 checks** and prints a `SMOKE OK — 30 checks passed` summary on success.

The test is self-contained: it flushes the target database and seeds its own fixtures (two hashes, strings, list, set, sorted set, stream, and a TTL key) before launching the browser, so it passes on a clean Redis and is unaffected by other scripts that flush the database.

```bash
# API on :5195 and web dev server running on :5174 (the smoke test's default URL)
cd web
SMOKE_REDIS_CONTAINER=redis-client-test npm run smoke
```

Environment overrides: `SMOKE_URL`, `SMOKE_REDIS_HOST`, `SMOKE_REDIS_PORT`, `SMOKE_REDIS_CONTAINER` (default `redis-client-test`; set it to an empty string to use a local `redis-cli` on the host/port above instead of `docker exec`), `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM`, `SMOKE_SCREENSHOTS`.

As noted above, the smoke test flushes and reseeds the target Redis database (`FLUSHDB`). Point it at a throwaway instance.

## Demo videos

`web/scripts/demo/` records a series of 30-second, 1440x900 MP4 clips — one per major feature — by driving the real UI with Playwright and transcoding with FFmpeg. Each clip carries burned-in captions, a highlighted click cursor, and a female AI voice-over (Microsoft `en-US-AvaNeural` via `edge-tts`) that narrates the actions on screen. The same directory also captures the static README screenshots. The pre-recorded MP4s are checked in under [`docs/demo-videos/`](docs/demo-videos/) — click any clip name below to download or play it.

| Clip | Length | Covers |
|---|---|---|
| [`00-overview.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/00-overview.mp4) | 30s | End-to-end tour: browse, JSON format, TTL, delete guard |
| [`01-connect-to-redis.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/01-connect-to-redis.mp4) | 30s | Connection dialog, environment label, header details, database switch |
| [`02-search-and-filter-keys.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/02-search-and-filter-keys.mp4) | 30s | Pattern search, type filter, rescan, paging |
| [`03-strings.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/03-strings.mp4) | 30s | Read, edit, JSON format, save |
| [`04-hashes.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/04-hashes.mp4) | 30s | Edit field, set field, guarded delete |
| [`05-lists.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/05-lists.mp4) | 30s | Edit item, push head/tail, guarded delete |
| [`06-sets.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/06-sets.mp4) | 30s | Add member (button or Enter), two-step remove |
| [`07-sorted-sets.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/07-sorted-sets.mp4) | 30s | Update score, add member, guarded remove |
| [`08-streams.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/08-streams.mp4) | 30s | Read-only stream entries, scrolling, refresh |
| [`09-expiration-ttl.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/09-expiration-ttl.mp4) | 30s | Presets, no expiration (PERSIST), custom TTL |
| [`10-delete-safety.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/10-delete-safety.mp4) | 30s | Cancel path, locked Delete until the exact key is typed |
| [`11-theme-toggle.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/11-theme-toggle.mp4) | 30s | Light default, header toggle, dark cards/dialogs, persistence across reload |
| [`12-key-hierarchy.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/12-key-hierarchy.mp4) | 30s | Wildcard scope, nested prefix folders, collapse/expand, separator families |
| [`13-create-key.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/13-create-key.mp4) | 30s | New key dialog, type-specific fields, TTL preset, atomic create |
| [`14-rename-key.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/14-rename-key.mp4) | 30s | Rename with collision guard, TTL preserved, atomic move |
| [`15-environments.mp4`](https://github.com/donagarcia/redis-client-v1/raw/main/docs/demo-videos/15-environments.mp4) | 30s | Stage/QA and Integration labels saved with the connection, header badge, survives reload |

```bash
# API on :5195, web dev server on :5174, Redis container + ffmpeg on PATH
cd web
npm run demo:videos                 # record silent clips -> web/recordings/*.mp4
npm run demo:videos -- 03 09        # only clips matching 03 or 09
npm run demo:narrate                # add the voice-over to every recorded clip
npm run demo:narrate -- 03          # narrate selected clips
npm run demo:narrate -- --publish   # ...and copy them to docs/demo-videos/
npm run demo:all                    # record all clips, narrate, and publish
npm run demo:screenshots            # recapture the README stills -> docs/screenshots/
npm run demo:seed                   # just (re)seed the demo data
```

Each clip reseeds Redis first (`FLUSHDB` + sample keys) and records against a real connection, so use a throwaway instance. Environment overrides: `DEMO_BASE_URL`, `DEMO_OUT_DIR`, `DEMO_SECONDS` (default 30), `DEMO_REDIS_CONTAINER` (default `redis-client-test`; empty string uses local `redis-cli`), `DEMO_REDIS_HOST`, `DEMO_REDIS_PORT`, `FFMPEG`, `FFPROBE`, `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM`, `DEMO_VOICE` (default `en-US-AvaNeural`), `DEMO_VOICE_RATE` (default `-4%`), `DEMO_TTS` (default `edge-tts`). Screenshot capture honors `DEMO_BASE_URL` and `SCREENSHOT_OUT_DIR` (default `docs/screenshots/`). Recordings are written to `web/recordings/` and are git-ignored (published copies live in `docs/demo-videos/`); the storyboard lives in `web/scripts/demo/record.cjs`, the screenshot script in `web/scripts/demo/screenshots.cjs`, and the narration script in `web/scripts/demo/narrate.cjs`. Narrating needs `edge-tts` on PATH (`pip install edge-tts`); the voice-over is trimmed or lightly sped up to finish inside 30 seconds, then padded with silence to exactly 30.000s.

## Continuous integration

`.github/workflows/ci.yml` runs on every push to `main` and on pull requests, with these jobs:

- **API build** — `dotnet restore` + `dotnet build -c Release` on .NET 10
- **Web build** — `npm ci` + `npm run test:unit` + `npm run build` (TypeScript check + Vite production build) on Node 22
- **Docker build (API, Web)** — validates `compose.prod.yml` with `docker compose config --quiet` and builds both production container images with Buildx and GitHub Actions layer caching; images are not pushed
- **Docker smoke test** — loads the built images, starts the production stack with an ephemeral Redis attached to its internal network, and runs `scripts/smoke-containers.sh` (health, UI/SPA fallback, security headers, container hardening checks, `ALLOWED_HOSTS` filtering, and Redis create/read/scan/delete through the nginx proxy)

The Playwright browser smoke test (`web/e2e/smoke.cjs`) is still run locally against a dev server rather than in CI.

## Notes and limits

- Collections are capped at 2,000 entries per read and the response flags `truncated`. Strings are returned in full so an edit can never save a partial value — very large strings may take a moment to load.
- Scan paging uses `SCAN`, so keys can shift between pages while data changes; press "Rescan" for a fresh view.
- Streams are read-only in v1.
- A connection to a Redis Cluster or Sentinel is not handled specially in v1.

## License

MIT — see [LICENSE](LICENSE).