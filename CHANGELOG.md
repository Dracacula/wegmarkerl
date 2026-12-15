# Changelog

All notable changes to Wegmarkerl will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Upgrade Policy

- Database migrations run automatically on container startup.
- Always back up your PostgreSQL database (`wegmarkerl_pgdata`) and uploads volume (`wegmarkerl_data`) before upgrading.
- Downgrading to an older release after a schema migration is **not supported**; restore from backup instead.

---

## [Unreleased]

## [0.1.2] - 2026-12-15

### Fixed
- The scratch map's country outlines (`frontend/public/data/countries.json`) were missing from the 0.1.0 and 0.1.1 images, so the Atlas could not load. A too broad `data/` ignore rule had dropped the file.

## [0.1.1] - 2026-12-15

### Security
- Updated EF Core / ASP.NET Core packages to 10.0.16, Npgsql to 10.0.4 and IdentityModel to 8.25, and pinned `Microsoft.Bcl.Cryptography` 10.0.16 (GHSA-jhxf-6qff-p2jg); frontend dependencies updated within their current major versions.
- GIF uploads lose comment and XMP/application blocks (the animation loop block is kept); GIFs that cannot be parsed are rejected.
- Routing calls share an instance-wide ceiling (`RateLimiting:RoutingGlobalPermitLimit`, `ROUTING_GLOBAL_LIMIT` in compose, default 60/min) on top of the per-user budget. *Recalculate day routes* now draws on both budgets for the whole day up front and answers 429 without touching any leg when they don't cover it.
- Known trade-off: share and invite tokens are stored in plaintext; revoke them if a database dump leaks.

### Added
- `SECURITY.md` with private vulnerability reporting, `CONTRIBUTING.md`, issue and pull request templates, and a GitHub Release page for every version tag, built from this changelog.

## [0.1.0] - 2026-12-15

### Security
- Creating the first admin account on a fresh instance now requires a one-time setup token (printed in the server log on startup, or set via `WEGMARKERL_SETUP_TOKEN`), so nobody who reaches a new deployment first can claim it.
- When `WEGMARKERL_PUBLIC_URL` is `https://`, session and OIDC cookies are always `Secure` and HSTS is sent, even when forwarded headers from the reverse proxy are not trusted.
- `ALLOW_PRIVATE_PROVIDER_URLS=true` still blocks cloud metadata hosts and link-local, unspecified and multicast addresses for OIDC and provider URLs.
- Pinned `SQLitePCLRaw.bundle_e_sqlite3` 2.1.14 to pick up the bundled SQLite fix (GHSA-2m69-gcr7-jv3q).
- Adding a trip member by email now sends a pending invitation that the person accepts or declines on their trips page (`trip_email_invitations` migration, `GET /api/invitations`, `POST /api/invitations/{id}/accept|decline`, `GET/DELETE /api/trips/{tripId}/members/invitations`). The response no longer reveals whether an account exists, and only accounts that existed when the invitation was sent (or re-sent) can accept it. Joining by link, leaving or being removed withdraws any pending email invitation for that person.
- Renaming shared packing categories and items is limited to their creator, the bringer, or Editors/Owners, like deleting.
- Route recalculation caused by stop edits draws on a per-user budget (`RateLimiting:StopRoutingPermitLimit`, default 60/min); over budget, legs fall back to straight lines and the edit still succeeds.
- Failed logins are throttled per account and client network (`RateLimiting:LoginFailureLimit`, default 10 per `RateLimiting:LoginFailureWindowMinutes`, default 15) with a per-account ceiling across all networks (`RateLimiting:LoginAccountFailureLimit`, default 100), so a guesser elsewhere cannot lock the owner out; IPv6 clients are rate-limited per /64.
- OIDC sign-in requires a non-empty `sub` in the ID token and userinfo.
- EXIF/XMP metadata is stripped from WebP uploads and from images restored by trip ZIP import.
- Logout and user switches also clear the cached weather forecasts and the last-visited page.
- Updated i18next 26, react-i18next 16 and vitest 5; `npm audit` reports no known vulnerabilities.

### Added
- Shareable named packing categories on multi-member trips (`GroupPackingCategories` migration, `PUT/DELETE /api/trips/{tripId}/packing/group/categories/{categoryId}`, `POST .../share`, and `POST .../unshare`): add, name, rename, delete, and toggle any category card between Personal and Shared with atomic item conversion, combined personal+claimed bag/dock totals, and pinned offline caching.
- Always-accessible Edit Trip dialog (`EditTripDialog`) from the Trip Workspace header/menu and Trips Dashboard cards to update title, description, start/end dates, and shift itinerary day dates anytime.
- Separate toggleable Atlas (globe + waiting dot) and Journal (book) header icons that open their view and return to the previous page when clicked again; full-size heirloom photo-album Travel Journal styling with woven bookcloth cover, stacked page edges, cotton-rag grain, archival photo mounts, and dynamic 3D page-turn lighting/shadows.
- Shared Group Packing Card on multi-member trips (`/api/trips/{tripId}/packing/group`, `GroupPackingItems` migration): tinted first card on desktop and first section on phone where any trip member (including Viewers) can add, rename, claim, or hand back shared items; claimed items integrate directly into the bringer's own bags, drag-and-drop, swipe, and packed totals while keeping bag assignments private from other members; items are automatically freed when a member leaves, is removed, or is deleted, and cached for offline reading on pinned trips.
- Travel Journal book at `/atlas/journal` and `/atlas/journal/:tripId` (`GET /api/atlas/journal`, `PUT /api/trips/{tripId}/journal-note`, `JournalNotes` migration): responsive spread and single-page book with 3D leaf turns, folded corners, horizontal swipe and keyboard navigation, fitted country map plates with routes and First Visit / repeat-visit stamps, Polaroid trip photo pages with Editor/Owner uploads and lightbox, ruled-line personal notes with debounced autosave and overflow continuation, under-foil gold sheets linking to the globe, full light/dark themes, and EN/DE localization.
- Interactive Scratch Map globe at `/atlas` (lazy-loaded MapLibre globe with vector, raster, Google proxy, and offline outline fallback; country-locked gold foil canvas; drag-to-scratch coin with 95% mainland reveal and keyboard "Reveal for me"; clipped over-trip routes and passport stamps; `AppHeader` waiting-country dot; full EN/DE localization).
- Offline Natural Earth country lookup on trip stop coordinates, one-time startup country-code backfill, personal Scratch Map Atlas endpoints (`/api/atlas`, scratch save, reveal), and `atlasWaiting` count on `/api/auth/me`.
- Personal packing lists per trip member (`/api/trips/{tripId}/packing`), including categories, items, multiple bags, fill preview and import/undo from earlier trips, and reusable saved lists (`/api/packing/lists`).
- Multi-architecture container image build support (`linux/amd64`, `linux/arm64`) with native `.NET 10` cross-compilation, OCI image labels, SBOM, and SLSA v1.0 build provenance attestations.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`), GHCR multi-arch release workflow (`.github/workflows/release.yml`), and weekly Dependabot configuration (`.github/dependabot.yml`).
- Compliance documentation: `THIRD-PARTY-NOTICES.txt` and `docs/EXTERNAL_SERVICES.md`.

### Changed
- Upgraded Scratch Map frontend country outlines to Natural Earth 1:10m topology-preserving geometry with Mercator-space globe edge subdivision and exact MapLibre canvas backing-store alignment; removed the top-left country summary card and streamlined the scratch progress bar into a compact pill.
- Hardened `deploy/docker-compose.yml` and `deploy/.env.example`: removed the silent default PostgreSQL password fallback in favor of fail-fast validation, added explicit Docker volume names (`wegmarkerl_pgdata`, `wegmarkerl_data`), and documented reverse-proxy forwarded-header settings (`WEGMARKERL_BIND`, `TRUST_FORWARDED_HEADERS`, `KNOWN_PROXIES`, `KNOWN_NETWORKS`).
