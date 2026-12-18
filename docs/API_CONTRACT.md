# Wegmarkerl REST API Contract (v1)

All routes are prefixed with `/api`. JSON uses `camelCase` and strict numbers (`JsonNumberHandling.Strict`).
Auth uses HTTP-only session cookie (`wegmarkerl_session`) + `X-CSRF-Token` header on mutating requests (returned in `/api/auth/me` & `/api/auth/csrf`).

## Auth & Users (`/api/auth`)
- `GET /api/auth/status` → `{ hasUsers: boolean, allowLocalRegistration: boolean, oidcEnabled: boolean, oidcDisplayName: string }`
- `GET /api/auth/me` → `200 { id, email, displayName, role: "Admin"|"User", locale: "en"|"de", csrfToken, atlasWaiting }` or `401`
- `POST /api/auth/register` `{ email, displayName, password, inviteToken?, setupToken? }` → `201` (sets session cookie; first user becomes `Admin` and must send the setup token from the server log or `Wegmarkerl:SetupToken`, else `403`)
- `POST /api/auth/login` `{ email, password }` → `200` (sets session cookie)
- `POST /api/auth/logout` → `204`
- `PATCH /api/auth/me` `{ displayName?, locale? }` → `200`
- `POST /api/auth/reset-password` `{ token, newPassword }` → `204`
- `GET /api/auth/oidc/login?returnUrl=...` → `302` redirect to OIDC IdP (Authorization Code + PKCE)
- `GET /api/auth/oidc/callback` → exchanges code, links/provisions user, sets cookie, redirects to `/`

## Admin Settings & Users (`/api/admin`) - requires `Admin` role
- `GET /api/admin/settings` → `{ allowLocalRegistration, allowOidcAutoProvision, oidcEnabled, oidcDisplayName, oidcIssuerUrl, oidcClientId, oidcClientSecretConfigured, oidcScopes, oidcAdminGroupClaim, oidcAdminGroupValue, osmTileUrl, osmTileAttribution, tileMaxZoom (1–22, default 19; used for custom tile URLs), mapProvider: "osm"|"google", googleMapType: "roadmap"|"satellite"|"hybrid"|"terrain", googleApiKeyConfigured, routingProvider: "osrm"|"openrouteservice"|"valhalla"|"google"|"none", routingBaseUrl, routingApiKeyConfigured, transitRoutingProvider: "none"|"motis", transitRoutingBaseUrl, geocodingProvider: "photon"|"nominatim"|"google", geocodingBaseUrl, maxUploadMb, defaultUnits: "km"|"mi" }`
- `PUT /api/admin/settings` → same fields (`oidcClientSecret?`, `routingApiKey?`, `googleApiKey?` only updated if non-empty) → `200`
  - `400` when `mapProvider: "google"` and no Google key is supplied or stored, or when `routingProvider`/`geocodingProvider` is `"google"` while `mapProvider` is not (Google Maps Platform terms), or when `tileMaxZoom` is outside 1–22
  - When a new `googleApiKey` is supplied or `mapProvider` switches to `"google"`, the key is first tested against Map Tiles, Routes and Places (one cheap request each). If Google refuses it, nothing is saved and the response is `400` problem JSON with extra fields `{ code: "invalidKey"|"serviceDisabled"|"rejected"|"unreachable", field: "googleApiKey", api: "Map Tiles API"|"Routes API"|"Places API (New)"|null }`. Google server errors (5xx) count as `unreachable`. A used-up quota (429) is not a key problem: if nothing else fails, the save goes through and the `200` response carries `googleKeyWarning: "quota"` (absent/null otherwise and on `GET`)
- `POST /api/admin/routing/recalculate[?onlyFallback=true|false]` → `200 { queuedCount, skippedCount, truncated }` (admin bulk recalculation across all trips; retries `Fallback` legs by default, or all non-manual routable legs when `onlyFallback=false`; caps public non-trusted routers at 100 legs per trigger while trusted self-hosted routers are uncapped)
- `GET /api/admin/users` → `[{ id, email, displayName, role, isActive, createdAt }]`
- `PATCH /api/admin/users/{userId}` `{ role?, isActive? }` → `200`
- `POST /api/admin/users/{userId}/reset-link` → `{ resetUrl, expiresAt }`
- `GET /api/admin/backup` → `application/zip` disaster-recovery archive (`backup.json` includes every user's `journalBooks`; the trip ZIP export does not)

## Public Client Config (`/api/config`)
- `GET /api/config` → `{ osmTileUrl, osmTileAttribution, tileMaxZoom, mapProvider, googleMapType, defaultUnits, maxUploadMb, weatherEnabled, defaultTemperatureUnit, geocodingProvider, routingProvider, hasLocalTileFonts, transitRoutingEnabled }` (safe public subset for MapLibre, timeline & upload UI; never contains API keys)

## Self-Hosted PMTiles Basemaps (`/api/map/selfhosted`)
Requires a signed-in session **or** `share=<token>` of an active share link (else `401`); rate limit `tiles` (1200/min/IP and per share link).
- `GET` / `HEAD /api/map/selfhosted/{fileName}` → serves `{Storage:TilesPath}/{fileName}` (`*.pmtiles`, strict filename validation) with HTTP Range support (`206 Partial Content`, `Accept-Ranges: bytes`); `400` on invalid filename, `404` if missing.
- `GET /api/map/selfhosted/fonts/{fontstack}/{range}` → serves optional local MapLibre glyph PBFs from `{Storage:TilesPath}/fonts/{fontstack}/{range}` (`*.pbf`).

## Google Map Tiles Proxy (`/api/map`)
Only active when `mapProvider` is `"google"` (else `404`). Requires a signed-in session **or** `share=<token>` of an active share link (else `401`). The Google key never leaves the server.
- `GET /api/map/tiles/{z}/{x}/{y}?lang=de|en&share=...` → tile image (`0 ≤ z ≤ 22`, `0 ≤ x,y < 2^z`, else `400`; `502` if Google refuses); rate limit `tiles` (1200/min/IP)
- `GET /api/map/viewport?zoom&north&south&east&west&lang&share` → `{ copyright, maxZoom, maxZoomRects: [{ maxZoom, north, south, east, west }] }` (Google attribution for the visible area; the deepest zoom Google has imagery for at its centre; and Google's areas with their deepest zoom, which the map applies on every movement so zooming stops at the limit). `zoom` and all `maxZoom` values are Google tile zoom (256px tiles), one level above MapLibre's map zoom

## Trips (`/api/trips`)
- `GET /api/trips` → `[{ id, title, description, startDate, endDate, coverAttachmentId, role, dayCount, stopCount, updatedAt }]`
- `POST /api/trips` `{ title, description?, startDate?, endDate?, createDefaultJourneys?: boolean }` → `201 TripDetailDto`
- `GET /api/trips/{tripId}` → `TripDetailDto`:
  ```json
  {
    "id": "uuid", "title": "...", "description": "...", "startDate": "2026-05-13", "endDate": "2026-05-17",
    "coverAttachmentId": null, "generalNotes": "...", "role": "Owner", "rowVersion": 1,
    "categories": [{ "id": "uuid", "tripId": null, "translationKey": "cat.hotel", "name": "Accommodation", "icon": "bed", "colorHex": "#1B5E4B", "sortOrder": 1 }],
    "days": [{
      "id": "uuid", "kind": "Outbound|Day|Transit|Return", "date": "2026-05-13", "title": "...", "sortOrder": 0, "notes": "...",
      "stops": [{
        "id": "uuid", "tripDayId": "uuid", "categoryId": "uuid", "sortOrder": 0, "title": "...",
        "startTime": "09:00", "endTime": "11:00", "latitude": 48.2082, "longitude": 16.3738,
        "address": "...", "websiteUrl": "...", "bookingRef": "...", "metadataJson": null,
        "notes": "...", "isPrivateNotes": false, "isTimeFixed": false, "rowVersion": 1,
        "attachments": [{ "id": "uuid", "ownerType": "Stop", "ownerId": "uuid", "kind": "Image|TicketPdf|TicketImage|Link", "label": "...", "fileName": "...", "contentType": "...", "sizeBytes": 1234, "externalUrl": null, "bookingCode": null, "createdAt": "..." }]
      }],
      "legs": [{
        "id": "uuid", "tripDayId": "uuid", "fromStopId": "uuid", "toStopId": "uuid",
        "mode": "Walk|Bike|Car|Transit|Train|Flight|Custom", "isManualOverride": false,
        "durationMinutes": 14, "distanceMeters": 1100, "routeGeoJson": "{...}",
        "carrier": null, "lineOrFlightNumber": null, "departureTime": null, "arrivalTime": null, "bookingRef": null, "notes": null
      }]
    }],
    "attachments": [],
    "members": [{ "userId": "uuid", "email": "...", "displayName": "...", "role": "Owner|Editor|Viewer" }]
  }
  ```
- `PATCH /api/trips/{tripId}` `{ title?, description?, startDate?, endDate?, generalNotes?, shiftDays?: boolean }` → `200 TripDetailDto`
- `DELETE /api/trips/{tripId}` → `204`
- `GET /api/trips/{tripId}/export` → `application/zip`
- `POST /api/trips/import` (`multipart/form-data` `file`) → `201 TripDetailDto`

## Days (`/api/trips/{tripId}/days`)
- `POST /api/trips/{tripId}/days` `{ kind: "Outbound"|"Day"|"Transit"|"Return", date?, title, insertAtIndex? }` → `201 TripDayDto`
- `PATCH /api/trips/{tripId}/days/{dayId}` `{ kind?, date?, title?, notes?, sortOrder? }` → `200 TripDayDto`
- `DELETE /api/trips/{tripId}/days/{dayId}` → `204`

## Categories (`/api/trips/{tripId}/categories`)
- `POST /api/trips/{tripId}/categories` `{ name, icon, colorHex }` → `201 CategoryDto`
- `DELETE /api/trips/{tripId}/categories/{categoryId}` → `204`

## Stops & Drag-and-Drop (`/api/trips/{tripId}/stops`)
- `POST /api/trips/{tripId}/days/{dayId}/stops` `{ title, categoryId?, insertAtIndex?, startTime?, endTime?, latitude?, longitude?, address?, websiteUrl?, bookingRef?, metadataJson?, notes?, isPrivateNotes?, isTimeFixed? }` → `201 { stop, recalculatedLegs }` (`400` if `isTimeFixed: true` without `startTime`)
- `PATCH /api/trips/{tripId}/stops/{stopId}` `{ title?, categoryId?, startTime?, endTime?, latitude?, longitude?, address?, websiteUrl?, bookingRef?, metadataJson?, notes?, isPrivateNotes?, isTimeFixed?, rippleDeltaMinutes?: number }` → `200 { stop, updatedStops?, recalculatedLegs }` (`400` if `isTimeFixed: true` without `startTime`; clearing `startTime` resets `isTimeFixed` to `false`; `rippleDeltaMinutes` skips `isTimeFixed` stops and preserves durations at midnight instead of clamping independently)
- `POST /api/trips/{tripId}/days/{dayId}/times` `{ expectedStopIds: string[], anchor?: { stopId, expectedRowVersion, startTime?, endTime?, isTimeFixed }, updates: [{ stopId, expectedRowVersion, startTime?, endTime? }] }` → `200 TripDayDto` (atomic batch time update for previewed schedule reflow and Undo; `409` if `expectedStopIds` order or any `expectedRowVersion` is stale; `400` if empty, any `updates` target has `isTimeFixed: true`, `anchor` sets `isTimeFixed: true` without `startTime`, or any stop does not belong to `dayId`)
- `POST /api/trips/{tripId}/stops/reorder` `{ stopId, targetDayId, targetIndex }` → `200 { affectedDays: TripDayDto[] }`
- `DELETE /api/trips/{tripId}/stops/{stopId}` → `200 { affectedDay: TripDayDto }`

## Travel Legs (`/api/trips/{tripId}/legs`)
- `PUT /api/trips/{tripId}/legs/{legId}` `{ mode, isManualOverride, durationMinutes?, distanceMeters?, carrier?, lineOrFlightNumber?, departureTime?, arrivalTime?, bookingRef?, notes?, forceRecalculate? }` → `200 TravelLegDto` (when `isManualOverride: false`, recalculates via the configured routing provider on mode change, leaving manual override, transit departure-time change, `None`/`Pending` status, or `forceRecalculate: true` (which bypasses the 20-minute route cache); `Transit`/`Train` are routed by the `google` provider or the optional `motis` transit router, using an approximate UTC departure time derived from the origin stop's longitude offset when `departureTime` is in the future; switching to an unsupported mode clears any stale road geometry)
- `POST /api/trips/{tripId}/days/{dayId}/recalculate-legs[?onlyProvider=google]` → `200 TravelLegDto[]`
  - Reserves one routing call per routable leg (supported mode with both stop coordinates) from the caller's budget and the instance-wide budget before touching anything, and bypasses the 20-minute route cache on full day recalculation. If either budget can't cover the day: `429` and no leg changes.
  - `onlyProvider=google` recalculates only legs Google routed (any other value → `400`). The app calls it when an editor opens a day on a non-Google map.
  - `routeGeoJson` is a GeoJSON LineString, or for Google routes a Feature `{"type":"Feature","properties":{"provider":"google"},"geometry":<LineString>}`. Google lines are never drawn on a non-Google map. When the current router can't route a Google leg's mode (train, transit), only its line is removed; time and distance stay.

Route calculation is asynchronous. Responses that change legs (stop create/update/reorder/delete, `PUT /legs`, `recalculate-legs`) return the legs with `routingStatus`:
- `Pending`: queued; the app polls `GET /api/trips/{tripId}` until no leg is pending.
- `Calculated`: provider route stored. `Fallback`: straight line (provider failed, routing set to none, or a routing budget is spent). `Manual`: manual override. `None`: no coordinates or mode not routable.

Provider calls are limited per user (`RateLimiting:StopRoutingPermitLimit`, default 60/min) and per instance (`RateLimiting:RoutingGlobalPermitLimit`, default 60/min); cached routes (20 min, non-Google) are free. Over budget, edits still succeed and their legs get `Fallback`.

## Geocoding (`/api/geocoding`)
- `GET /api/geocoding/search?q=...&lang=de|en` → `[{ displayName, name, latitude, longitude, address }]`

## Attachments (`/api/trips/{tripId}/attachments`)
- `POST /api/trips/{tripId}/attachments` (`multipart/form-data`: `ownerType`, `ownerId`, `kind`, `label`, `bookingCode?`, `file?`, `externalUrl?`) → `201 AttachmentDto`
  - JPEG (APP1 EXIF/XMP, APP13, COM), PNG (eXIf, tEXt, zTXt, iTXt), WebP (`EXIF`/`XMP ` RIFF chunks; VP8X flags and RIFF size are fixed up), and GIF (comment and XMP/application blocks, keeping the animation loop block) metadata is stripped before storage. The same stripping applies to image attachments restored via `POST /api/trips/import`.
- `GET /api/attachments/{attachmentId}` → streams file (checks user session membership)
- `DELETE /api/trips/{tripId}/attachments/{attachmentId}` → `204` (an image placed as a `photo` or in a `photo-strip` of the trip's chapters is removed from those documents in the same save, bumping their `revision`)

## Collaborators & Invites (`/api/trips/{tripId}/members`)
- `POST /api/trips/{tripId}/members` `{ email, role: "Editor"|"Viewer" }` → `200 TripEmailInvitationDto { id, email, role, createdAt }` (Owner only). Creates a **pending invitation** keyed by the normalized email; it never adds the person directly and grants no access. The response is identical whether or not an account exists for that email (no display name, no existence hint). Re-inviting the same email updates the pending role. `400` for `Owner` role or an invalid email, `409` if a member with that email already exists, at most 100 pending invitations per trip.
- `GET /api/trips/{tripId}/members/invitations` → `200 TripEmailInvitationDto[]` (Owner only)
- `DELETE /api/trips/{tripId}/members/invitations/{invitationId}` → `204` (Owner only; `404` if not on this trip)
- `PATCH /api/trips/{tripId}/members/{userId}` `{ role: "Owner"|"Editor"|"Viewer" }` → `200`
- `DELETE /api/trips/{tripId}/members/{userId}` → `204`
- `POST /api/trips/{tripId}/invites` `{ role: "Editor"|"Viewer", expiresInHours?: number }` → `201 { token, inviteUrl, role, expiresAt }`
- `POST /api/invites/{token}/accept` → `200 { tripId }`

### Invitations addressed to the current user (`/api/invitations`)
Matched case-insensitively against the signed-in account's email. Only accounts that already existed when the invitation was created or last re-sent can see or accept it (there is no email verification, so a later sign-up with that address must not inherit it); accepting when already a member just removes the invitation without changing the role. Invitations for other emails behave as missing (`404`). Deleting a trip removes its pending invitations.
- `GET /api/invitations` → `200 [{ id, tripId, tripTitle, invitedByDisplayName, role, createdAt }]`
- `POST /api/invitations/{invitationId}/accept` → `200 { tripId }` (becomes a `TripMember` with the invited role; the invitation is deleted)
- `POST /api/invitations/{invitationId}/decline` → `204` (the invitation is deleted)

## Public Share Links (`/api/trips/{tripId}/shares`, `/api/trips/{tripId}/journal/shares` & `/api/shares/{token}`)
- `GET /api/trips/{tripId}/shares` → `ShareLinkDto[]` (Owner-only; lists all active share links on the trip including Editor-created personal journal links with `createdByDisplayName`)
- `POST /api/trips/{tripId}/shares` `{ label, scopeType: "FullTrip"|"Days"|"Stops"|"Journal", scopedDayIds[], scopedStopIds[], includePrivateNotes, includeTickets, includeJournal?, expiresAt? }` → `201 ShareLinkDto` (`includeJournal` is only valid with `FullTrip` or `Journal`; Owner journal links bind dynamically via `journalChapterId: null`)
- `DELETE /api/trips/{tripId}/shares/{shareId}` → `204` (Owner-only; revokes any link on the trip and poisons `ShareTokenCache`)
- `GET /api/trips/{tripId}/journal/shares` → `ShareLinkDto[]` (Owner sees Owner journal links; Editor sees their own personal journal links; Viewer `403`)
- `POST /api/trips/{tripId}/journal/shares` `{ label?, expiresAt? }` → `201 ShareLinkDto` (Owner creates dynamic `Journal` link with no chapter id: it serves the shared chapter while shared mode is on, else the creator's own personal chapter, and only while its creator is still an Owner of the trip, otherwise `404`; Editor on a personal chapter creates a `Journal` link pinned to their personal `JournalChapterId`; opted-in Editor or Viewer `403`)
- `DELETE /api/trips/{tripId}/journal/shares/{shareId}` → `204` (Owner can revoke any link on the trip; Editor can revoke their own personal journal link; poisons `ShareTokenCache`)
- `GET /api/shares/{token}` → `200 SharedTripDto` (server-side filtered to scope; strips private notes & tickets unless enabled; includes `journal: SharedJournalDto | null` only when `scopeType == "Journal"` or `includeJournal == true`).
  - **`SharedJournalDto`** `{ tripId, title, startDate, endDate, isActive, currentDayNumber, days, countries, stops, images, schemaVersion, documentJson, cover, today, beginsOn }`. The chapter is auto-filled in memory (never persisted), upgraded to schema v2 and filtered on the server for **every** journal link, personal or dynamic, and for `FullTrip` links with `includeJournal`:
    - Pages of days with `date > today`, or without a date, are removed, and so are the custom pages that follow them until the next shown day page. The opener always stays. Nothing of an upcoming or undated day reaches the link: not its page, stops, country, photos, nor its day id in `documentJson` (`generatedDayKeys`/`removedDayKeys` are pruned to shown days).
    - Notes seeded from the legacy journal note carry `legacyNote: true` in the stored chapter and are removed from `documentJson` on every link, together with any custom spill page they leave empty, until the person edits that note's text in the book. Pages that were already empty are not touched.
    - `days`, `countries`, `stops` and `images` are filtered to shown days by the same rule. A country that only appears on upcoming or undated days is never listed. `images` lists only images a shown page can display.
    - `today` is the server-local date, the single clock for the link (clients never use their own). `beginsOn` is the first day's date while no day page is shown yet (a link opened before the trip starts shows the opener only), otherwise `null`.
    - `cover` is `{ title, nameLine, linen, foil, emblem, front, photoAttachmentId }` from the book of the chapter's owner (the trip owner for the shared chapter), with catalog defaults when the owner has no book; `title` and `nameLine` are `null` when never written. A cover photo of another trip, or of an upcoming day, becomes `front: "label"` with `photoAttachmentId: null`. The inside cover and contents page are not shared.
    - Ticket elements carry no `bookingRef` unless the link has `includeTickets`, whether the element was auto-made or made by the user.
  - `GET /api/shares/{token}/attachments/{attachmentId}` on a journal-scope link serves only images in the link's allowed set (`photo`, `photo-strip` and matching `gallery` elements of shown pages, plus the cover photo). Any other attachment, including images of upcoming days and tickets, answers `404`.
- `GET /api/shares/{token}/attachments/{attachmentId}` → streams file ONLY if attachment belongs to an entity inside the share token's scope and passes ticket/privacy rules (`Journal` links, personal ones included, authorize only the images the link's shown pages display: `photo`, `photo-strip` and matching `gallery` elements, plus the cover photo; see the journal link rules above)

## Packing List (`/api/trips/{tripId}/packing` & `/api/packing/lists`)
Private per trip member; every member including `Viewer` may read and edit their own list. Excluded from `TripDetailDto`, share links, and trip ZIP exports. Creates use client-generated GUIDs (`PUT`) so writes are repeatable.
- `GET /api/trips/{tripId}/packing` → `200 PackingListDto` `{ id, bags: PackingBagDto[], categories: PackingCategoryDto[], packedCount, totalCount }` (creates the list with one default bag `"Suitcase"`, or `"Koffer"` for German `Accept-Language`, on first access)
- `PUT /api/trips/{tripId}/packing/categories/{categoryId}` `{ name }` → `200 PackingCategoryDto` (renames existing id; for unknown id, returns existing category on normalised-name match or creates at the end; `409` on rename conflict; max 40 categories)
- `POST /api/trips/{tripId}/packing/categories/{categoryId}/pack` `{ bagId }` → `200 PackingCategoryDto` (packs only unpacked items into `bagId`, or unpacks all items when `bagId` is `null`)
- `DELETE /api/trips/{tripId}/packing/categories/{categoryId}` → `204` (records dismissals for deleted items; idempotent)
- `POST /api/trips/{tripId}/packing/categories/{categoryId}/share` → `200 PackingShareToggleResponse` `{ list: PackingListDto, group: GroupPackingCardDto }` (atomically converts a personal category into a named shared category on the trip, merging into a matching normalized name if one exists; packed items stay claimed and packed by the caller, unpacked items arrive unclaimed; removes the personal category without writing dismissals; `404` if missing)
- `PUT /api/trips/{tripId}/packing/items/{itemId}` `{ categoryId, name, insertAtIndex?, bagId? }` → `200 PackingItemDto` (idempotent repeat for known id; clears matching dismissal; max 400 items)
- `PATCH /api/trips/{tripId}/packing/items/{itemId}` `{ name?, bagId? }` → `200 PackingItemDto` (`bagId` distinguishes omitted vs explicit `null`)
- `DELETE /api/trips/{tripId}/packing/items/{itemId}` → `204` (records dismissal; idempotent)
- `PUT /api/trips/{tripId}/packing/bags/{bagId}` `{ name }` → `200 PackingBagDto` (creates or renames; max 8 bags)
- `DELETE /api/trips/{tripId}/packing/bags/{bagId}` → `204` (unpacks items in that bag; `400` if removing the last bag)
- `GET /api/trips/{tripId}/packing/sources` → `200 PackingSourcesDto` `{ savedLists: PackingSourceDto[], trips: PackingSourceDto[] }`
- `POST /api/trips/{tripId}/packing/fill/preview` `{ savedListIds[], sourceTripIds[] }` (1 to 10 total) → `200 FillCategoryDto[]` (merged candidates with `state: "New"|"OnList"|"Dismissed"` and `sourceCount`)
- `POST /api/trips/{tripId}/packing/import` `{ categories: [{ id, name, insertAtIndex?, items: [{ id, name, bagId? }] }] }` → `200 ImportPackingResponse` `{ list, addedItemIds, createdCategoryIds }` (skips items already on the list; rejects atomically with `400` if over limits)
- `POST /api/trips/{tripId}/packing/import/undo` `{ itemIds[], categoryIds[] }` → `200 PackingListDto` (removes only listed items and now-empty categories without writing dismissals)
- `POST /api/trips/{tripId}/packing/save-as` `{ name, replaceSavedListId? }` → `200 SavedListDto` `{ id, name, categoryCount, itemCount }` (drops bags and packed ticks; `409` on duplicate name unless replacing; max 30 saved lists)
- `GET /api/packing/lists` → `200 SavedListDto[]`
- `PATCH /api/packing/lists/{listId}` `{ name }` → `200 SavedListDto`
- `DELETE /api/packing/lists/{listId}` → `204`

### Group Packing Card (`/api/trips/{tripId}/packing/group`)
Shared per trip; organized into named shared categories (`GroupPackingCategory`). Every trip member including `Viewer` may read, add shared categories and items, claim, or hand back items. Only the bringer can pack/unpack into one of their own bags on this trip, and `bagId` is only returned to the bringer (`null` for other members, who still see `isPacked`). Renaming, deleting or unsharing a shared category is allowed for its creator, `Editor`, or `Owner`; renaming or deleting an item is allowed for its creator, bringer, `Editor`, or `Owner` (`403` otherwise; re-sending the unchanged name is a no-op). `canDelete` in the DTOs reflects this rule and also gates renaming in the UI. Leaving a trip, being removed, or user deletion frees items brought by that user (unclaimed and unpacked) and nulls `CreatedByUserId` on user deletion. Excluded from `TripDetailDto`, share links, trip ZIP exports, and admin backups.
- `GET /api/trips/{tripId}/packing/group` → `200 GroupPackingCardDto` `{ categories: [{ id, name, sortOrder, unclaimedCount, canDelete, items: [{ id, categoryId, name, broughtByUserId, broughtByDisplayName, isBroughtByMe, isPacked, bagId, sortOrder, canDelete }] }], unclaimedCount, memberCount }`
- `PUT /api/trips/{tripId}/packing/group/categories/{categoryId}` `{ name }` → `200 GroupPackingCategoryDto` (renames existing id on this trip with `409` on normalized-name conflict; `404` if id belongs to another trip; for unknown id, returns existing category on normalized-name match or creates at the end; max 40 shared categories per trip)
- `DELETE /api/trips/{tripId}/packing/group/categories/{categoryId}` → `204` (idempotent; cascades category items; `403` unless creator, `Editor`, or `Owner`)
- `POST /api/trips/{tripId}/packing/group/categories/{categoryId}/unshare` → `200 PackingShareToggleResponse` `{ list: PackingListDto, group: GroupPackingCardDto }` (atomically moves a shared category into the caller's personal list, creating the default bag if needed, preserving the caller's packed bags, and clearing matching dismissals; `403` unless creator, `Editor`, or `Owner`; `409` if another member is bringing any item in the category; `404` if missing)
- `PUT /api/trips/{tripId}/packing/group/items/{itemId}` `{ categoryId, name, insertAtIndex? }` → `200 GroupPackingItemDto` (`400` if `categoryId` or `itemId` is empty; `404` if category is not on this trip or `itemId` belongs to another trip; idempotent repeat for known id on this trip; max 400 shared items per trip)
- `PATCH /api/trips/{tripId}/packing/group/items/{itemId}` `{ name?, broughtByMe?, bagId? }` → `200 GroupPackingItemDto` (`broughtByMe: true` returns `409` if already claimed by another member; `broughtByMe: false` returns `403` if claimed by another member and clears `bagId` when handing back; `bagId` distinguishes omitted vs explicit `null`, returns `403` if caller is not the bringer and `404` if bag does not belong to caller's list on this trip)
- `DELETE /api/trips/{tripId}/packing/group/items/{itemId}` → `204` (idempotent; `403` unless creator, bringer, `Editor`, or `Owner`)

## Scratch Map Atlas & Travel Journal (`/api/atlas` & `/api/trips/{tripId}/journal/*`)
Scratch progress is private per signed-in user; Travel Journal chapters default to personal per member and can optionally be shared collaboratively by the trip Owner with trip Editors (opt-in per Editor; Viewers stay personal). Server computes `TripStop.CountryCode` offline from bundled Natural Earth 1:10m outlines whenever stop coordinates are written or imported. Countries unlock on the Atlas per Advent-calendar rule on the first day a stop visits that country (`today >= unlockDate`), while scratching stays strictly on the Atlas and never locks the Journal.
- `GET /api/atlas` → `200 AtlasResponseDto` `{ countries: [{ code, state: "Scratched"|"UnderFoil"|"Planned", firstVisit: { tripId, tripTitle, startDate, endDate } | null, availableOn: string | null, strokes: string | null }], scratchedCount, underFoilCount, plannedCount, routes: [{ tripId, stops: [{ latitude, longitude, countryCode }] }] }` (trips without dates are ignored; countries unlock on `today >= unlockDate` from `TripDay.Date` / `TripDayKind`; `routes` includes started trips filtered to stops with `unlockDate <= today`)
- `PUT /api/atlas/countries/{code}/scratch` `{ strokes }` → `204` (normalizes `code` to uppercase; `400` if unknown code, missing `strokes`, or >32,768 UTF-8 bytes; `404` if not currently `UnderFoil` for the caller)
- `POST /api/atlas/countries/{code}/reveal` → `204` (`400` if unknown code; `404` if not earned; sets `ScratchedAt` and clears `Strokes` when `UnderFoil`; idempotent `204` when already `Scratched` without overwriting `ScratchedAt`)
- `GET /api/atlas/journal` → `200 JournalResponseDto` `{ trips: [{ tripId, title, startDate, endDate, countries, stops, note, imageAttachmentIds, images, canUploadPhotos, isActive, isUpcoming, currentDayNumber, days: [{ dayId, dayNumber, kind, date, title, isUpcoming, weather, hasTicket }], role, sharedJournalEnabled, useSharedJournal, activeChapter }], scratchedCount, underFoilCount, today }`. `today` is the server-local date (`TimeProvider.GetLocalNow()`), the single source for every `isUpcoming` in the response; clients never use their own clock. Includes **every trip the caller is a member of**, planned and undated ones too. Order is server-side and final: dated trips oldest-first (start, end, id), then undated trips by title (case-insensitive), then title (ordinal), then id. A day is `isUpcoming` when its resolved date is after `today` or it has no date; trips without dates are upcoming. Every trip lists all its `days` (each with `isUpcoming` and a nullable `weather` `{ condition, tempMinC, tempMaxC, locationLabel, date }`: the day's stored weather snapshot as a journal weather element shows it, `condition` being an element id such as `sunny`, `partly-cloudy`, `rain`; it is `null` for upcoming days, for days with no snapshot of their own date, and always on share payloads, whose `days` never carry it; the design tray fills a dropped weather element from it) and `hasTicket` (the day holds a ticket attachment: the server's own ticket test for the autopilot layout, which Assist's suggested layout reuses; always `false` on share payloads), and all its `stops`, so the client tells planned stops from arrived ones through the day. `images` and `imageAttachmentIds` are Image attachments only and, for an active trip, leave out those tied to days that have not started (they are the source for a cover-photo picker over readable trips). Each trip gets a chapter on first read: the read runs the idempotent auto-fill and itinerary reconcile (draft day pages for planned days, added days appended, vanished days kept only when the user touched them) and writes through the chapter `Revision` only when the document changed, so a repeated read leaves `revision` untouched. A client holding an older revision then gets the usual `409` with the latest chapter from `PUT /api/trips/{tripId}/journal/chapter`. Chapter documents are schema v2: at most 512 KB, 120 pages, 40 elements per page and 4,000 characters per note. The former `cover` member is gone; cover, bookplate and contents live in the per-user book document below. Legacy `JournalNote` text is migrated into the intro Note element
- `GET /api/atlas/journal/book` → `200 JournalBookDto { documentJson, revision, updatedAt }`: the caller's own book document. With no stored row it returns the default document with `revision: 0` and `updatedAt: null` and writes nothing. A `cover.photoAttachmentId` the caller can no longer read is left out of the returned document (the stored row is untouched). Document (`version: 1`, camelCase): `{ cover: { title?, nameLine?, linen, foil, emblem, front, photoAttachmentId? }, bookplate: { nameOverride? }, contents: { heading?, dedication?, chapters: { "<tripId>": { title?, hidden? } }, decor: JournalElementDoc[] } }`. Texts that are absent show the client's localized default.
- `PUT /api/atlas/journal/book` `{ expectedRevision, documentJson }` → `200 JournalBookDto`, or `409 JournalBookConflictResponseDto { message, latest: JournalBookDto }` (request size limit 80 KB; `expectedRevision: 0` inserts the first row, so a second client that also sends `0`, or any stale revision, gets the `409` with the latest document). Validation (`400`): document <= 64 KB UTF-8, `version` 1, `linen`/`foil`/`emblem`/`front` from `shared/journal/catalog.json`, `title`, `nameLine`, `nameOverride`, `heading` and chapter `title` <= 80 chars, `dedication` <= 160, <= 500 `chapters` entries keyed by trip GUID, <= 40 `decor` elements of type `photo` or `sticker` only (validated by the chapter element rules), and every photo id (cover and decor) must be an `Image` attachment on a trip the caller can read. The former `PUT /api/atlas/journal/cover` is removed.
- `PUT /api/trips/{tripId}/journal/chapter` `{ chapterId, expectedRevision, documentJson }` → `200 JournalChapterDto` or `409 JournalConflictResponseDto { message, latestChapter }` (request size limit 600 KB; validates schema v2 (a v1 document is upgraded first: `fillMode` `autopilot`, `removedDayKeys` `[]`, pages `arrangedBy: user` with `kind` `opener|day|custom`; `chapter.schemaVersion` and `documentJson` are always returned as v2), `fillMode` in `autopilot|assist|manual`, page `kind`, `arrangedBy` in `auto|user`, `removedDayKeys` <=500 day GUIDs, unknown `layoutId`/`slotId` accepted, <=512 KB UTF-8, <=120 pages, <=40 elements/page, <=1 `map`, <=1 `stamp` per country (a new stamp needs a `countryCode` the trip has already unlocked, stamps already stored, or retired (see `retiredStamps` below), stay valid only with the same id and country; otherwise `400`), spread-wide width <=196, reachable normalized bounds, `fontScale` `[0.65, 1.85]`, note `variant` (`lined|lined-untitled|unlined|sticky`) & `stickyColor` (`yellow|sage|rose|sky`), keepsake widgets (`stats`, `quote`, `ticket`, `weather`), `locked`, `showConnectingLines`, `showCaption`, note text <=4,000 chars, valid sticker IDs, and trip-owned `Image` attachments). Elements may carry `legacyNote` (bool, omitted when not set), which only the server clears: on save it is kept while that element's text equals the stored text of the element with the same `id`, and cleared once the text differs, whatever the client sent; an element the server never marked keeps the client's value (a client that sets it only hides the element from share links; the stored document also carries a server-owned `retiredStamps` list (`[{ id, countryCode }]`, oldest first, <=200, omitted when empty): a stamp that leaves the document on save is added with its country (`null` for a legacy stamp), one that returns is removed, and whatever a client sends in it is ignored. It lets the undo of a deleted page restore its stamps, and never reaches a share link or a trip import)
- `PATCH /api/trips/{tripId}/journal/settings` `{ sharedJournalEnabled }` → `200 JournalChapterStateDto` (Owner-only; turning it on copies the Owner's current personal chapter into the shared chapter, replacing a shared chapter left over from an earlier "off"; turning it off copies the live shared chapter over the Owner's personal one. Repeating the request you are already in changes no chapter, so no edit is lost)
- `PUT /api/trips/{tripId}/journal/membership` `{ useSharedJournal }` → `200 JournalChapterStateDto` (Editor-only opt-in/opt-out when `sharedJournalEnabled` is active; Viewer `403`)
- `PUT /api/trips/{tripId}/journal-note` `{ text }` → `204` (legacy compatibility shim; syncs into existing chapter starter note, marks that note `legacyNote` so it stays off share links, and preserves `journal_notes` behavior)
