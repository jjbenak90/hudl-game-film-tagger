# Project Instructions — Hudl Game Film Tagger

## Stack & Key Commands
- **Backend**: .NET 10 minimal Web API (`backend/src/HudlFilmTagger.Api`) + MongoDB 7 (`MongoDB.Driver`) + xUnit & Testcontainers integration tests (`backend/tests/HudlFilmTagger.IntegrationTests`).
- **Frontend**: React 19 + TypeScript 6 + Vite 8 + Tailwind CSS v4 (`frontend/`), tested with Vitest + Testing Library + `axe-core` and Playwright E2E (`frontend/e2e/`).
- **Commands**:
  - Backend tests: `dotnet test backend/HudlFilmTagger.slnx`
  - Frontend lint & build: `npm --prefix frontend run lint` and `npm --prefix frontend run build`
  - Frontend unit/component/a11y tests: `npm --prefix frontend run test`
  - Playwright E2E tests: `npm --prefix frontend run test:e2e` (interactive UI: `npm --prefix frontend run test:e2e -- --ui`)
  - Full Docker stack: `docker compose up -d --build`

## Git, Workflow & Definition of Done
- Use **Conventional Commits** (`feat(...)`, `fix(...)`, `refactor(...)`, `test(...)`, `style(...)`, `chore(...)`, `docs(...)`).
- Always wait for explicit user approval before running `git commit` or `git push`.
- When splitting a large change or stash into multiple commits, propose the commit plan first and wait for explicit approval before staging or committing.
- Keep changes and commits atomic and focused on the requested item rather than batching unrelated changes.
- **Comprehensive Tests Required on Every Code Commit**: Every code commit (excluding documentation-only `docs(...)` commits) must include comprehensive automated tests at **every layer of the stack affected by the change**:
  - **Unit tests**: Pure helpers, reducers, validators, utilities, and API clients.
  - **React component & context tests**: Component rendering, state transitions, hooks/providers, user interactions, and edge/error states (Vitest + Testing Library).
  - **Backend integration tests**: Repository/MongoDB queries, indexes, aggregation pipelines, HTTP endpoints, status codes, and validation (xUnit + Testcontainers + `WebApplicationFactory`).
  - **End-to-end (E2E) tests**: Real Chromium user flows, persistence across reload, error recovery, and responsive layouts (Playwright).
  - **Accessibility & visual/contrast tests**: Automated `axe-core` WCAG 2.2 AA scans (jsdom and live Chromium), keyboard navigation/shortcuts, focus management, ARIA states, and WCAG contrast ratio checks (`wcagContrast.test.ts`), plus any other applicable test types (e.g., security, edge-case, or regression tests).
- **Verification Gate**: Before proposing a commit, run the relevant checks:
  - Frontend changes: `npm --prefix frontend run lint`, `build`, `test`, and `test:e2e`.
  - Backend changes: `dotnet test backend/HudlFilmTagger.slnx`.
- Never commit build artifacts or test outputs (`bin/`, `obj/`, `node_modules/`, `dist/`, `playwright-report/`, `test-results/`).
- **UI Minimalism**: Avoid adding extra UI chrome (like unrequested settings toggles or checkboxes) when a cleaner native or focus-scoped solution exists; ask before making UX trade-offs.

## Frontend Rules (React 19, TypeScript 6, Tailwind v4)
- **React 19 & ESLint**: Never call `setState` synchronously inside `useEffect` (`react-hooks/set-state-in-effect`); perform async fetches in effects with `AbortController` cleanup and update state only in async continuations.
- **TypeScript Strictness**: Respect `verbatimModuleSyntax: true` (`import type ...`) and keep zero unused locals or parameters (`noUnusedLocals`, `noUnusedParameters`).
- **Tailwind CSS v4**:
  - Use utility classes; do **not** add inline `style={{ ... }}` attributes in React components.
  - Keep `color-scheme: dark;` on `:root` so native `<input type="date">` icons and `<select>` menus remain high-contrast.
  - Place global element defaults inside `@layer base` in `frontend/src/index.css` so Tailwind utilities (such as `disabled:cursor-not-allowed`) always win in the cascade.

## Frontend Testing Rules
- Add comprehensive tests for every behavioral, accessibility, or UI change.
- **Vitest + Testing Library (`frontend/src/**/*.test.{ts,tsx}`)**:
  - Always prefer `findBy*` queries over `getBy*` queries.
  - Prefer **`findByRole`** above all other queries (use `queryByRole` / `queryBy*` only for `.not.toBeInTheDocument()` assertions).
  - Always prefer **`userEvent`** over `fireEvent`; only use `fireEvent` when `userEvent` cannot perform the interaction.
- **Playwright E2E (`frontend/e2e/**/*.spec.ts`)**:
  - Prefer role-based locators (`page.getByRole(...)`).
  - Keep API route mocks stateful and resilient to React `<StrictMode>` double-mounts (use boolean flags rather than fragile one-shot failure counters on initial `GET` requests).
  - Maintain mobile responsiveness coverage across `320px`, `375px`, `390px`, `768px`, and `1280px` viewports and live Chromium `axe-core` WCAG 2.2 AA checks.

## Backend Rules (.NET 10, MongoDB & Docker)
- Keep `backend/src/HudlFilmTagger.Api/Program.cs` clean — expose internal types to `HudlFilmTagger.IntegrationTests` via `<InternalsVisibleTo Include="HudlFilmTagger.IntegrationTests" />` in `HudlFilmTagger.Api.csproj` rather than adding `public partial class Program;`.
- In `WebApplicationFactory<Program>` tests, override `MongoDb:*` configuration using `builder.UseSetting(...)` (not `ConfigureAppConfiguration`) so top-level `Program.cs` always binds to the ephemeral Testcontainer and never touches `localhost:27017`.
- Guard MongoDB `ObjectId` parameters with `ObjectId.TryParse` before querying or updating.
- **Docker & MongoDB Seeding**:
  - Keep `seed-mongo.js` (`mongosh` + `EJSON.parse`) run via the one-shot `mongo-seed` service after `mongodb` (`rs0`) is healthy rather than `.sh` scripts or `/docker-entrypoint-initdb.d/` (which runs before replica-set initiation and avoids Windows CRLF issues), and use Extended JSON (`$oid` / `$date`) in `seed-games.json` so `MongoDB.Driver` deserializes `DateTime` cleanly.
  - Pass `VITE_*` variables to the `web` container via Docker build `args`, not runtime `environment`.

## Styling & Accessibility (WCAG 2.2 Level AA Required)
- All UI changes must conform to **WCAG 2.2 Level AA**:
  - **Text contrast (`>= 4.5:1`)**: Use `text-slate-950` on `bg-orange-500` / `bg-orange-400` buttons, and `placeholder:text-slate-400` on dark inputs.
  - **Non-text & focus contrast (`>= 3.0:1`)**: Use `border-slate-500` (or higher) on interactive controls and `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400` on all focusable elements; never remove outlines with `focus:outline-none`.
  - **Label in Name (SC 2.5.3)**: Any control with an `aria-label` must include its visible button text.
  - **Character Key Shortcuts (SC 2.1.4)**: Scope single-key shortcuts (`R`/`P`/`A`) to the focused control; global shortcuts must use non-printable modifiers (`Alt+Shift+...`).
  - **Landmarks & Bypass Blocks (SC 1.3.1, 2.4.1)**: Keep `<header>` (`banner`) and `<main id="main-content" tabIndex={-1}>` (`main`) as top-level siblings with a first-Tab `"Skip to main content"` link.
  - **Programmatic States (SC 3.3.1, 4.1.2)**: Wire inline field errors with `aria-invalid` + `aria-describedby`, disclosure toggles with `aria-expanded` + `aria-controls`, and async regions with `aria-busy`.
  - **Reflow & Keyboard Scrolling (SC 1.4.10, 2.1.1)**: Prevent page-level horizontal overflow at `320px` width (`min-w-0 max-w-full`), and make horizontally scrollable table containers keyboard-focusable (`tabIndex={0}`, `role="region"`, `aria-label`).
  - **Target Size (SC 2.5.8)**: Ensure all buttons and selects meet `>= 24×24 CSS px` (`min-h-8` / `min-h-9`).

## Safety & Security
- Keep YouTube embeds on `youtube-nocookie.com` and validate video IDs strictly against `/^[a-zA-Z0-9_-]{11}$/`.
- Never run destructive operations (`git push --force`, `git reset --hard`, `docker compose down -v`, or broad MongoDB deletes) without explicit user confirmation.
