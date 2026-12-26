# Wegmarkerl: notes for contributors and coding agents

Wegmarkerl is a self-hosted, multi-user travel planner.
- **Frontend:** React 19, Vite, TypeScript, Tailwind v4, MapLibre GL JS, as a PWA.
- **Backend:** .NET 10, ASP.NET Core and EF Core.
- **Database:** PostgreSQL in production, SQLite in tests and in the Android app.
- **Android app:** the same backend and frontend inside a .NET for Android shell, see [`docs/ANDROID.md`](docs/ANDROID.md).

These rules apply to humans and AI coding agents alike. `CLAUDE.md` only points here.

## Layout

- `backend/` holds a flat 4-layer solution, `Wegmarkerl.sln`. A project may only reference the layers to its right:
  `Wegmarkerl.API` → `Wegmarkerl.Businesslogic` → `Wegmarkerl.DataAccess` → `Wegmarkerl.Entities`.
  `ProjectStructureTests` enforces this.
  - `Wegmarkerl.Entities` holds entities, `Enums/`, `DTOs/` and `Helpers/` (`DtoMapper`, `PatchField`, `DefaultCategories`). It uses the BCL only, with no package or project references.
  - `Wegmarkerl.DataAccess` holds the DbContext and its interface, entity configurations, `Persistence/Migrations/` and the settings store.
  - `Wegmarkerl.Businesslogic` holds `Services/`, `Rules/`, `Helpers/` and the external providers (`Auth/`, `Geocoding/`, `Google/`, `Routing/`, `Security/`, `Storage/`, `Weather/`).
  - `Wegmarkerl.API` holds controllers, middleware and `Program.cs`, which calls `AddWegmarkerlDataAccess`, then `AddWegmarkerlBusinesslogic`.
  - `Wegmarkerl.Businesslogic.Tests` has the unit tests. `Wegmarkerl.Integration.Tests` runs the whole API on SQLite through `WegmarkerlWebApplicationFactory`.
  - `Wegmarkerl.DataAccess.Sqlite` holds only the SQLite migrations for the Android app.
- `android/` has the Android app: `Wegmarkerl.Mobile` (all logic, no Android needed), `Wegmarkerl.Mobile.Tests` and `Wegmarkerl.Android` (the shell). It is not part of `Wegmarkerl.sln`.
- `frontend/src` is split into:
  - `app` (shell, providers) and `pages` (routes).
  - `components`, with shadcn/ui primitives in `components/ui`.
  - `theme` (design tokens and ThemeProvider), `i18n` (EN/DE) and `lib` (API client, types, helpers).
  - Imports use the `@/` alias.
- `deploy/` has the Docker Compose file and `.env.example` for self-hosting.
- `docs/` has the API contract, feature dependency map (`DEPENDENCIES.md`), deployment notes, external services and screenshots.
- `.github/` has the CI workflow (build and test), the container release to GHCR, and the Dependabot config.

## Run it locally

1. Start PostgreSQL. The default connection string is in `backend/Wegmarkerl.API/appsettings.json`; it expects user, password and database `wegmarkerl` on `localhost:5432`.
2. Backend: `cd backend && ASPNETCORE_URLS=http://localhost:8080 dotnet run --project Wegmarkerl.API`. Migrations run on startup. The first account needs the setup token that the startup log prints.
3. Frontend: `cd frontend && npm ci && npm run dev`. Vite serves on http://localhost:5173 and proxies `/api` to `localhost:8080`.

## Verification gate

Run `bash scripts/gate.sh` before every commit. It builds the backend and runs its unit and integration tests, typechecks, tests and builds the frontend, and tests the Android app's core. It does not build the APK; that needs Android tools (`scripts/build-android.sh`).
- For faster loops, use `bash scripts/gate.sh --backend`, `--frontend` or `--android`.
- Or run filtered tests: `dotnet test backend/Wegmarkerl.Integration.Tests --filter <Name>`, or `npx vitest run <path>`.

## UI Check

The config, login and flows are local working files and are not committed, so a fresh clone does not have them.

- **Run:** `ui-check` from the repo root. It reads `ui-check.config.mjs` (base URL, login, routes, ignored requests) and writes screenshots and `report.json` to `.ui-check/`.
- **App:** the dev setup from "Run it locally" (default `http://localhost:5173`). To check a built container, set `WAYMARK_UI_URL`, e.g. `http://127.0.0.1:18090` for the local demo container.
- **Login:** `docs/design/ui-check/login.mjs` signs in with `WAYMARK_UI_EMAIL` and `WAYMARK_UI_PASSWORD` from the environment. Never commit credentials. For the local demo instance, use the seeded accounts from the local seed script (`.work/screenshots/seed.py`, not committed). Otherwise ask the user for a test account. A fresh instance must finish the admin setup first.
- **Flows** for a feature live in `docs/design/<YYYY-MM-DD>-<topic>/flow.mjs`. List them under `flows` in the config.

## Conventions

- Keep `Wegmarkerl.Entities` free of framework dependencies.
- `frontend/src/i18n/en.json` and `de.json` must have identical keys and placeholders. German uses the informal "du".
- Serve the SPA fallback only when `context.GetEndpoint() is null`. Never use `MapFallback`.
- Every trip-scoped read or write is authorized through `ITripAuthorizationService` (`EnsureCanReadAsync`, `EnsureCanEditAsync`, `EnsureIsOwnerAsync`). That includes attachments, share links and invitations.
- Before changing a feature, setting, DTO, or shared component, check [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md) so coupled callers and invariants are updated together. Whenever a change adds, renames, or alters cross-file dependencies or shared component contracts, update `docs/DEPENDENCIES.md` in the same change.
- When an endpoint, request or response shape changes, update `docs/API_CONTRACT.md`. Add user-visible changes under `[Unreleased]` in `CHANGELOG.md`. Whenever changes make `README.md` outdated (features, default providers, Docker Compose setup, `.env` variables, or self-hosting options), update `README.md` as well.
- Commit AI instructions (`AGENTS.md`, `CLAUDE.md`) and global design sheets (`docs/design/global/`) only. Mockups, UI flows, plans, specs and decision notes stay local: `docs/design/*`, `ui-check.config.mjs` and `.work/` are gitignored. Committed code and tests must not import from them.
- Keep changes small and scoped. Don't swallow errors or loosen validation to get a build green.

## Security rules that must not regress

- **Outbound requests:** URLs for OIDC, routing, geocoding and tiles go through `OutboundUrlValidator`. Private addresses are blocked unless `AllowPrivateProviderUrls` is set, or the exact host is listed in `TrustedProviderHosts` (data providers only, never OIDC). Cloud metadata and link-local addresses are always blocked.
- **Uploads:** images pass through `ImageMetadataStripper`, which strips EXIF/XMP from JPEG, PNG and WebP, and comments and XMP from GIF. That applies to direct uploads and to trip ZIP imports.
- **Abuse limits:**
  - Routing provider calls draw on `RoutingCallBudget`: per user, plus an instance-wide ceiling.
  - Failed logins are limited by `LoginThrottle` per account and client network, with a per-account ceiling.
  - Rate-limit policies are defined in `Program.cs`.
- **First admin:** creating it requires the one-time setup token (`SetupTokenProvider`).
- **Android app:** a connected server's pages may show the app's state, open its pages and start an update, nothing else (`AppBridge`). The built-in server answers only requests with its access key (`SingleUserMode`).
- **Share links:** they only ever expose what `ShareScopeRules` allows. Private notes, packing lists, journal notes and member emails are never shared.

## Database migrations

- **Adding one:** add a migration with `dotnet ef migrations add <Name> --project Wegmarkerl.DataAccess --startup-project Wegmarkerl.DataAccess --output-dir Persistence/Migrations`, run from `backend/`.
  - This needs `Microsoft.EntityFrameworkCore.Design`. Add that package reference temporarily and remove it again before committing.
- **Both databases:** every model change needs a second migration for the Android app, with the same command and `--project Wegmarkerl.DataAccess.Sqlite --startup-project Wegmarkerl.DataAccess.Sqlite --output-dir Migrations`. When a migration changes data, do the same there. `SqliteMigrationTests` fails when the model and the SQLite migrations differ.
- **Order:** keep migration IDs strictly increasing. `MigrationModelSyncTests` checks that the model snapshot matches the entities and names the newest migration, so update its constants with every new migration.

## Testing notes

- **Integration test registration:**
  - The first registration on a fresh factory needs `SetupToken: TestSetup.Token`.
  - Tests that add members use `TestMembers.AddViaInvitationAsync`.
- **Routing:** it runs in a background queue. Before asserting on legs or on `FakeRouter.CallCount`, wait with `IRouteCalculationQueue.WaitForIdleAsync`.
  - Identical coordinates are served from a 20-minute route cache, so use distinct coordinates when a test counts provider calls.
- **What to test:** behaviour and boundaries (authorization, limits, empty and invalid input), not implementation details.
