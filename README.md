# Hudl Game Film Tagger

[![CI](https://github.com/jjbenak90/hudl-game-film-tagger/actions/workflows/ci.yml/badge.svg)](https://github.com/jjbenak90/hudl-game-film-tagger/actions/workflows/ci.yml)

> [!WARNING]
> **Under Construction:** This application is still under active development. Features, API contracts, and data schemas may change.

A full-stack sports game-film breakdown and opponent tendency analytics web application built with **.NET 10** (REST + **HotChocolate GraphQL**), **MongoDB 7**, **React 19**, **TypeScript 6**, **Vite 8**, and **Tailwind CSS v4**, featuring **WCAG 2.2 Level AA** conformance and **87 automated tests** (xUnit + Testcontainers, Vitest + Testing Library + `axe-core`, and Playwright E2E).

> [!NOTE]
> This application was created with the help of AI.

---

## Alignment with Hudl Senior Software Engineer Role

Built to directly demonstrate the stack, engineering practices, and sports-film domain highlighted in [Hudl's Senior Software Engineer posting](https://job-boards.greenhouse.io/hudl/jobs/8162463):

| Role Focus | How This Repository Demonstrates It | Key Code & Tests |
|---|---|---|
| **C# / .NET Backend & GraphQL** | Minimal .NET 10 Web API serving REST and **HotChocolate GraphQL** (`/graphql`) side-by-side over shared repositories, with `GamesByTeamDataLoader` (`$in` batching for zero N+1 queries), DI, strict input/URL validation, `ObjectId` guards, CORS, and split `/health/live` + `/health/ready` cloud probes. | [`Program.cs`](backend/src/HudlFilmTagger.Api/Program.cs), [`Query.cs`](backend/src/HudlFilmTagger.Api/GraphQL/Query.cs), [`Mutation.cs`](backend/src/HudlFilmTagger.Api/GraphQL/Mutation.cs), [`GamesByTeamDataLoader.cs`](backend/src/HudlFilmTagger.Api/GraphQL/GamesByTeamDataLoader.cs), [`YouTubeUrlValidator.cs`](backend/src/HudlFilmTagger.Api/domain/YouTubeUrlValidator.cs) |
| **MongoDB at Scale & ACID Transactions** | Embedded `PlayEvent` arrays with atomic `$push`/`$pull`, polymorphic `customTags` subdocuments, startup B-tree indexes (`ix_team_date_playtype`, `ux_teams_teamId`), server-side `$match → $unwind → $addFields ($switch) → $group` tendency aggregation, and a **multi-document ACID replica-set transaction** for cascade team deletion. | [`GameBreakdown.cs`](backend/src/HudlFilmTagger.Api/domain/GameBreakdown.cs), [`MongoIndexInitializer.cs`](backend/src/HudlFilmTagger.Api/Infrastructure/MongoIndexInitializer.cs), [`TeamRepository.cs`](backend/src/HudlFilmTagger.Api/Infrastructure/TeamRepository.cs), [`GameBreakdownAnalyticsTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownAnalyticsTests.cs) |
| **Production Observability & Cloud Probes** | Split `/health/live` (process liveness) & `/health/ready` (MongoDB `rs0` writable-primary readiness), OpenTelemetry distributed tracing (ASP.NET Core, HotChocolate GraphQL, MongoDB driver, custom repository spans) & custom business/runtime metrics with optional OTLP export, structured UTC JSON logging, and sanitized `X-Correlation-Id` propagation. | [`FilmTaggerTelemetry.cs`](backend/src/HudlFilmTagger.Api/Infrastructure/Observability/FilmTaggerTelemetry.cs), [`CorrelationIdMiddleware.cs`](backend/src/HudlFilmTagger.Api/Infrastructure/Observability/CorrelationIdMiddleware.cs), [`MongoReadinessHealthCheck.cs`](backend/src/HudlFilmTagger.Api/Infrastructure/Observability/MongoReadinessHealthCheck.cs), [`ObservabilityAndProbesTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/ObservabilityAndProbesTests.cs) |
| **TypeScript & React Frontend** | Strict TypeScript 6 + React 19 UI with `AbortController` async flows, typed REST client, fast keyboard-first play tagging (`R`/`P`/`A` & `Alt+Shift+R/P/A`), dynamic polymorphic tag builder, and mobile-ready responsive reflow (`320px`–`1280px`) with WCAG 2.2 Level AA conformance. | [`App.tsx`](frontend/src/App.tsx), [`FilmTimelineTagger.tsx`](frontend/src/components/FilmTimelineTagger.tsx), [`filmTaggerApi.ts`](frontend/src/api/filmTaggerApi.ts), [`youtube.ts`](frontend/src/utils/youtube.ts) |
| **Agentic AI Engineering (SDLC)** | Agent-first engineering workflow governed by repository-level guardrails covering architecture rules, atomic Conventional Commits, explicit commit/push gates, and mandatory multi-layer test coverage on every code change. | [`AGENTS.md`](AGENTS.md), [`CLAUDE.md`](CLAUDE.md) |
| **Cloud-Ready Containers & CI/CD Quality Gate** | GitHub Actions CI pipeline running parallel backend integration tests, frontend lint/build/unit/a11y checks, Playwright Chromium E2E, and a full Docker Compose smoke test (MongoDB `rs0` + `mongo-seed` + `.NET 10` API + `Nginx` UI) across **93 automated tests**. | [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`docker-compose.yml`](docker-compose.yml), [`backend/.../Dockerfile`](backend/src/HudlFilmTagger.Api/Dockerfile), [`frontend/Dockerfile`](frontend/Dockerfile), [`GameBreakdownApiEndpointTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownApiEndpointTests.cs), [`GraphQLApiTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GraphQLApiTests.cs), [`ObservabilityAndProbesTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/ObservabilityAndProbesTests.cs), [`frontend/e2e/`](frontend/e2e/) |
| **American Football Film & Video Breakdown** | Nebraska HS football scouting dataset (Lincoln North Star, Omaha Westside, Creighton Prep), Hudl-style Down & Distance buckets (`1st & 10`, `Short`, `Medium`, `Long`), explosive (`15+` yds) & negative-yardage plays, overtime (`Q5`), and privacy-enhanced `youtube-nocookie.com` embeds with iOS `playsinline=1` and one-click **Jump to Xs** seeking & video focus. | [`seed-games.json`](backend/src/HudlFilmTagger.Api/Data/seed-games.json), [`seed-mongo.js`](backend/src/HudlFilmTagger.Api/Data/seed-mongo.js), [`FilmTimelineTagger.tsx`](frontend/src/components/FilmTimelineTagger.tsx) |

---

## Key Features & Workflows

- **Team & Game Breakdown Management**: Filter games by team via the **Team:** dropdown, add persisted teams (`+ New Team`, backed by MongoDB `film_tagger.teams` with unique `teamId` index `ux_teams_teamId`), create games (`+ New Game`) with optional validated film URLs, delete individual games (`Delete Game`) or cascade-delete teams and their games (`Delete Team`) via inline confirmation banners, switch across teams/games via header selectors, and handle empty-database or empty-team onboarding cleanly.
- **YouTube Film Player & Seeking**: Privacy-enhanced `youtube-nocookie.com` embeds (`playsinline=1` for inline iOS playback) supporting `watch?v=`, `youtu.be/`, `/embed/`, `/shorts/`, and raw 11-character video IDs with strict client & server validation, per-game MongoDB `filmUrl` persistence (shared URLs allowed across games), inline error feedback, and one-click **Jump to Xs** playback seeking that scrolls and focuses the video player (including `0s`, repeated clicks, and no-film URL fallback).
- **Play Tagging & Explosive Play Detection**: Tag timestamp, quarter, down, distance, formation, play type (`RUN`, `PASS`, `PLAY_ACTION`), yards gained (including negative yardage via direct `-` typing or `ArrowUp`/`ArrowDown` stepping, with leading-zero normalization across numeric inputs), and arbitrary polymorphic `customTags` via the dynamic key/value tag builder with common football key presets (`hashMark`, `personnelPackage`, `coverageShell`, `front`, `motion`, `redZone`, `result`) and removable tag chips. Plays of `15+` yards are automatically flagged `[Explosive]`, and custom tags render inline on the timeline.
- **MongoDB Tendency Aggregation**: Server-side `$match` → `$unwind` → `$addFields` (`$switch` Down & Distance buckets: `1st & 10`, `Short (1-3)`, `Medium (4-6)`, `Long (7+)`) → `$group` → `$project` → `$sort` pipeline computes play count, average yards per play, and explosive plays per `(Formation, PlayType, Down, DistanceBucket)` with live dual down filtering (`All Downs`, `1st`–`4th`) across both the tendencies table and logged play timeline, backed by compound index `ix_team_date_playtype`.
- **WCAG 2.2 Level AA Accessibility**: Focus-scoped single-key shortcuts (`R`/`P`/`A` and `Shift+R/P/A`, plus `R — Run` / `P — Pass` / `A — Play Action` option prefixes for open native selects) + global `Alt+Shift+R/P/A`, first-Tab `"Skip to main content"` link, distinct `banner` / `main` / `region` landmarks, keyboard-scrollable tendencies table (`tabIndex={0}`), verified `>= 4.5:1` text and `>= 3.0:1` border/focus contrast, Label in Name (`Delete`, `Remove`), `>= 24×24px` target sizes, and zero horizontal overflow down to `320px`.

---

## Quickstart: Run the App with Real Data (Docker)

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running)
- *(For local non-Docker dev & running test suites)* [.NET 10 SDK](https://dotnet.microsoft.com/) and [Node.js 22+](https://nodejs.org/)

### 1. Launch the Full Stack
From the repository root:

```powershell
docker compose up -d --build
```

This starts the stack in dependency order with health checks (plus a one-shot seeder):

| Service | Container | URL / Port | Role |
|---|---|---|---|
| `mongodb` | `hudl-film-mongo` | `localhost:27017` | MongoDB 7 single-node replica set (`rs0`, `film_tagger.games` & `film_tagger.teams`) |
| `mongo-seed` | `hudl-film-mongo-seed` | _(one-shot)_ | Idempotent `mongosh` seeder (`seed-mongo.js` + `seed-games.json`) that runs after `rs0` elects a primary |
| `api` | `hudl-film-api` | `http://localhost:8080` | .NET 10 minimal Web API (REST + `/graphql` Nitro IDE; `/health/live` & `/health/ready` probes; OpenTelemetry tracing/metrics, JSON logs, `X-Correlation-Id`) |
| `web` | `hudl-film-ui` | `http://localhost:5173` | Nginx serving the production React + Tailwind bundle wired to `http://localhost:8080` |

Verify all containers are healthy:

```powershell
docker compose ps
Invoke-RestMethod http://localhost:8080/health/live
Invoke-RestMethod http://localhost:8080/health/ready
```

### 2. Use the App with Real Seeded & Custom Data
1. Open **http://localhost:5173** in your browser.
2. On first launch, MongoDB is pre-seeded from [`backend/src/HudlFilmTagger.Api/Data/seed-games.json`](backend/src/HudlFilmTagger.Api/Data/seed-games.json) with **3 teams**, **5 games**, and **34 play events** across all 4 downs, quarters 1–4 + overtime (`Q5`), negative/zero/explosive plays, and rich polymorphic `customTags` (`hashMark`, `personnelPackage`, `coverageShell`, `front`, `motion`, `redZone`, `result`).
3. **Add your own real game**: Click **`+ New Game`**, enter your Team ID, Opponent, and Game Date, and click **`Create Game`**. It saves directly to MongoDB and selects the new game.
4. **Load real game film**: Paste any YouTube URL (e.g., `https://www.youtube.com/watch?v=...` or `https://youtu.be/...`) into **YouTube Film URL** and click **`Load Film`**.
5. **Tag plays & analyze tendencies**: Enter play details (or use `Alt+Shift+R/P/A` to switch Run / Pass / Play Action), click **`Log Play Tag`**, filter tendencies by down (`1st`–`4th`), click **`Jump to Xs`** to seek the video, and refresh the page to confirm persistence in MongoDB.

### 3. Inspect Real Data in MongoDB or Reset Seed Data
Query live documents in MongoDB directly:

```powershell
docker exec hudl-film-mongo mongosh --quiet --eval "db.getSiblingDB('film_tagger').games.find().pretty()"
```

Stop containers (preserving your MongoDB volume):

```powershell
docker compose down
```

Wipe the MongoDB volume and re-seed fresh from `seed-games.json`:

```powershell
docker compose down -v
docker compose up -d --build
```

---

## Developing with Docker

### Option A: Rebuild Only What Changed (Full Docker)
When iterating inside containers without restarting MongoDB:

```powershell
# Rebuild & restart just the frontend UI container
docker compose up -d --build web

# Rebuild & restart just the .NET API container
docker compose up -d --build api

# Stream logs
docker compose logs -f api web
```

### Option B: Hybrid Local Dev (MongoDB in Docker + Live Reload API & Vite HMR)
For the fastest edit-refresh loop while using real MongoDB persistence:

1. Start only MongoDB in Docker:
   ```powershell
   docker compose up -d mongodb
   ```
2. Run the .NET 10 API locally with hot reload on port `8080` (connects to `mongodb://localhost:27017/?directConnection=true` via `appsettings.json`):
   ```powershell
   dotnet watch --project backend/src/HudlFilmTagger.Api run --urls http://localhost:8080
   ```
3. Run the Vite dev server locally with HMR on port `5173` (defaults `VITE_API_BASE_URL` to `http://localhost:8080`):
   ```powershell
   npm --prefix frontend run dev
   ```
   *(Make sure the Docker `api` and `web` containers are stopped first with `docker compose stop api web` so ports `8080` and `5173` are free.)*

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
|---|---|---|
| `Tab` (from top of page) | Global | Reveals **Skip to main content** link (`Enter` focuses `#main-content`) |
| `Alt+Shift+R` | Global (works inside inputs) | Set Play Type to **Run** |
| `Alt+Shift+P` | Global (works inside inputs) | Set Play Type to **Pass** |
| `Alt+Shift+A` | Global (works inside inputs) | Set Play Type to **Play Action** |
| `R` / `P` / `A` (or `Shift+R/P/A`) | Focused on **Play Type** select (closed or open dropdown; WCAG 2.1.4) | Set Play Type to **R — Run** / **P — Pass** / **A — Play Action** |
| `ArrowUp` / `ArrowDown` | Focused on **Yards Gained** spinbutton | Increment / decrement yardage by `1` (supports negative values) |
| `Enter` | Focused on **Tag Key** / **Tag Value** | Advance to **Tag Value** or queue the custom tag chip without submitting the play |

---

## REST API Reference (`http://localhost:8080`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health/live` | Liveness probe — returns `200 OK` (`probe: "live"`) as long as the API process is responsive, independent of MongoDB |
| `GET` | `/health/ready` | Readiness probe — verifies MongoDB `rs0` writable-primary status via `{ hello: 1 }` (`200 OK` or `503 Service Unavailable`) |
| `GET` | `/health` | Backward-compatible alias for `/health/ready` |
| `GET` | `/api/games?teamId={id}` | Lists all games ordered by `gameDate` descending (optional `teamId` filter) |
| `GET` | `/api/games/{gameId}` | Fetches a single game breakdown (`404` for missing or invalid `ObjectId`) |
| `DELETE` | `/api/games/{gameId}` | Deletes a single game breakdown (`204 No Content` or `404 Not Found`) |
| `POST` | `/api/games` | Creates a new `GameBreakdown` with optional validated `filmUrl` (`201 Created` with `Location` header, or `400 Bad Request` on invalid YouTube URL) |
| `PATCH` | `/api/games/{gameId}/film` | Validates, normalizes, and persists (or clears with `null`) the game's YouTube `filmUrl` (`200 OK`, `400 Bad Request`, or `404 Not Found`) |
| `POST` | `/api/games/{gameId}/events` | Appends a `PlayEvent`, auto-generates `eventId` if empty, and flags `isExplosive` when `yardsGained >= 15` (`201 Created`) |
| `DELETE` | `/api/games/{gameId}/events/{eventId}` | Removes a play event from a game (`204 No Content` or `404 Not Found`) |
| `GET` | `/api/teams` | Lists persisted teams merged with any `teamId` present on games, sorted alphabetically |
| `POST` | `/api/teams` | Creates a persisted team in `film_tagger.teams` (`201 Created`, `400 Bad Request` on blank `teamId`, or `409 Conflict` on duplicate) |
| `DELETE` | `/api/teams/{teamId}` | Cascade-deletes a team and all of its games inside a MongoDB multi-document ACID transaction (`204 No Content` or `404 Not Found`) |
| `GET` | `/api/teams/{teamId}/tendencies?down={1-4}` | Runs MongoDB aggregation pipeline grouped by `(formation, playType, down, distanceBucket)`, sorted by `playCount` descending |

---

## GraphQL API Reference (`http://localhost:8080/graphql`)

The API serves a **HotChocolate** GraphQL endpoint alongside REST over the exact same `GameBreakdownRepository`, `TeamRepository`, `YouTubeUrlValidator`, and MongoDB `rs0` ACID transactions. Open **`http://localhost:8080/graphql`** in your browser to explore the schema and run queries in the built-in **Nitro** GraphQL IDE.

| Type | Operation | Description |
|---|---|---|
| **Query** | `teams` | Lists all teams; nested `games` field resolves via `GamesByTeamDataLoader` (1 batched MongoDB `$in` query — zero N+1) |
| **Query** | `games(teamId)` / `game(id)` | Lists games (optional `teamId` filter) or fetches a single game by `ObjectId` |
| **Query** | `teamTendencies(teamId, down)` | Runs the server-side MongoDB tendency aggregation pipeline |
| **Mutation** | `createTeam(input)` / `deleteTeam(teamId)` | Creates a team (`BAD_USER_INPUT` / `CONFLICT`) or cascade-deletes team + games inside an `rs0` ACID transaction |
| **Mutation** | `createGame(input)` / `deleteGame(id)` / `updateGameFilmUrl(gameId, filmUrl)` | Manages games and validates/normalizes YouTube film URLs |
| **Mutation** | `tagPlay(gameId, input, downFilter)` / `deletePlay(gameId, eventId, downFilter)` | Appends (with `customTags` & auto `isExplosive`) or deletes a play and returns refreshed `tendencies` in a single round trip |

Example query showcasing `GamesByTeamDataLoader` batching:

```graphql
query {
  teams {
    teamId
    name
    games {
      id
      opponent
      gameDate
    }
  }
}
```

---

## Test Suite Inventory (93 Automated Tests)

### 1. Backend Integration Tests — **23 tests** (xUnit + `Testcontainers.MongoDb` + `WebApplicationFactory`)
Requires Docker running (spins up an ephemeral `mongo:7.0` replica-set container automatically; never touches your local `hudl-film-mongo` database).

```powershell
dotnet test backend/HudlFilmTagger.slnx
```

| File | Tests | What It Covers |
|---|---|---|
| [`backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownAnalyticsTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownAnalyticsTests.cs) | 7 | Compound index creation (`ix_team_date_playtype`), 3rd-down filtered aggregation, unfiltered aggregation ordering & empty downs, `GetGamesAsync` team filtering & descending date order, `GetGameByIdAsync` / `AppendPlayEventAsync` / `DeletePlayEventAsync` with `customTags` and malformed `ObjectId` guards, Extended JSON `seed-games.json` ingestion & multi-team/multi-down aggregation, and multi-document ACID transaction rollback & atomic commit in `DeleteTeamAsync` |
| [`backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownApiEndpointTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GameBreakdownApiEndpointTests.cs) | 7 | `GET /health`, full HTTP CRUD + tendencies lifecycle (`POST /api/games`, `GET`, `DELETE /api/games/{gameId}`, `POST /events` with auto `eventId` & `isExplosive`, `?down=3`/`?down=4`, `DELETE` `204`/`404`, direct Testcontainer DB verification), CORS header for `http://localhost:5173`, `filmUrl` creation/normalization/sharing/PATCH updates/clearing/validation, and `GET`/`POST`/`DELETE /api/teams` creation, deduplication (`409`), game-team merging, and cascade deletion |
| [`backend/tests/HudlFilmTagger.IntegrationTests/GraphQLApiTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/GraphQLApiTests.cs) | 3 | Full `/graphql` query & mutation lifecycle (typed `BAD_USER_INPUT`/`CONFLICT`/`NOT_FOUND` errors, `filmUrl` normalization, polymorphic `customTags`, single-round-trip `tagPlay`/`deletePlay` + inline `tendencies`, `rs0` transactional `deleteTeam`), MongoDB `CommandStartedEvent` spy proving `GamesByTeamDataLoader` batches nested `Team.games` into a single `$in` query (zero N+1), and REST + GraphQL side-by-side state coexistence |
| [`backend/tests/HudlFilmTagger.IntegrationTests/SeedMongoScriptTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/SeedMongoScriptTests.cs) | 1 | Executes `seed-mongo.js` via `mongosh` against a live `mongo:7.0` replica set to verify 5 seeded games (34 plays), 3 seeded teams, Extended JSON `DateTime`/`ObjectId` deserialization, and idempotent re-run skipping |
| [`backend/tests/HudlFilmTagger.IntegrationTests/ObservabilityAndProbesTests.cs`](backend/tests/HudlFilmTagger.IntegrationTests/ObservabilityAndProbesTests.cs) | 5 | Split `/health/live` vs. `/health/ready` (`rs0` `isWritablePrimary` metadata and `200` live / `503` ready behavior when MongoDB is unreachable), `X-Correlation-Id` generation/echo/sanitization/CORS exposure, OpenTelemetry distributed spans (ASP.NET Core, HotChocolate, MongoDB driver, custom repository spans) & custom `Meter` counters/histograms, and structured JSON logging scope correlation |

### 2. Frontend Unit, Component & Accessibility Tests — **44 tests** (Vitest + Testing Library + `axe-core`)
Runs fast offline in `jsdom` (no Docker needed).

```powershell
npm --prefix frontend run test
npm --prefix frontend run test:watch   # Watch mode
npm --prefix frontend run lint         # ESLint (React 19 hooks + TypeScript)
npm --prefix frontend run build        # tsc -b + Vite production bundle
```

| File | Tests | What It Covers |
|---|---|---|
| [`frontend/src/api/filmTaggerApi.test.ts`](frontend/src/api/filmTaggerApi.test.ts) | 10 | `listGames`, `createGame`, `deleteGame` (`204`/`404`/500), `listTeams`, `createTeam`, `deleteTeam` (`204`/`404`/500), `updateGameFilmUrl` (`PATCH`), `appendPlayEvent`, `deletePlayEvent` (`204`/`404`/500), `getTeamTendencies` URL encoding & query params, `AbortSignal`, and HTTP error formatting |
| [`frontend/src/App.test.tsx`](frontend/src/App.test.tsx) | 12 | Live API loading, **Team:** dropdown filtering, `+ New Team` creation with duplicate validation, `Delete Team` confirmation + cascade delete, `Delete Game` confirmation + tendency refresh, down filtering (tendencies + timeline), error alert + `Retry` recovery, `+ New Game` creation/toggle + optional `filmUrl` validation + `aria-expanded`/`aria-controls`, per-game `filmUrl` switching & persistence, tagging & deleting plays, empty-games state, top-level `banner`/`main`/`region` landmarks + first-Tab skip link, zero inline styles, and WCAG AA contrast/focus/reflow/target-size classes |
| [`frontend/src/components/FilmTimelineTagger.test.tsx`](frontend/src/components/FilmTimelineTagger.test.tsx) | 11 | Focus-scoped `R/P/A` + global `Alt+Shift+R/P/A` (WCAG 2.1.4) without hijacking typing or `Ctrl`/`Meta` shortcuts, all 4 YouTube URL formats + raw ID + inline `aria-invalid`/`aria-describedby` validation, `initialFilmUrl` + `onSaveFilmUrl` persistence & error states, numeric leading-zero & negative yards normalization + blur fallbacks, dynamic polymorphic `customTags` builder (presets, validation, removal, pending tag merge, hotkey safety), form submission (`timestampMs`, `isExplosive`, `"Saving..."` disabled state, error status), empty-filter timeline state, timestamp jumping with video scroll/focus & no-film fallback, `aria-busy`, Label in Name (`Delete`, `Remove`), zero inline styles, and target-size/focus classes |
| [`frontend/src/test/accessibility.test.tsx`](frontend/src/test/accessibility.test.tsx) | 9 | Automated `axe-core` WCAG 2.0/2.1/2.2 Level A & AA scans (0 violations) across loaded App, expanded `+ New Game`, expanded `+ New Team`, expanded `Delete Team` and `Delete Game` confirmations, API error alert, empty-games state, invalid YouTube URL + updating tendencies, and queued `customTags` + custom tag validation error |
| [`frontend/src/styles/wcagContrast.test.ts`](frontend/src/styles/wcagContrast.test.ts) | 2 | Exact OKLCH → linear sRGB WCAG 2.1 relative luminance calculations asserting `>= 4.5:1` for all 14 text pairs (SC 1.4.3) and `>= 3.0:1` for all 7 UI border/focus pairs (SC 1.4.11 & 2.4.7) |

### 3. Frontend E2E Tests — **26 tests** (Playwright in Real Chromium)
Automatically starts Vite on `127.0.0.1:4173` and uses a stateful in-memory API route mock (no Docker needed).

```powershell
# Run all 26 E2E tests headless
npm --prefix frontend run test:e2e

# Launch Playwright's interactive visual Test Explorer UI
npm --prefix frontend run test:e2e -- --ui

# Watch Chrome run visibly (headed) or run a single spec
npm --prefix frontend run test:e2e -- --headed
npm --prefix frontend run test:e2e -- e2e/mobile-responsiveness.spec.ts
```

| File | Tests | What It Covers |
|---|---|---|
| [`frontend/e2e/game-management.spec.ts`](frontend/e2e/game-management.spec.ts) | 5 | Multi-game switching across teams, `+ New Game` creation + reload persistence, empty-database bootstrapping into first play tag, **Team:** dropdown filtering + `+ New Team` persistence, `Delete Team` confirmation + cascade delete persistence, and `Delete Game` confirmation + tendency recalculation persistence |
| [`frontend/e2e/film-tagging-and-tendencies.spec.ts`](frontend/e2e/film-tagging-and-tendencies.spec.ts) | 4 | Non-explosive (`14 yds`) vs. explosive (`15 yds`) tagging, `"Saving..."` disabled state, `customTags`, reload persistence, 4th-down filtering, deletion, all YouTube URL formats + inline error recovery, **Jump to Xs** iframe seeking + scroll-into-view, leading-zero & negative yards input handling, and dynamic polymorphic `customTags` creation, removal, and reload persistence |
| [`frontend/e2e/keyboard-and-accessibility.spec.ts`](frontend/e2e/keyboard-and-accessibility.spec.ts) | 4 | First-Tab visible Skip link → `#main-content` focus, focus-scoped `R/P/A` & `Shift+R/P/A` + global `Alt+Shift+R/P/A`, full keyboard-only play tagging without mouse clicks, and live Chromium `axe-core` WCAG 2.2 AA scans (including real CSS `color-contrast` and 320px `scrollable-region-focusable`) across 5 states |
| [`frontend/e2e/error-handling.spec.ts`](frontend/e2e/error-handling.spec.ts) | 7 | `GET /api/games` 503 + Retry recovery, `POST /api/games` 500 + retry, `POST /events` 500 without timeline corruption, `DELETE` 500 vs. graceful `404`, tendencies 500 recovery, `DELETE /api/teams` 500 + retry, and `DELETE /api/games/{id}` 500 + retry |
| [`frontend/e2e/mobile-responsiveness.spec.ts`](frontend/e2e/mobile-responsiveness.spec.ts) | 6 | Zero horizontal overflow (`scrollWidth <= innerWidth`), vertical mobile stacking, ~16:9 video sizing, bounded table scroll, and `>= 24×24px` rendered bounding boxes at `320px`, `375px`, and `390px`; mobile interactive tagging flow at `375px`; and `768px` tablet / `1280px` desktop 4-column responsive grids |

---

## Project Organization

```text
hudl-game-film-tagger/
├── .github/workflows/ci.yml                   # GitHub Actions CI (backend, frontend, E2E, Docker smoke)
├── docker-compose.yml                         # MongoDB 7, .NET 10 API, and Nginx web stack
├── AGENTS.md & CLAUDE.md                      # Shared coding, testing, git, and WCAG 2.2 AA instructions
├── backend/
│   ├── HudlFilmTagger.slnx                    # .NET 10 solution file
│   ├── src/HudlFilmTagger.Api/
│   │   ├── Program.cs                         # Minimal Web API, REST + /graphql, MongoDB DI, CORS, /health
│   │   ├── GraphQL/
│   │   │   ├── Query.cs                       # GraphQL queries (teams, games, game, teamTendencies)
│   │   │   ├── Mutation.cs                    # GraphQL mutations (teams, games, filmUrl, tagPlay, deletePlay)
│   │   │   ├── TeamTypeExtensions.cs          # Extends Team with batched `games` field
│   │   │   ├── GamesByTeamDataLoader.cs       # BatchDataLoader ($in) preventing N+1 queries
│   │   │   └── GraphQLTypes.cs                # GraphQL input & payload records
│   │   ├── domain/
│   │   │   ├── GameBreakdown.cs               # GameBreakdown, PlayEvent, FormationTendencyDto
│   │   │   ├── Team.cs                        # Team document & CreateTeamRequest DTO
│   │   │   └── YouTubeUrlValidator.cs         # Strict YouTube URL / 11-char ID normalization
│   │   ├── Infrastructure/
│   │   │   ├── GameBreakdownRepository.cs     # MongoDB CRUD & tendency aggregation pipeline
│   │   │   ├── TeamRepository.cs              # Team persistence, merge listing & cascade delete
│   │   │   ├── MongoIndexInitializer.cs       # Startup IHostedService for MongoDB indexes
│   │   │   └── Observability/
│   │   │       ├── FilmTaggerTelemetry.cs     # OpenTelemetry ActivitySource & custom Meter metrics
│   │   │       ├── CorrelationIdMiddleware.cs # X-Correlation-Id propagation & structured request logs
│   │   │       ├── MongoReadinessHealthCheck.cs # MongoDB rs0 writable-primary readiness check
│   │   │       └── HealthCheckResponseWriter.cs # Consistent JSON probe payload writer
│   │   ├── Data/
│   │   │   ├── seed-games.json                # Extended JSON ($oid / $date) seed dataset
│   │   │   └── seed-mongo.js                  # Idempotent mongosh seeder for replica-set mongo-seed service
│   │   ├── appsettings.json                   # Default local MongoDB & OTLP config
│   │   └── Dockerfile                         # Multi-stage .NET 10 SDK/ASP.NET build (non-root)
│   └── tests/HudlFilmTagger.IntegrationTests/
│       ├── GameBreakdownAnalyticsTests.cs     # Repository & MongoDB aggregation tests
│       ├── GameBreakdownApiEndpointTests.cs   # HTTP REST API & CORS integration tests
│       ├── GraphQLApiTests.cs                 # GraphQL queries/mutations, DataLoader spy & REST coexistence tests
│       ├── SeedMongoScriptTests.cs            # Replica-set mongosh seeding & idempotency test
│       └── ObservabilityAndProbesTests.cs     # Cloud probes, correlation ID, OTel spans/metrics & logging tests
└── frontend/
    ├── Dockerfile & nginx.conf                # Multi-stage Node 22 + Nginx 1.27 SPA build
    ├── vite.config.ts / vitest.config.ts / playwright.config.ts
    ├── src/
    │   ├── App.tsx (+ App.test.tsx)           # Team/game selectors, + New Team/Game, delete confirms
    │   ├── api/filmTaggerApi.ts (+ .test.ts)  # Typed REST client for backend endpoints
    │   ├── components/FilmTimelineTagger.tsx (+ .test.tsx) # Video, tagger, customTags, tendencies, timeline
    │   ├── utils/youtube.ts                   # Strict client-side YouTube URL / video ID parser
    │   ├── styles/wcagContrast.test.ts        # Automated WCAG 2.1 luminance contrast tests
    │   ├── test/accessibility.test.tsx        # Automated axe-core WCAG 2.2 A/AA tests
    │   └── index.css                          # Tailwind CSS v4 + dark base layer
    └── e2e/
        ├── helpers/mockApi.ts                 # Stateful Playwright API route mock
        ├── game-management.spec.ts
        ├── film-tagging-and-tendencies.spec.ts
        ├── keyboard-and-accessibility.spec.ts
        ├── error-handling.spec.ts
        └── mobile-responsiveness.spec.ts
```

---

## What's Next

1. **Architecture Decision Records & Contributor Docs**: Add `docs/adr/` documenting key system trade-offs (embedded play events, `rs0` transactions, side-by-side GraphQL/REST, WCAG 2.2 AA hotkeys) alongside `CONTRIBUTING.md` and `.github/pull_request_template.md` for onboarding and code-review standards.
2. **Modularize Frontend State & Components**: Introduce a `FilmTaggerContext` provider for shared domain state (games, teams, tendencies, and mutually exclusive header panels), consolidate play-tagging draft state with `useReducer`, and extract focused subcomponents (`HeaderBar`, `NewTeamForm`, `NewGameForm`, `DeleteConfirmBanner`, `FilmPlayerBar`, `PlayTaggerForm`, `CustomTagsBuilder`, `TendenciesTable`, and `PlayTimeline`) with dedicated unit, component, and accessibility tests.
3. **Live YouTube Player API & Auto-Timestamp Capture**: Integrate the YouTube IFrame Player API to capture the video's current playback second directly into **Timestamp (sec)**, seek seamlessly without reloading the iframe, and add keyboard playback controls (`±5s` skip and play/pause).
4. **Inline Play Editing**: Add `PATCH /api/games/{gameId}/events/{eventId}` and inline timeline edit controls so coaches can update formations, yardage, play types, and polymorphic `customTags` on logged plays without deleting and re-creating them.
5. **Custom Tag Filtering & Scouting Analytics**: Extend the MongoDB tendency aggregation pipeline and UI filters to slice opponent tendencies and the play timeline by polymorphic `customTags` (such as `coverageShell`, `hashMark`, `personnelPackage`, or `redZone`).
6. **Visual Tendency Charts & Scouting Summary**: Pair the tabular breakdown with WCAG-accessible visual charts (Run vs. Pass split, yards per play by formation, and explosive-play rate across Down & Distance buckets).
