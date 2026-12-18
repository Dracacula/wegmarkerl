# Feature Dependencies & Shared Components

> **Maintenance rule:** Check this map before modifying any feature, DTO, setting, or shared component. Whenever you add, rename, move, or change a cross-file dependency, shared component contract, or feature boundary, **update this file in the same change** so it stays accurate for both humans and coding agents.

---

## 1. Global Invariants (Checked Across All Features)

| Area | Rule / Coupling | Files & Automated Guards |
| :--- | :--- | :--- |
| **Backend 4-layer architecture** | Strictly one-way references: `Wegmarkerl.API` → `Wegmarkerl.Businesslogic` → `Wegmarkerl.DataAccess` → `Wegmarkerl.Entities`. `Wegmarkerl.Entities` has zero package/project references (BCL only). | `backend/Wegmarkerl.sln`, `backend/Wegmarkerl.Businesslogic.Tests/ProjectStructureTests.cs` |
| **EF Core model & migrations** | Any entity or fluent configuration change needs a strictly increasing migration and updated snapshot/latest-migration constants. | `backend/Wegmarkerl.DataAccess/Persistence/Migrations/`, `backend/Wegmarkerl.Integration.Tests/MigrationModelSyncTests.cs` |
| **Trip authorization** | Every trip-scoped read or write (stops, legs, attachments, share links, invitations, group packing) must call `ITripAuthorizationService` (`EnsureCanReadAsync`, `EnsureCanEditAsync`, `EnsureIsOwnerAsync`). | `backend/Wegmarkerl.Businesslogic/Services/TripAuthorizationService.cs`, `backend/Wegmarkerl.Integration.Tests/RoleMatrixAuthorizationTests.cs` |
| **Outbound URL safety (SSRF)** | Every external URL (OIDC, routing, geocoding, tiles) passes through `OutboundUrlValidator`. `TrustedProviderHosts` applies to data providers only—never OIDC. Cloud metadata and link-local ranges are always blocked. | `backend/Wegmarkerl.Businesslogic/Security/SecurityPrimitives.cs`, `backend/Wegmarkerl.Integration.Tests/SecurityHardeningIntegrationTests.cs` |
| **Image metadata stripping** | All uploaded and ZIP-imported images (JPEG, PNG, WebP, GIF) pass through `ImageMetadataStripper`. | `backend/Wegmarkerl.Businesslogic/Security/SecurityPrimitives.cs`, `AttachmentService.cs`, `BackupService.cs` |
| **Share link privacy boundary** | Public share responses are projected only through `ShareScopeRules` and `ShareProjectionService`. Never expose private stop notes, packing lists, journal notes, or member emails. | `backend/Wegmarkerl.Businesslogic/Rules/ShareScopeRules.cs`, `Services/ShareProjectionService.cs`, `Wegmarkerl.Businesslogic.Tests/ShareScopeRulesTests.cs` |
| **SPA fallback & Service Worker** | SPA fallback runs only when `context.GetEndpoint() is null` (never `MapFallback`), and Workbox must never intercept `/api/*`. | `backend/Wegmarkerl.API/Middleware/SpaFallbackMiddleware.cs`, `frontend/vite.config.ts` |
| **i18n parity (EN/DE)** | `en.json` and `de.json` must have identical keys and `{placeholder}` names. German uses informal `"du"`. | `frontend/src/i18n/en.json`, `frontend/src/i18n/de.json`, `frontend/src/i18n/i18n.test.ts` |
| **Theme & design tokens** | Light (`:root`) and dark (`[data-theme="dark"]`) semantic CSS variables must stay paired; components consume tokens instead of hardcoded colors. | `frontend/src/theme/tokens.css`, `frontend/src/index.css`, `frontend/src/theme/ThemeProvider.tsx` |
| **Public docs sync** | Endpoint/DTO changes → `docs/API_CONTRACT.md`; user-visible changes → `CHANGELOG.md` `[Unreleased]`; feature/provider/Compose/`.env` changes → `README.md`, `docs/DEPLOYMENT.md`, `docs/EXTERNAL_SERVICES.md`; dependency changes → `docs/DEPENDENCIES.md`. | `README.md`, `CHANGELOG.md`, `docs/*.md`, `AGENTS.md` |

---

## 2. Feature Dependency Matrix ("If you change X → also check/update Y")

### 2.1 Admin Settings & Runtime Providers
Adding, renaming, or changing a runtime setting touches **every link in this chain**:

1. **Entity / DTO contract:**
   - `backend/Wegmarkerl.Entities/DTOs/SettingsDtos.cs` (`RuntimeSettings`, `PublicConfigDto`)
   - `backend/Wegmarkerl.Entities/DTOs/AuthDtos.cs` (`AdminSettingsDto`, `UpdateAdminSettingsRequest`)
   - `backend/Wegmarkerl.Entities/Helpers/DtoMapper.cs` (`ToAdminDto`, `ToPublicConfigDto`)
2. **Persistence & validation:**
   - `backend/Wegmarkerl.DataAccess/Settings/DataProtectionSettingsStore.cs` (load/save keys, defaults, DataProtection encryption for secrets)
   - `backend/Wegmarkerl.Businesslogic/Services/SettingsService.cs` (provider enum validation, SSRF checks, secret preservation on blank update, Google key validation)
   - `backend/Wegmarkerl.API/Controllers/AdminController.cs` & `ConfigAndGeoController.cs` (`/api/config`)
3. **Frontend types, UI & copy:**
   - `frontend/src/lib/types.ts` (`PublicConfig`, `AdminSettings`, `UpdateAdminSettingsRequest`)
   - `frontend/src/pages/AdminSettingsPage.tsx` (form state, `toGeneralForm` / `toMapsForm`, save payload, dirty checks)
   - `frontend/src/i18n/en.json` & `frontend/src/i18n/de.json`
4. **Docs & Compose (if backed by env vars):**
   - `deploy/docker-compose.yml`, `deploy/.env.example`, `docs/API_CONTRACT.md`, `docs/DEPLOYMENT.md`, `docs/EXTERNAL_SERVICES.md`, `README.md`
5. **Tests:**
   - `backend/Wegmarkerl.Integration.Tests/GoogleMapsSettingsTests.cs`, `SelfHostedProvidersIntegrationTests.cs`, `OidcTests.cs`

---

### 2.2 Routing, Recalculation & Travel Legs
- **Provider selection & execution:**
  - `backend/Wegmarkerl.Businesslogic/Services/RoutingService.cs` (`ResolveProviderForMode`, transit vs. road routing, 20-minute route cache, Google ToS storage rules)
  - `backend/Wegmarkerl.Businesslogic/Routing/RoutingProviders.cs` (`OsrmRoutingProvider` `{profile}` template, `ValhallaRoutingProvider` GeoJSON + polyline6, `OpenRouteServiceRoutingProvider`)
  - `backend/Wegmarkerl.Businesslogic/Routing/MotisRoutingProvider.cs` (MOTIS 2 `/api/v1/plan` + per-host `SemaphoreSlim` + 429 retry)
  - `backend/Wegmarkerl.Businesslogic/Google/GoogleRoutesProvider.cs` (road + transit with departure time)
  - `backend/Wegmarkerl.Businesslogic/Routing/RoutingCallBudget.cs` (per-user & global ceilings; exempts `TrustedProviderHosts`)
  - `backend/Wegmarkerl.Businesslogic/Services/RouteCalculationQueue.cs` (background queue; tests must await `WaitForIdleAsync()`)
- **Leg lifecycle & attachment preservation (critical coupling):**
  - `backend/Wegmarkerl.Businesslogic/Services/StopReorderService.cs` replaces legs when stops are inserted, deleted, or reordered. Because `TripService` surfaces trip-level attachments (`AttachmentOwnerType.Trip`), replacing a leg **must** preserve leg attachments via `AttachmentService.ReassignLegAttachmentsToTripAsync`.
  - `backend/Wegmarkerl.Businesslogic/Rules/StopOrderingRules.cs` & `RippleTimeCalculator.cs` compute stop ordering and manual ripple time shifts (skipping `IsTimeFixed` stops and preserving durations at midnight; previewed schedule reflow runs client-side in `frontend/src/lib/schedule.ts` and commits via `POST /api/trips/{tripId}/days/{dayId}/times`).
  - `backend/Wegmarkerl.API/Controllers/StopsAndLegsController.cs` & `AdminController.cs` (`POST /api/admin/routing/recalculate` bulk recalculation).
- **Frontend consumers:**
  - `frontend/src/components/timeline/RouteConnector.tsx` (travel mode switcher, `supportsTransit`, `forceRecalculate`, manual transit fields, click-to-focus on map)
  - `frontend/src/components/map/routeGeometry.ts` (GeoJSON decoding, antimeridian unwrapping, Google ToS ephemeral tagging)
  - `frontend/src/components/map/useGoogleLegReroute.ts` (client-side re-routing of ephemeral Google legs on load/share)
  - `frontend/src/components/map/TripMap.tsx` (draws legs, clickable leg focus)
  - `frontend/src/lib/tripCache.ts` (optimistic leg updates & cache invalidation)
- **Tests:** `RoutingProvidersTests.cs`, `RoutingCallBudgetTests.cs`, `RouteGeometryAndRulesTests.cs`, `DeferredRoutingIntegrationTests.cs`, `SelfHostedProvidersIntegrationTests.cs`, `RecalculateGoogleLegsTests.cs`, `RouteConnector.test.tsx`, `routeGeometry.test.ts`, `useGoogleLegReroute.test.ts`.

---

### 2.3 Maps, Basemaps & Self-Hosted PMTiles
- **Preset & source resolution:**
  - `frontend/src/components/map/mapPresets.ts` (OpenFreeMap, OSM Raster, OpenTopoMap, self-hosted PMTiles, custom vector/raster presets)
  - `frontend/src/components/map/mapSource.ts` (resolves active `PublicConfig` + theme + optional `?share=` token into MapLibre style / raster / Google Maps / PMTiles config)
  - `frontend/src/components/map/pmtilesStyle.ts` (Protomaps v4 light/dark style, glyphs/sprites URLs, air-gapped icon stripping when local `/fonts` exist, `attachMissingStyleImageFallback`, non-abort cache-poisoning eviction)
- **Map renderers (must stay compatible with style/source changes):**
  - `frontend/src/components/map/TripMap.tsx` (used by `TripWorkspace.tsx` and `SharedTripViewer.tsx`)
  - `frontend/src/components/atlas/AtlasMap.tsx` & `atlasMapStyle.ts` (uses MapLibre globe + Protomaps/OpenFreeMap/tile source)
- **Backend tile & PMTiles serving + security:**
  - `backend/Wegmarkerl.API/Controllers/SelfHostedTilesController.cs` (`GET /api/map/selfhosted/{fileName}` HTTP 206 Range + optional `/fonts/{fontstack}/{range}.pbf`, accepts authenticated session **or** valid `?share=` token)
  - `backend/Wegmarkerl.API/Controllers/MapTileController.cs` (tile proxy & Google Maps tile session, rate-limited by `ShareTileRateLimiter.cs`)
  - `backend/Wegmarkerl.Businesslogic/Storage/SelfHostedTilesOptions.cs` (`Storage__TilesPath`)
  - `backend/Wegmarkerl.API/Middleware/SecurityHeadersMiddleware.cs` (CSP `connect-src`, `img-src`, `worker-src` must allow active map sources & `pmtiles://` protocol)
- **Self-hosting Compose & docs:**
  - `deploy/docker-compose.yml` (`tiles` & `routing` opt-in profiles), `deploy/.env.example`, `docs/DEPLOYMENT.md`, `README.md`
- **Tests:** `MapTileEndpointTests.cs`, `SelfHostedProvidersIntegrationTests.cs`, `mapPresets.test.ts`, `mapSource.test.ts`, `AtlasMap.test.tsx`.

---

### 2.4 Trips, Days, Stops & Timeline UI (`TripWorkspace` ↔ `SharedTripViewer` Parity)
- **Dual-page parity rule:** Both `frontend/src/pages/TripWorkspace.tsx` (authenticated editor/viewer) and `frontend/src/pages/SharedTripViewer.tsx` (anonymous share link) render the same timeline + map stack. Any prop, layout, focus, or interaction change in shared components below **must be verified in both pages**:
  - `frontend/src/components/layout/TripLayout.tsx` (desktop split / list / map layout + mobile tabs)
  - `frontend/src/components/timeline/DayHeader.tsx` (two-tier day title + right-aligned compact actions bar + optional conflict status bar)
  - `frontend/src/components/timeline/DayRail.tsx`, `StopCard.tsx`, `RouteConnector.tsx`, `QuickAddBar.tsx`, `AdjustTimesControl.tsx`, `DayCarryOverStrip.tsx`
  - `frontend/src/lib/schedule.ts` (pure client-side schedule conflict/gap analysis, optional `metadataJson.openingHours` warnings, overnight carry-over, and stateless gap-absorbing reflow)
  - `frontend/src/components/map/TripMap.tsx` (`MapFocusTarget` with monotonic `nonce`, click-to-focus stops & legs, `prefers-reduced-motion`)
  - `frontend/src/components/weather/WeatherWidgets.tsx` (`DayWeatherToggle`, `DayWeatherStrip`)
  - `frontend/src/components/stops/StopDetailDrawer.tsx`, `tickets/TicketsPanel.tsx`, `notes/NotesPanel.tsx`
- **Backend trip & stop pipeline:**
  - `backend/Wegmarkerl.API/Controllers/TripsController.cs`, `StopsAndLegsController.cs`
  - `backend/Wegmarkerl.Businesslogic/Services/TripService.cs`, `StopReorderService.cs`, `CountryCodeBackfillService.cs`
  - `backend/Wegmarkerl.Businesslogic/Rules/StopOrderingRules.cs`, `RippleTimeCalculator.cs`
  - `backend/Wegmarkerl.Entities/DTOs/TripDtos.cs`, `Helpers/DtoMapper.cs`
- **Cross-feature cache invalidation:**
  - Mutations in `TripWorkspace.tsx` and `TripsDashboard.tsx` (creating/deleting trips, changing dates or stop coordinates/countries) must invalidate `frontend/src/lib/tripCache.ts` **and** `frontend/src/lib/atlasCache.ts` so the Atlas and Journal stay fresh.

---

### 2.5 Atlas Scratch Map & Travel Journal
- **Backend data, chapters & rules:**
  - `backend/Wegmarkerl.API/Controllers/AtlasController.cs`
  - `backend/Wegmarkerl.Businesslogic/Services/AtlasService.cs`, `JournalService.cs`, `CountryCodeBackfillService.cs`
  - `backend/Wegmarkerl.Businesslogic/Rules/AtlasRules.cs` (Advent-calendar per-country unlock by stop day date), `JournalAutoFillRules.cs` (fill modes, opener page, one draft page per trip day, itinerary reconcile; split into `JournalPagePlacement.cs` (slot filling), `JournalItineraryReconcile.cs` (vanished days, page order), `JournalLegacyNoteSpill.cs`, `JournalDayAttachmentRules.cs` (photo and ticket counts per day); `Outbound`/`Return` fold into the first/last day), `JournalDocumentValidator.cs` & `JournalElementRuleRegistry.cs` (schema v2, 15 element types, per-country stamp uniqueness and unlocked-country rule for new stamps, limits, `AllowedStickerIds` synced with frontend `STICKER_IDS`), `JournalDocumentModels.cs`, `JournalDocumentUpgrade.cs` (v1 → v2, applied on every read, validate and import), `JournalStampRules.cs` (single source of unlocked country codes and stored stamps (id → country); `JournalService` save path and `BackupService` import pass them to the validator), `CountryLookup.cs`
  - `backend/Wegmarkerl.Entities/AtlasEntities.cs` (`CountryScratch`, `JournalNote`, `JournalChapter`, `JournalBook`), `DTOs/AtlasDtos.cs`
- **Book document (one per user, `journal_books`):**
  - `Rules/JournalBookDocument.cs` (models, `JournalBookDocumentValidator`: 64 KB, 80/160 char text limits, 500 chapter entries, 40 decor elements of type `photo` or `sticker`) and `Services/JournalBookService.cs` (`GET`/`PUT api/atlas/journal/book` in `AtlasController`, revision check with `409` on stale or concurrent insert).
  - **Catalog coupling:** `linen`, `foil`, `emblem` and `front` are validated against `JournalCatalog` (`shared/journal/catalog.json`), and the default document takes the first entry of each list. Reordering or renaming a catalog option changes the default and invalidates stored documents that use the old id, so the frontend (`@shared` import) and this validator must change together.
  - **Element coupling:** decor elements run through `JournalDocumentValidator.ValidateElement` and `JournalElementRuleRegistry` (the same rules as chapter pages), so a change to the `photo` or `sticker` rules also changes what the book accepts.
  - **Photo access:** every photo id (cover, decor) must be an `Image` attachment on a trip `ITripAuthorizationService.EnsureCanReadAsync` allows. On read, an unreadable cover photo is dropped from the response without writing.
  - **Backup:** `BackupService.ExportAdminDisasterBackupAsync` writes `journalBooks` (`userId`, `documentJson`, `revision`, `updatedAt`); the trip ZIP export and import never carry it. There is no admin import yet, so a restore reads that array by hand.
  - **Client:** `components/book/` reads and saves the document through `api.atlas` and the generic autosave hook, and shares the `409` flow with the chapter save.
- **Shared journal layout catalog (one file, both stacks):**
  - `shared/journal/catalog.json` (layouts with percent slot rects and accepted element types, cover options, ordered `autopilot` layout rule) is embedded into `Wegmarkerl.Businesslogic` and read through `Rules/JournalCatalog.cs`. The frontend will import the same file through the `@shared` alias.
  - `Dockerfile` copies `shared/` into both the frontend and the backend build stage; the csproj embed path (`..\..\shared`) and the `@shared` alias must keep resolving from `/src`.
  - **Auto-fill contract:** `JournalAutoFillContext` carries `UnlockedCountryCodes` in itinerary order (day order, then stop order) and each `JournalAutoFillDayFact` carries `SortOrder`, `PhotoAttachmentIds` (image attachments of the day, its stops and legs, oldest first), `Ticket` (a `JournalAutoFillTicketFact` from the ticket attachment, or its leg's mode, carrier, line, departure time and stop titles; never a booking reference, so auto-fill cannot put booking data into a document that share links expose; null without ticket) and `HasWeather`. `JournalDayAttachmentRules` maps attachments to days for all three builders. `JournalDayFactBuilder.Build` is the single builder of the context and its day facts (day numbers, resolved dates, photo and ticket facts, ordered stops, unlocked countries). Its three callers only map their data into `JournalTripFacts`: `JournalService.BuildTripFactsAsync` (queries), `AtlasService` journal read (batched rows, passing its own unlocked countries) and `JournalShareResolver` (through `JournalDayFactBuilder.FromTrip`). Do not rebuild day facts anywhere else. `Weather` (a `JournalAutoFillWeatherFact`; `HasWeather` is derived from it) comes from the day's stored `TripDayWeather` snapshot and only counts while the snapshot's date equals the day's resolved date; the builder maps the stored `WeatherCondition` to the element condition and clamps temperatures to the element limits. All three callers load the snapshots (`JournalService` and `AtlasService` by query, the share path through `Include(Days).ThenInclude(Weather)` in `ShareProjectionService` and `TripAuthorizationService`). Auto-fill only touches pages with `arrangedBy: "auto"`, so a client that moves, deletes or adds an element must set the page's `arrangedBy` to `"user"`. A day page that is empty, has no `layoutId` and is still `auto` counts as restored and is filled in place.
  - **Auto-filled slot content:** photo slots get one `photo` element per attachment id in order (extra photos stay unplaced; upcoming days get none), `t1` of `ticket-note.v1` gets a `ticket` element whenever the day has a ticket (fields clipped to the `ValidateTicket` limits), and `m1` of `map-stops.v1` gets a day-scoped `map` (`dayId` set), also on upcoming days.
  - **Journal read scope:** `AtlasService.GetJournalAsync` lists every trip the user is a member of (undated ones after the dated ones, ordered by title then id) and runs `EnsureAndGetActiveChapterAsync` for each. It returns `JournalResponseDto.Today` and `JournalDayDto.IsUpcoming` (`JournalAutoFillRules.IsUpcoming`) from one `GetLocalNow()` value. Days and stops of every trip are listed in full (upcoming ones flagged); only images of not-yet-started days of an active trip are hidden. The share path does not do this: it filters (see "Journal share filter"). Atlas country evaluation is unchanged and ignores undated trips. The journal response carries no cover; the cover lives in the book document below.
  - **Map uniqueness (`ElementUniquenessScope.PerDay`):** at most one `map` without a `dayId` (the opener's chapter map) plus at most one per `dayId`. Enforced in `JournalDocumentValidator.ValidateElement` through `JournalValidationContext.SeenDayScoped`; a `dayId` that is not a GUID is rejected. Frontend renderers must not assume a single map per chapter.
  - `day-mix.v1` slot `w1` (kind `weather`) is the only weather slot; auto-fill places weather only there, and only for days that are not upcoming. A newer snapshot of the same day updates the `weather` element in place, on `arrangedBy: "auto"` pages only (`JournalPagePlacement.RefreshWeather`); `user` pages and `manual` mode never get or change weather.
  - `shared/journal/layout-assignment.fixtures.json` and `autopilot.fixtures.json` are run by `JournalCatalogTests.cs` and, later, by the frontend suite. A change to slot assignment, an accepted type or the autopilot rule changes the fixtures and both suites together.
- **Frontend book domain (`frontend/src/components/book/`, pure TS, built before the renderer):**
  - `domain/chapterDocument.ts` (document parse/upgrade, re-exports the rest) with `chapterTypes.ts` (element union), `elementSanitize.ts` and `elementDefaults.ts` mirrors `JournalDocument`/`JournalPageDoc`/`JournalElementDoc` field for field (the server drops unmodelled fields on save, so a field missing here is lost). `legacyNote` and `slotId` are preserved, `text` is never trimmed or rewritten, and a map is unique per `dayId` (as `ElementUniquenessScope.PerDay`), a missing `version` counts as v2 like the C# default, and x/y keep the server's 12% visibility rule (`MIN_VISIBLE_FRACTION`). `config/stage.ts` (`CHAPTER_LIMITS`, `BOOK_LIMITS`, `ELEMENT_LIMITS`) must match `JournalDocumentValidator` and `JournalBookDocumentValidator`.
  - `domain/catalog.ts` reads `shared/journal/catalog.json` through the `@shared` alias (`vite.config.ts`, `tsconfig.app.json`) and runs `layout-assignment.fixtures.json` and `autopilot.fixtures.json` in `catalog.test.ts`, the same fixtures as `JournalCatalogTests.cs`. Assignment uses a stable sort on (y, x, zIndex) like `JournalCatalog.AssignElementsToSlots`.
  - `domain/bookDocument.ts` mirrors `JournalBookDocument`; `domain/bookSequence.ts` decides upcoming only from `JournalResponseDto.today` (never the browser clock), places every chapter opener on a left-hand page (odd leaf index, with a `padding` leaf before it when needed) so it faces the chapter's first day (`JournalBook.test` page keys follow this), and keeps the trip order exactly as the server delivers it (`AtlasService.GetJournalAsync` is the only chronological sorter; the client never re-sorts).
  - `lib/types.ts` (`JournalBookDto`, `SharedJournalDto.cover/today/beginsOn`, `JournalDayDto.isUpcoming`, `JournalResponseDto.today`) and `lib/api.ts` (`atlas.book`, `atlas.saveBook`, `ApiError.latestBook` for a 409) mirror `AtlasDtos.cs`/`TripDtos.cs`.
  - `state/` (`useBook.ts`, `useRevisionedDocument.ts`, `revisionedDocumentController.ts`, `bookHistory.ts`, `quickAdd.ts`) with `config/sync.ts` (800 ms debounce, 40-step history): saves send `expectedRevision` from the last saved revision, a 409 (`ApiError.latestChapter`/`latestBook`) keeps the local doc and offers `loadLatest`/`overwrite`, and a newer server revision is adopted only while the doc has no unsaved edits. Every page change by the person must go through `markUserArranged` (`quickAdd` does), and `domain/catalog.ts` `firstFreeSlot` is the single free-slot helper. Documents leave through `serializeChapterDocument`, so a seeded `legacyNote` text stays byte for byte; `today` for quickAdd comes from `JournalResponseDto.today`. `state/historyStack.ts` is a copy of `components/journal/domain/historyStack.ts` (the old one goes with the old module).
- **Frontend page renderer (`frontend/src/components/book/render/`):**
  - `PageStage.tsx` is the one renderer for read, design and share: a fixed `PAGE_W × PAGE_H` box, elements at `x/y/w/h` percent, `mode` only toggles interactivity and placeholders, never geometry. `elements/registry.tsx` (`ELEMENT_VIEWS`) maps each of the 15 `JournalElementType`s to a view; a new element type needs a view there, an entry in `chapterTypes.ts`/`elementSanitize.ts` and the server validator. Type is sized in `var(--ju)` (= `STAGE_UNIT_PX` 4.92 px, one legacy `cqw` at stage width), set on the stage root; there is no container query inside a page.
  - Upcoming is never read from the browser clock: `leaf.upcoming` (`bookSequence`) feeds `PageRenderContext`, and elements with a day of their own decide through `useIsUpcoming` from `today` and `trip.days`. Upcoming pages draw stops in pencil, and gallery and weather as placeholders. `domain/dayScope.ts` (`stopsForScope`, `imagesForScope`, `tripForDay`) folds the Outbound day into the first regular day and the Return day into the last, like the old `resolveStopsForScope`; the map element is day-scoped through `tripForDay`.
  - **Page turn:** `JournalBook` drives `render/TurnLayer` (peel), `render/CoverBoard` (stiff board, `CoverBoardTurn`) and `render/FadeLayer` (reduced motion) through `render/turnDrive.ts` + `render/useTurnGesture.ts`; geometry is `domain/turnGeometry.ts`, timings and style values are `config/motion.ts`. The swipe opt-out selector (`button, a, input, textarea, select, [contenteditable="true"], [data-no-book-swipe="true"]`, plus placed elements in design mode) lives in `useTurnGesture.ts`; in-place editors must keep carrying `data-no-book-swipe`. Cover, inside cover and contents faces are `render/CoverFace`, `InsideCover`, `ContentsPage` (values in `config/frontMatter.ts`, linen tokens `--book-linen-<name>` in `theme/tokens.css`), drawn through `render/FrontMatterLeaf`; `ContentsPage` cuts its pages from `contentsRows` (hidden chapters included, so read and design agree) by `CONTENTS_ROWS_PER_PAGE`, the constant that also sizes the contents leaves in `bookSequence`, and `domain/contentsFit.ts` limits the open chapter's fold-out to what fits the page (rest is a "+N more days" row), so contents never add pages or scroll; the board's inner face is the same `InsideCover` leaf, and `BookShell` drops the left leaf, the left case half and its stack (`leftVoid`) while the board swings. During a cover turn on a spread `CoverBoardTurn` slides the `book-frame` element by half a page in the same rAF as the swing.
  - `mapPlate.ts` (moved from `journal/journalPlateRenderer.ts`, mirrors the solid in-country and dashed cross-border route arcs of `foilRenderer.ts`) and `elements/StickerPack.tsx` (moved from `journal/StickerPack.tsx`) are imported by the old `components/journal/` until it is deleted. Page chrome (day header, opener title, folio, pencil mark) reads `config/pageChrome.ts` and the `opener.v1` title slot of the shared catalog; the `day-mix.v1` weather slot `w1` overlaps the day header area.
  - **Reading shell:** `pages/JournalPage.tsx` renders `components/book/JournalBook.tsx` (`initialTripId`, `onNavigateToAtlas`); the old `components/journal/` is no longer mounted and goes in Task 19. `JournalBook` gates on `useBook().isLoading`, picks spread or single page from `config/shell.ts` `SPREAD_MEDIA_QUERY`, scales the whole book with one `computeBookScale` transform (`render/BookShell.tsx`, values in `config/shell.ts`) and decides "today" only from `useBook().today`. Navigation math is `domain/bookNavigation.ts` (a spread is named by its left leaf, the cover stands alone); the ribbon opens the first day page whose date is the server's today.
  - **Design mode (`edit/`):** `useDesignSession` (selection, tag actions, arrow nudge by `DESIGN.nudgePct`, Escape/Delete, Move-to-page dialog) is called by `JournalBook`, which passes `mode="design"` and the `overlay` (`DesignLayer`: `SelectionThread`, `ItemTag`, `ChalkGuides`) to `PageStage` for editable chapters only, and the `DesignControls` switch (`design-toggle`, undo, redo) to `BookShell`'s `controls` slot. `useDragController`'s pointer handlers run before `useTurnGesture`'s on the `book` section (`design.pointerHandlers`), find items by `PageStage`'s `data-trip-id`/`data-page-id`/`data-element-id` and `data-mode="design"`, and carry an item as a clone appended to `book-frame` (`data-testid="carried-clone"`, transform written in rAF, `data-carrying` on the section, no React state until the drop); the drop goes through `domain/reparent.resolveDrop`, every other commit through `commitElement`/`commitPageElements`, each followed by `history.commit`. A press that `decide` turns into a swipe on an unselected item is handed to the turn driver through `useTurnGesture().adopt`; holding within `HOLD_EDGE_PX` of the book's outer edge for `HOLD_TURN_MS` calls `step` while the item stays carried; a drop outside a page of the item's own chapter returns it to its origin. Handles are found by `data-handle`, the tag by `data-design-ui`; in-place editors must keep `data-no-book-swipe`. Values live in `config/design.ts`. **Tray and quick add:** `useDesignSession` also owns the tray (`useTraySession` → `Tray` with `LayoutPicker`; groups, sizes and the notepad breakpoint in `config/tray.ts`), shown only while designing through `BookShell`'s `tray` slot, which gets its measured height subtracted from the book's room (`useBoxHeight`); on `spread` it sits under the book, below that as a bottom sheet. Tapping an item adds it through `state/quickAdd.place` (first free slot that accepts the type, else where it fits, else the centre) and `domain/trayItems` (`buildTrayElement`, `trayItemStatus`, `addElementToPage` → `commitPageElements`), one history step per add; **dragging** a tile reuses `useDragController`: a `[data-tray-item]` node inside a `[data-tray-trip]` scope is the drag source (`decide` target `'tray'`, `tray: TrayDragSource` option, ghost card from `carry.trayGhost`), and a drop on no page of the chapter changes nothing. Singletons are shown on the tile (`aria-disabled` + tooltip): one map per chapter, one stamp per country and only for a country whose state is not `Planned`. The Photo tile and the item tag's Replace share `usePhotoPicker` (this day's `trip.images`, or `uploadPhoto`). A weather element dropped from the tray is filled from `JournalDayDto.weather` (server: `AtlasService` takes it from the autopilot day facts, so it is the same validated snapshot the day mix uses; never in share payloads). `render/QuickAdd` (notepad at `TRAY.padMediaQuery`, else one popover button in the desk bar; both only in read mode, the tray owns adding while designing) calls `useBook().quickAdd` for `useBook().quickAddTarget` without leaving read mode and shows `SyncNotice` (load latest / overwrite) for its own target. Save problems of the chapters on screen surface separately in `render/SyncBar` (desk bar, both modes, all widths, one `SyncNotice` per chapter in `conflict` or `error`), so a rejected save while designing is never silent. The tray never unmounts on a leaf without a page (`useTraySession` keeps the last page context and passes `idle`), so a carried card and the book's size survive a turn onto a cover or contents leaf; the phone sheet has two heights (one row, or the full group by the handle) and the group tabs rove with the arrow keys. `WeatherView` localizes an ISO `dateLabel` with the app locale.
  - **`render/BookActionsContext.ts`:** the only way an element view reaches the shell (`ElementViewProps` stays unchanged). `openLightbox(images, index, origin?)` serves `PhotoView`, `GalleryView` and `PhotoStripView` through `elements/ActionTriggers.tsx` (`LightboxTrigger`, not in design mode); `openCountry?` serves scratched stamps (`CountryTrigger`, read mode only). A share provider must omit `openCountry` so a visitor never reaches the owner's Atlas. New clickable element features go through this context.
  - **Unsaved-work guard:** `state/useUnsavedGuard.ts` uses `useBlocker`, which needs a data router, so `app/App.tsx` mounts `createBrowserRouter(appRouteObjects)` (one splat route whose element is `<ErrorBoundary><AppRoutes /></ErrorBoundary>`: the router's own boundary would otherwise replace the app crash screen for render and lazy-chunk errors); any test that renders `JournalPage` or `JournalBook` must use `createMemoryRouter` (see `AtlasPage.test.tsx`). The guard (and `beforeunload`) is active while the book or any chapter document is in `conflict` or `error`.
  - `ui-check.config.mjs` lists only `docs/design/2026-12-17-journal-book-v2/flows/` (`book.mjs` helpers, `ratio-and-drift.mjs`); the `book`, `book-page`, `book-element-*`, `chapter-tab`, `today-ribbon` and `book-edge-*` test ids are their contract.
- **Frontend shared geometry, caches & rendering (tightly coupled):**
  - `frontend/public/data/countries.json` & `frontend/src/components/atlas/countriesData.ts` (ISO codes must match `CountryLookup.cs`)
  - `frontend/src/components/atlas/atlasMath.ts` (great-circle interpolation, country hit-testing, projection helpers)
  - `frontend/src/components/atlas/atlasStrokes.ts` — `MaskProgressTracker` (O(1) incremental reveal tracking used during active scratching) **must stay mathematically equivalent** to `evaluateMaskProgress` (used on load/replay).
  - `frontend/src/components/atlas/useAtlas.ts` (manages `MaskProgressTracker`, debounced stroke persistence, optimistic state)
  - `frontend/src/components/atlas/foilRenderer.ts` (camera-keyed `ProjectedCountry` + `Path2D` cache cleared via `resetFoilRendererCaches`, gold-foil scratching, unclipped solid in-country + dashed cross-border/over-ocean route arcs)
  - `frontend/src/components/atlas/ScratchCoin.tsx` (`< 3px` pointer step filter, cached rect to avoid layout thrash)
  - `frontend/src/components/atlas/AtlasMap.tsx` & `AtlasOverlays.tsx` & `frontend/src/pages/AtlasPage.tsx`
- **Travel Journal Studio (standalone `components/journal/` module, top-level `/journal` & `/journal/:tripId` route; shares route-arc rules with Atlas & read-only book with `SharedTripViewer`):**
  - `frontend/src/pages/JournalPage.tsx` (top-level `/journal` and `/journal/:tripId` route; legacy `/atlas/journal*` redirects to `/journal*`)
  - `frontend/src/components/book/config/` (`palettes.ts`, `stampDesigns.ts`, `noteDesigns.ts`, `elementStyles.ts`) and `frontend/src/components/journal/config/bookPhysicsConfig.ts` — declarative design registries shared by renderer, inspector, and toolbox
  - `frontend/src/components/journal/domain/` (`bookPhysics.ts`, `crossSpreadDrag.ts`, `historyStack.ts`) — pure physics, spread-overlay geometry, and undo/redo logic
  - `frontend/src/components/journal/elements/` (`registry.ts`, `NoteElementView.tsx`, `ExtendedKeepsakeViews.tsx`) — modular plug-in element registry & views for composable notes, checklists, location pins, dividers, and photo strips
  - `frontend/src/components/journal/hooks/` (`useFloatingToolbox.ts`, `useUnifiedJournalHistory.ts`) — movable floating toolbox state & unified Cover/Front-Matter/Chapter undo/redo
  - `frontend/src/components/journal/BookEngine.tsx` (pure 2D real-DOM spine-hinged book engine with split hardcover boards gated at `p >= 0.5`, spread-wide drag overlay layer, corner page-turn curls active in Design Mode; zero Three.js/WebGL/proxy canvas)
  - `frontend/src/components/journal/bookDesign.ts`, `bookTheme.ts` (`resolveInnerBookTheme` driving tactile cotton/dot-grid/ruled/laid paper textures, preset page frames/headers/folios, and blind-embossed endpapers), `HardcoverFront.tsx`, `FrontMatterPages.tsx` (unbranded hardcover + customizable Page 1 Author/Intro & Page 2 Index with freeform canvas overlay)
  - `frontend/src/components/journal/CanvasPage.tsx` (continuous cross-spread drag reporting, double-click quick note editing in Reading & Design modes, magnetic alignment snap guides & drop-to-page target), `StampPlateView.tsx` (per-country stamps across 5 stamp styles & 5 archival inks; golden-foiled seals clicking to `/atlas?focus=CC` when `UnderFoil`), `ElementPortalToolbar.tsx`, `ToolboxVisualCards.tsx`, `UnifiedDesignToolbox.tsx`, `KeepsakeWidgets.tsx`, `JournalChapterControls.tsx`, `JournalStudio.tsx`, `ReadOnlyJournalBook.tsx` (`index.ts` exports `Journal` & `ReadOnlyJournalBook`)
  - `frontend/src/components/journal/journalLayout.ts` (`autoArrangePageElements` on-demand page organizer + `buildRichKeepsakeChapterDocument` calibrated Rich Keepsake Spread auto-fill)
  - `frontend/src/components/journal/journalDocument.ts` (`JournalDocumentV1`, 15 element types including `checklist`/`location-pin`/`divider`/`photo-strip`, composable notes with orthogonal `showHeading`, per-country stamp helpers, `STICKER_IDS` synced with `JournalElementRuleRegistry.AllowedStickerIds`, live stops/gallery day folding)
  - `frontend/src/components/book/render/mapPlate.ts` (mirrors solid in-country + dashed cross-border/over-ocean route arcs from `foilRenderer.ts`)
  - `frontend/src/components/journal/canvasTransform.ts`, `frontend/src/components/book/render/elements/StickerPack.tsx`, `journalPagination.ts`, `useJournal.ts`
- **Cache sync:** `frontend/src/lib/atlasCache.ts` (invalidated whenever trips/stops change).
- **Tests:** `AtlasRulesTests.cs`, `JournalAutoFillRulesTests.cs`, `JournalCatalogTests.cs`, `JournalDocumentValidatorTests.cs`, `CountryLookupTests.cs`, `AtlasIntegrationTests.cs`, `JournalIntegrationTests.cs`, `JournalScrapbookTests.cs`, `JournalBookDocumentTests.cs`, `JournalBookTests.cs`, `atlasMath.test.ts`, `atlasStrokes.test.ts`, `foilRenderer.test.ts`, `ScratchCoin.test.tsx`, `mapPlate.test.ts`, `journalDocument.test.ts`, `canvasTransform.test.ts`, `journalPagination.test.ts`, `journalLayout.test.ts`, `bookPhysics.test.ts`, `crossSpreadDrag.test.ts`, `historyStack.test.ts`, `elementRegistry.test.ts`, `JournalStudio.test.tsx`, `AtlasPage.test.tsx`, `atlasCache.test.ts`.

---

### 2.6 Sharing, Collaborators, Attachments & ZIP Export/Import
- **Share links & projections:**
  - `backend/Wegmarkerl.API/Controllers/AttachmentsAndSharesController.cs` (trip share links + `/api/trips/{tripId}/journal/shares` + public `/api/shares/{token}`)
  - `backend/Wegmarkerl.Businesslogic/Services/ShareProjectionService.cs`, `ShareTokenCache.cs`, `TripAuthorizationService.cs` (scoped attachment auth for personal journal links), `TripService.cs` (revokes member share links & poisons `ShareTokenCache` on member removal / leave / Editor→Viewer demotion)
  - `backend/Wegmarkerl.Businesslogic/Rules/ShareScopeRules.cs` (`ShareScopeType.Journal`, `IncludeJournal`; for a journal link `CanAccessAttachment` only checks membership in the allowed image set it is given)
  - **Legacy note marker (`legacyNote`):** notes seeded from the pre-journal `JournalNote` (`JournalAutoFillRules` opener and spill pages through `JournalPagePlacement.LegacyNote`, and `JournalService.SyncLegacyNoteToExistingChapterAsync` when the legacy note is saved) carry `JournalElementDoc.LegacyNote = true`, and `JournalShareDocument.Build` is the only place that removes them from a link (README: journal notes are never shared). `JournalService.SaveChapterAsync` runs `JournalLegacyNoteMarker.Reconcile` after validation: the server compares each incoming element with the stored element of the same id, keeps the marker while the text is identical (even if the client omitted it) and clears it once the text differs (even if the client echoed it); an element the server did not mark keeps what the client sent. The marker lives in the chapter JSON, so there is no migration. Trip ZIP export and import carry the chapter JSON as is, so the marker travels with it. Any new writer of chapter JSON or any new share consumer must go through these two places; the frontend type must mirror the field and send it back unchanged on save.
  - **Journal share filter (one path):** `Services/JournalShareResolver.ResolveAsync` is the only way from a share link to journal content. It loads the chapter, fills it in memory with `JournalAutoFillRules.EnsureAutoFilled` over `JournalDayFactBuilder` facts, runs `Rules/JournalShareDocument.Build` (drops upcoming and undated day pages and the custom pages after them, drops every element marked `legacyNote` and the custom spill pages that leaves empty, strips `bookingRef` unless `IncludeTickets`, derives `AllowedImageIds` from the shown pages) and builds the cover with `JournalShareDocument.BuildCover` from the owner's `journal_books` row. `ShareProjectionService.BuildSharedJournalAsync` (payload, flat `days`/`stops`/`countries`/`images` lists, `today`, `beginsOn`, `cover`) and `TripAuthorizationService.AuthorizeSharedAttachmentAsync` (attachment access, `404` when not allowed) both call it, so the payload and the downloadable images cannot drift apart. A new element type that shows an attachment must be added to `JournalShareDocument.Build`'s allowed-image rule, or its image will not be downloadable on a link. Changing `SharedJournalDto`, the cover rules or the page filter also changes `SharedTripViewer` / the read-only book, `docs/API_CONTRACT.md` and `JournalShareDocumentTests` / `JournalScrapbookTests`.
  - `frontend/src/components/sharing/ShareModal.tsx`, `ShareDialog.tsx`, `CollaboratorsModal.tsx`
  - `frontend/src/pages/SharedTripViewer.tsx` (uses `ReadOnlyJournalBook` for `Journal` and `FullTrip + IncludeJournal` links), `InviteAcceptPage.tsx`, `frontend/src/components/trips/PendingInvitations.tsx`
- **Attachments, image editing & ZIP backups:**
  - `backend/Wegmarkerl.Businesslogic/Services/AttachmentService.cs`, `BackupService.cs` (exports caller's active `JournalChapter` in `ExportTripZipAsync`, remaps day/attachment GUIDs on import, exports all chapters, sharing flags and every user's book document in `ExportAdminDisasterBackupAsync`)
  - `backend/Wegmarkerl.Businesslogic/Storage/LocalFileStorage.cs`
  - `backend/Wegmarkerl.Businesslogic/Security/SecurityPrimitives.cs` (`ImageMetadataStripper`)
  - `frontend/src/components/media/ImageEditorModal.tsx`, `tickets/TicketsPanel.tsx`, `tickets/TicketsDrawer.tsx`
  - **Coupling note:** Changing entity fields on `Trip`, `TripDay`, `TripDayWeather`, `Stop`, `TravelLeg`, `Attachment`, or `JournalChapter` requires updating `BackupService.cs` (ZIP export/import serialization & schema validation) and `ShareProjectionService.cs` (if share-visible).
- **Tests:** `ShareScopeRulesTests.cs`, `ShareScopeRulesMutationTests.cs`, `JournalShareDocumentTests.cs`, `JournalDayFactBuilderTests.cs`, `JournalScrapbookTests.cs`, `EmailInvitationTests.cs`, `RoleMatrixAuthorizationTests.cs`, `ImageMetadataStripperGifTests.cs`, `ImageMetadataStripperWebpTests.cs`, `WebpMetadataIntegrationTests.cs`, `ShareModal.test.tsx`, `CollaboratorsModal.test.tsx`, `PendingInvitations.test.tsx`.

---

### 2.7 Personal & Group Packing + Offline PWA
- **Backend:**
  - `backend/Wegmarkerl.API/Controllers/PackingController.cs`, `SavedPackingListsController.cs`, `GroupPackingController.cs`
  - `backend/Wegmarkerl.Businesslogic/Services/PackingListService.cs`, `PackingFillService.cs`, `GroupPackingService.cs`
  - `backend/Wegmarkerl.Businesslogic/Rules/PackingMergeRules.cs`
  - `backend/Wegmarkerl.Entities/DTOs/PackingDtos.cs`, `Helpers/DefaultCategories.cs`
- **Frontend:**
  - `frontend/src/components/packing/packingModel.ts`, `groupPackingModel.ts`, `usePackingList.ts`, `useGroupPacking.ts`
  - `frontend/src/components/packing/PackingPanel.tsx`, `PackingPhoneList.tsx`, `PackingDock.tsx`, `PackingCard.tsx`, `PackingRow.tsx`, `SwipeRow.tsx`, `BagBar.tsx`, `FillDialog.tsx`, `GroupPackingCard.tsx`
  - `frontend/src/lib/categories.ts` (must match `DefaultCategories.cs` keys and `en.json`/`de.json` labels)
- **Offline cache & PWA:**
  - `frontend/src/lib/offline.ts` (caches pinned trip detail + packing state in IndexedDB/localStorage—update whenever `TripDetailDto` or packing payload shapes change)
  - `frontend/src/lib/pwaUpdate.ts`, `pwaInstall.ts`, `frontend/vite.config.ts`
- **Tests:** `PackingMergeRulesTests.cs`, `PackingListTests.cs`, `PackingFillTests.cs`, `GroupPackingIntegrationTests.cs`, `packingModel.test.ts`, `groupPackingModel.test.ts`, `offline.test.ts`, `categories.test.ts`.

---

### 2.8 Auth, OIDC & Abuse Protection
- **Backend:**
  - `backend/Wegmarkerl.API/Controllers/AuthController.cs`
  - `backend/Wegmarkerl.Businesslogic/Services/AuthService.cs`
  - `backend/Wegmarkerl.Businesslogic/Auth/RuntimeOidcClient.cs` (uses `OutboundUrlValidator` without `TrustedProviderHosts`)
  - `backend/Wegmarkerl.Businesslogic/Security/SetupTokenProvider.cs`, `LoginThrottle.cs`
  - `backend/Wegmarkerl.API/Middleware/CsrfValidationMiddleware.cs`, `ClientIpPartition.cs`, `SecurityHeadersMiddleware.cs`
  - `backend/Wegmarkerl.API/Program.cs` (cookie policy, rate-limit policies, forwarded headers)
- **Frontend:**
  - `frontend/src/app/AuthContext.tsx`, `frontend/src/lib/api.ts` (CSRF header + 401 handling), `frontend/src/lib/sessionKeys.ts`
  - `frontend/src/pages/AuthPage.tsx`, `ResetPasswordPage.tsx`, `AdminSettingsPage.tsx`
- **Tests:** `LoginThrottleTests.cs`, `AuthLifecycleAndSecurityTests.cs`, `OidcTests.cs`, `AbuseThrottlingTests.cs`, `RateLimitAndProxyTests.cs`, `AuthContext.test.tsx`.

---

### 2.9 Weather & Geocoding
- **Backend:**
  - `backend/Wegmarkerl.API/Controllers/ConfigAndGeoController.cs`
  - `backend/Wegmarkerl.Businesslogic/Services/WeatherService.cs`, `DayWeatherRecorder.cs`, `DayWeatherCaptureService.cs`, `GeocodingService.cs`
  - `backend/Wegmarkerl.Businesslogic/Weather/WeatherProviders.cs` (Open-Meteo)
  - **Stored day weather (weather snapshot ↔ journal auto-fill ↔ backup):**
    - `TripDayWeather` (one row per `TripDay`, cascade delete, table `trip_day_weather`) is written only by `DayWeatherRecorder`, under `DayWeatherCaptureRules` (today: latest wins; past day: only when missing; future and undated days: never). "Today" is the server-local date from `TimeProvider`, the same source as `JournalResponseDto.Today`.
    - Two capture paths: `WeatherService.GetTripDayWeatherAsync` (member path only; `GetSharedDayWeatherAsync` never stores) and the hosted `DayWeatherCaptureService` (`DayWeatherCaptureInterval` is the tick period, `DayWeatherStaleAfter` (shorter, so every tick finds the previous capture stale) is the staleness window, `MaxDayWeatherCapturesPerRun`; `RunOnceAsync` is one pass). Both reuse the weather cache and coalescer and use no routing budget. The hosted pass does nothing when the weather provider is disabled or lacks its key.
    - The journal reads the snapshot through `JournalDayFactBuilder` (see Auto-fill contract). `BackupService` exports it as `days[].weather` in the trip ZIP and the admin backup, and the trip ZIP import validates it and attaches it to the remapped day.
    - Changing `TripDayWeather` fields requires updating `DayWeatherCaptureRules.Apply`, `JournalFactWeather` in `JournalDayFactBuilder`, `ExportDayWeatherData`/`ImportDayWeather` in `BackupService` and the migration.
  - `backend/Wegmarkerl.Businesslogic/Geocoding/GeocodingProviders.cs` (Photon/Nominatim), `Google/GooglePlacesGeocodingProvider.cs`
- **Frontend:**
  - `frontend/src/lib/weather.ts`, `frontend/src/components/weather/WeatherWidgets.tsx` (`DayWeatherToggle`, `DayWeatherStrip`, `StopWeatherBadge`)
  - `frontend/src/components/timeline/QuickAddBar.tsx` & `stops/StopDetailDrawer.tsx` (place search autocomplete)
- **Tests:** `WeatherUnitTests.cs`, `WeatherIntegrationTests.cs`, `DayWeatherTests.cs`, `DayWeatherCaptureRulesTests.cs`, `GoogleProviderTests.cs`, `weather.test.ts`, `WeatherWidgets.test.tsx`.

---

## 3. Shared Components & Core Modules Lookup

Before changing props, visual sizing, DOM structure, or return types in any module below, check every listed consumer.

| Shared Component / Module | Consumers | Contract / Gotchas to Preserve |
| :--- | :--- | :--- |
| `frontend/src/components/timeline/DayHeader.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Two-tier layout (title + date/stop count on top; compact actions row right-aligned below; optional `statusBar` third row for schedule conflicts). Must remain clean on both editable and read-only shared views. |
| `frontend/src/components/layout/TripLayout.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Desktop list/split/map view switcher and responsive mobile tabs; preserves map height and scroll containers. |
| `frontend/src/components/map/TripMap.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Accepts `MapFocusTarget` (monotonic `nonce`), renders markers + route legs, supports click-to-focus, respects `prefers-reduced-motion`, handles light/dark style switches and `?share=` token. |
| `frontend/src/components/timeline/RouteConnector.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Displays road/transit/manual legs with Departure/Arrival inputs (preserved on save) and optional inline schedule gap/conflict cues; `readOnly` mode for shared views; `showScheduleStatus` gates gap/conflict cues independently of `readOnly`; `supportsTransit` controls transit auto-routing vs. manual-only; `onFocusLeg` focuses map. |
| `frontend/src/components/timeline/StopCard.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Click selects & focuses stop on map; renders inset fixed-time plate (`isTimeFixed`) and `+1` overnight end marker; drag handle hidden in `readOnly` mode; shows `StopWeatherBadge`. |
| `frontend/src/components/weather/WeatherWidgets.tsx` | `DayHeader.tsx` (`TripWorkspace`, `SharedTripViewer`), `StopCard.tsx`, `StopDetailDrawer.tsx` | Supports `compact` sizing in `DayHeader`; gracefully hides when dates are outside forecast range. |
| `frontend/src/components/stops/StopDetailDrawer.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Must respect `readOnly` and never render private-note controls or edit actions in shared view. |
| `frontend/src/components/tickets/TicketsPanel.tsx` & `TicketsDrawer.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx`, `StopDetailDrawer.tsx` | Attachment URLs must carry `?share=` token when opened from `SharedTripViewer`. |
| `frontend/src/components/notes/NotesPanel.tsx` & `NotesDrawer.tsx` | `TripWorkspace.tsx`, `SharedTripViewer.tsx` | Respects `readOnly` and share-scope filtering. |
| `frontend/src/components/layout/Shell.tsx` & `SettingsMenu.tsx` | `TripsDashboard.tsx`, `TripWorkspace.tsx`, `AtlasPage.tsx`, `JournalPage.tsx`, `AdminSettingsPage.tsx` | Top navigation shell (Atlas `/atlas` and Journal `/journal` toggles), theme/language switchers, PWA install/update triggers, admin link visibility. |
| `frontend/src/components/ui/controls.tsx` (`SegmentedControl`, etc.) & `components/ui/*` | All pages (`DayHeader`, `TripLayout`, `AdminSettingsPage`, `PackingPanel`, `AtlasPage`, `JournalPage`, modals/drawers) | `SegmentedControl` supports `compact` size; avoid changing default padding/heights without checking dense headers (`DayHeader`, `TripLayout`, `BagBar`). |
| `frontend/src/lib/api.ts` & `frontend/src/lib/types.ts` | Entire frontend | Single source of truth for API paths, CSRF headers, error parsing, and DTO TypeScript shapes; must stay aligned with `Wegmarkerl.Entities/DTOs/` and `docs/API_CONTRACT.md`. |
| `frontend/src/lib/tripCache.ts` & `atlasCache.ts` | `TripWorkspace.tsx`, `TripsDashboard.tsx`, `AtlasPage.tsx`, `JournalPage.tsx`, `useAtlas.ts`, `components/journal/useJournal.ts` | React Query keys and optimistic mutation helpers; any new trip/stop mutation must update or invalidate both caches when countries/dates change. |
| `frontend/src/lib/safeUrl.ts` | `StopDetailDrawer.tsx`, `TicketsPanel.tsx`, `NotesPanel.tsx`, `AdminSettingsPage.tsx` | Blocks `javascript:` / unsafe protocols on user-supplied links. |
| `backend/Wegmarkerl.Entities/Helpers/DtoMapper.cs` | All backend services & controllers | Central entity → DTO mapping; check every caller (including `ShareProjectionService` and `AdminSettingsDto`) when modifying entity properties. |
| `backend/Wegmarkerl.Entities/Helpers/PatchField.cs` | `TripsController`, `StopsAndLegsController`, `PackingController`, `GroupPackingController` | Distinguishes "omitted" vs. "explicitly set to null" in PATCH requests. |
