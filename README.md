# Backlog Clear

> The video game backlog tracker that tells you **when you'll finally finish your list**.

Full-stack project: REST API (Express + TypeScript + PostgreSQL) and a React frontend.

## Planned features

- **Backlog Clear Date**: estimated date by which you'll have finished your whole backlog, based on your weekly play time
- **Roulette**: "I have 2 hours tonight" → the next game to play
- **Yearly Wrapped**: a shareable recap of your gaming year
- **Public profiles** (`/u/username`) and follows between players
- **Gamification**: XP, badges, streaks

## Stack

| Layer | Tech |
| --- | --- |
| Frontend | React, Vite, TypeScript, React Router |
| API | Express, TypeScript, Zod |
| Database | PostgreSQL 16 |
| Auth | JWT access token + rotating httpOnly refresh token cookie |
| Game data | [RAWG API](https://rawg.io/apidocs) |
| Tests | Vitest, Supertest |
| Infra | Docker Compose, GitHub Actions |

## Project structure

```
backlog-clear/
├── client/              # React frontend (Vite, TypeScript)
├── server/              # Express API
│   └── src/
│       ├── config/      # Validated environment variables (Zod), auth settings
│       ├── controllers/ # Request/response handling
│       ├── db/          # PostgreSQL pool and transactions
│       ├── middlewares/ # Error handling, requireAuth
│       ├── routes/      # API routes (+ integration tests)
│       ├── schemas/     # Zod validation schemas
│       ├── services/    # Business logic and SQL
│       └── utils/       # HTTP errors, asyncHandler, passwords, tokens
├── db/init.sql          # Database schema
└── docker-compose.yml
```

## Getting started

Requirements: Node 22+, Docker.

```bash
# 1. Environment variables
cp server/.env.example server/.env
# → fill in the JWT secrets and your RAWG key

# 2. Database (exposed on host port 5433)
docker compose up -d db

# 3. API in dev mode
cd server
npm install
npm run dev
```

Check that everything works: <http://localhost:4000/api/health>

# 4. Frontend in dev mode (proxies /api to localhost:4000)
cd ../client
npm install
npm run dev

To start over with an empty database (the schema is replayed):

```bash
docker compose down -v && docker compose up -d db
```

## Authentication

Short-lived JWT access token (15 min, sent in the `Authorization: Bearer` header) plus a
rotating refresh token (30 days, stored in an `httpOnly` cookie, only its HMAC hash is kept in the database).

| Method | Route | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Create an account (`username`, `email`, `password`) |
| POST | `/api/auth/login` | Log in with `identifier` (username or email) and `password` |
| POST | `/api/auth/refresh` | Exchange the refresh cookie for a new access token (the refresh token is rotated) |
| POST | `/api/auth/logout` | Revoke the refresh token and clear the cookie |
| GET | `/api/auth/me` | Current user (requires an access token) |

Security notes:

- Passwords are hashed with bcrypt (12 rounds); unknown users and wrong passwords return the same error
- Refresh token reuse detection: replaying an already-rotated token signs the user out everywhere
- Login and register are rate limited (20 requests / 15 min per IP)

Try it from the terminal:

```bash
curl -i -X POST http://localhost:4000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"player_one","email":"player@example.com","password":"correct-horse-battery"}'

# Use the accessToken from the response:
curl http://localhost:4000/api/auth/me -H "Authorization: Bearer <accessToken>"
```

## Frontend

The React client lives in `client/` and proxies `/api` to `http://localhost:4000` in development.

```bash
cd client
npm install
npm run dev
```

- Access token kept **in memory only** (no `localStorage` / `sessionStorage`); the rotating refresh cookie is `httpOnly`.
- On load, the session is restored with `POST /api/auth/refresh`, which returns `{ user, accessToken }`.
- A single API client handles `401` by refreshing and replaying the request once. Concurrent requests and React StrictMode share the same in-flight refresh (the server detects refresh-token reuse).
- Sign up, log in and protected home page; errors and loading states are shown with text as well as the status ring.
- Authenticated header with the username and a Log out button.
- The home page highlights your Backlog Clear Date with "You'll clear your backlog on", the remaining hours and weekly pace, editable weekly hours (`PATCH /api/users/me`, saved on Enter or blur) and the count of games without playtime data (each counted as 10 h) from `GET /api/stats/clear-date`.
- RAWG game search (`GET /api/games/search`) is debounced in the client to protect the API quota; results show which games are already in your list and can be added with `POST /api/entries`.
- The backlog list (`GET /api/entries`, paginated with a "Load more" button based on `total`, `page` and `limit`) can be filtered by status; each entry lets you change its status, platform (from the game's `platforms`), hours played (saved on Enter or blur) and rating, or delete it after confirmation. Every change refreshes the Backlog Clear Date.
- The roulette (`GET /api/roulette`) suggests a game for "I have X hours", optionally restricted to platforms already set on your backlog entries, and flags estimated remaining time.
- Numeric edits (weekly hours, hours played) are only sent on Enter or blur; if saving fails, the server message is shown and the previous value is restored.
- Each entry has a session timer (Start / Pause / Resume / Stop, `hh:mm:ss`) next to "Hours played", with a single active timer per user shown at the top of the page. Elapsed time is computed from timestamps and persisted per user in `localStorage` (no tokens), surviving reloads and background tabs. Stopping proposes an editable duration; only Save sends `PATCH /api/entries/:id` after re-reading `GET /api/entries/:id` and adding the duration rounded to `0.1 h` (`hours_played NUMERIC(6,1)`). Sessions under 6 minutes are not saved; a failed save keeps the session for retry. Deleting a game after confirmation also clears its timer.

## Profile

| Method | Route | Description |
| --- | --- | --- |
| PATCH | `/api/users/me` | Update your profile: `weeklyHours` (`> 0`, `<= 168`, at most 2 decimal places; defaults to `10`), `displayName` (`<= 50`), `bio` (`<= 280`), `isPublic`. At least one field required; `null` clears `displayName` and `bio` |
| GET | `/api/users/:username` | Public profile (no auth): `username`, `displayName`, `bio`, `gameCounts` (per status), `followers`, `following` and the 10 most recently updated entries (name, cover, status, rating) |
| PUT | `/api/users/:username/follow` | Follow a public profile (authenticated, idempotent, `204`) |
| DELETE | `/api/users/:username/follow` | Unfollow (authenticated, idempotent, `204`, works even if the profile became private) |
| GET | `/api/users/:username/followers` | Paginated public followers (`page`, `limit`, max 100) |
| GET | `/api/users/:username/following` | Paginated public following (`page`, `limit`, max 100) |

Private and unknown profiles return the same `404`; `email`, `password_hash`, `weekly_hours` and internal ids are never exposed. Follower/following counts and lists only include public profiles. Following yourself returns `400`.

```bash
curl -X PATCH http://localhost:4000/api/users/me \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json" \
  -d '{"weeklyHours": 12.5, "displayName": "Player One", "bio": "Speedrunner", "isPublic": true}'
```

## Game search and backlog

All routes below require an access token (`Authorization: Bearer <token>`).

| Method | Route | Description |
| --- | --- | --- |
| GET | `/api/games/search?q=zelda&page=1` | Search games on RAWG (results already in your list include an `entryId`) |
| GET | `/api/entries` | List your backlog. Filters: `status`, `platform`, `genre`, `q` (name). Sort: `sort` (`added`, `updated`, `name`, `rating`, `hours`) + `order`. Pagination: `page`, `limit` (max 100) |
| POST | `/api/entries` | Add a game: `{ "rawgId": 3328, "status": "backlog", "platform": "PC" }` |
| GET | `/api/entries/:id` | One entry |
| PATCH | `/api/entries/:id` | Update `status`, `rating` (1-10), `hoursPlayed`, `review`, `platform`, `startedAt`, `completedAt` (send `null` to clear) |
| DELETE | `/api/entries/:id` | Remove a game from your list |

How it works:

- The client only sends a `rawgId`: game data is always fetched from RAWG by the server, then cached in Postgres (refreshed after 30 days)
- Identical searches are cached in memory for 10 minutes to protect the RAWG free quota
- Moving an entry to `playing` or `completed` fills `startedAt` / `completedAt` automatically (unless you set them)
- Leaving `completed` clears `completedAt` when the stored status is `completed` and the request does not set `completedAt`
- When a PATCH touches `status`, `startedAt` or `completedAt`, `completedAt` must not be before `startedAt` (comparing the final stored, explicit and auto-filled dates); otherwise the update returns `400`
- Entries are always scoped to the logged-in user: someone else's entry returns `404`
- Without `RAWG_API_KEY`, search and add return `503`; if RAWG is down they return `502`

## Backlog Clear Date

| Method | Route | Description |
| --- | --- | --- |
| GET | `/api/stats/clear-date` | Estimated date when the remaining backlog will be finished |

How it works:

- Only entries with status `backlog` or `playing` are counted
- Each game's duration is `games.playtime_hours`, or `DEFAULT_PLAYTIME_HOURS` (`10`) when RAWG has no playtime data
- Remaining hours per game are `max(duration - hoursPlayed, 0)`
- `clearDate = CURRENT_DATE + ceil(total remaining hours / weeklyHours * 7)` (formatted as `YYYY-MM-DD`), or `null` when nothing remains
- The response contains `clearDate`, `remainingHours`, `weeklyHours`, `gameCount` and `estimatedGameCount` (the number of games computed with the default duration)
- Change `weeklyHours` with `PATCH /api/users/me` to adjust the estimate

## Backlog Statistics

| Method | Route | Description |
| --- | --- | --- |
| GET | `/api/stats` | Statistics for your backlog (authenticated) |
| GET | `/api/stats/wrapped?year=2026` | Yearly recap of games completed via `completed_at` (`year` defaults to the current year from `CURRENT_DATE`) |

`GET /api/stats` returns `gameCounts` (per status), `totalHours` (sum of `hoursPlayed`), `averageRating` (`null` when no game is rated), `completionRate` (`completed / total`, a fraction between 0 and 1, `0` when empty) and `topGenres` (up to 5 `{ genre, count }` entries, ties sorted alphabetically).

`GET /api/stats/wrapped` returns `year`, `completedGames` (name, coverUrl, rating, hoursPlayed, completedAt, genres), `completedCount`, `totalHoursOnCompleted` (sum of `hoursPlayed` for those games), `topRated` (up to 3 rated games) and `topGenre` (most frequent genre, or `null`). A year with no completed games returns `200` with empty values.

## Roulette

| Method | Route | Description |
| --- | --- | --- |
| GET | `/api/roulette?hours=2&platform=PC` | Suggest the next game to play (`hours`: required, `> 0`, `<= 24`; `platform`: optional) |

How it works:

- Only your `playing` and `backlog` entries are candidates, optionally filtered by `entries.platform`
- Remaining hours per game are `max(duration - hoursPlayed, 0)`, with `duration` from `games.playtime_hours` or `DEFAULT_PLAYTIME_HOURS` (`10`) when RAWG has no playtime data
- Groups are tried in order, with a random pick in the first non-empty one: `playing` games, then `backlog` games with `remainingHours <= hours`, then any `backlog` game
- The response contains `entry` (same format as `GET /api/entries/:id`), `remainingHours` and `isEstimate` (`true` when the default duration was used)
- Returns `404` when no candidate matches

## Badges and XP

| Method | Route | Description |
| --- | --- | --- |
| GET | `/api/users/me/badges` | Earned badges and current XP (authenticated) |

Badges are evaluated after adding a game, changing an entry's status, following someone, and on badge reads (so older accounts catch up). Each badge grants `+100` XP only when first inserted (`ON CONFLICT DO NOTHING` inside a transaction): badges are never removed or awarded twice. Errors during mutation hooks are logged and never fail the request; missing badges are awarded on the next read.

| Code | Condition |
| --- | --- |
| `first_game` | At least 1 entry |
| `first_clear` | At least 1 completed game |
| `ten_clears` | At least 10 completed games |
| `backlog_100` | At least 100 games with status `backlog` |
| `social_butterfly` | Following at least 10 players |

`streak_7` is defined in the schema but not evaluated yet (no play-session tracking).

## Tests

Integration tests run against the real Postgres from Docker (`docker compose up -d db` first). RAWG is mocked, so no API key or network is needed:

```bash
cd server
npm test
```

Client API unit tests (`fetch` mocked, no server needed):

```bash
cd client
npm test
```

## CI

`.github/workflows/ci.yml` runs two independent jobs on every push and pull request:

- `server`: Node 22, PostgreSQL 16 service on port 5433 with `db/init.sql` loaded, dummy environment variables, then `npm ci`, `typecheck`, `test` and `build` in `server/`
- `client`: Node 22, then `npm ci`, `typecheck`, `test` and `build` in `client/`

## Roadmap

- [x] 1. Monorepo, Docker Compose, Postgres schema
- [x] 2. Auth (sign up, log in, refresh)
- [x] 3. RAWG search and backlog CRUD
- [x] 4. Backlog Clear Date and Roulette
- [x] 5. Public profiles and follows
- [x] 6. Stats, badges, Wrapped
- [ ] 7. CI (GitHub Actions), deployment, screenshots