# External Services & Privacy Guide

Wegmarkerl is a self-hosted application, but map rendering, geocoding, routing, and weather forecasts can call external services depending on how the instance administrator configures **Admin → Settings**.

This document lists every external service Wegmarkerl supports, whether requests originate from the **user's browser** or the **Wegmarkerl server**, what data is transmitted (for GDPR / privacy transparency), each provider's terms of use, and how to self-host alternatives.

> **Fonts:** Wegmarkerl bundles its UI fonts (`Instrument Sans` and `Barlow Semi Condensed`) locally via `@fontsource`. No UI font requests are sent to Google Fonts or any external font CDN. When using a self-hosted PMTiles basemap *without* local glyph PBFs mounted in `/data/tiles/fonts/`, MapLibre fetches Noto Sans map label glyphs from `protomaps.github.io/basemaps-assets` (including for share-link viewers); mount local glyph PBFs in `/data/tiles/fonts/` for zero external map-font traffic.

---

## Service Overview

| Category | Provider | Default? | Request Origin | Data Sent | Terms / Policy |
|---|---|---|---|---|---|
| **Basemap** | **OpenFreeMap** | Recommended default | Browser | Client IP, `Referer`, map viewport tile coordinates | [openfreemap.org](https://openfreemap.org/) — free public instance, no key, attribution required, no SLA |
| **Basemap** | **OpenStreetMap Raster** (`tile.openstreetmap.org`) | Opt-in preset | Browser | Client IP, `Referer`, tile coordinates | [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) — no bulk/offline prefetch, no SLA, attribution required |
| **Basemap** | **OpenTopoMap** | Opt-in preset | Browser | Client IP, `Referer`, tile coordinates | [OpenTopoMap About](https://opentopomap.org/about) — CC-BY-SA, fair use, no mass downloads |
| **Basemap** | **Custom Tile / Vector Style URL** | Opt-in | Browser | Client IP, tile coordinates (to your configured host) | Controlled by your chosen provider or self-hosted server |
| **Geocoding** | **Photon** (`photon.komoot.io`) | Default | Server | Server IP, `User-Agent`, search query text, optional map center bias (lat/lng), language | [photon.komoot.io](https://photon.komoot.io/) — fair use, extensive usage throttled, no SLA |
| **Geocoding** | **Nominatim** | Opt-in | Server | Server IP, `User-Agent`, search query text (submit-only; 1 req/s rate limit) | [Nominatim Usage Policy](https://operations.osmfoundation.org/policies/nominatim/) — max 1 req/s, no autocomplete on public instance, cache results |
| **Routing** | **None / Straight-Line** | Opt-in (zero-external-traffic mode) | None | No external requests | N/A |
| **Routing** | **OSRM** (`routing.openstreetmap.de/routed-{profile}`) | Default (evaluation / fair use) | Server | Server IP, `User-Agent`, origin/destination coordinates, travel mode | [FOSSGIS Terms](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) / [OSRM API Policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy) — fair-use public servers; use `{profile}` template for distinct foot/bike/car routing (`router.project-osrm.org` serves car routes only) |
| **Routing** | **Valhalla** (`valhalla1.openstreetmap.de`) | Opt-in | Server | Server IP, `User-Agent`, origin/destination coordinates, travel mode | [FOSSGIS Terms](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) (if using public instance) or self-hosted (road/bike/walk in one container) |
| **Routing** | **OpenRouteService** (`api.heigit.org/openrouteservice`) | Opt-in (API key) | Server | Server IP, API key, origin/destination coordinates, travel mode | [HeiGIT / ORS ToS](https://account.heigit.org/info/tos) — per-user API key & daily quotas (`api.openrouteservice.org` returns HTTP 410 Gone; self-hosted ORS uses `<root>/ors`, e.g. `http://ors:8082/ors`) |
| **Transit Routing** | **MOTIS 2 / Transitous** (`api.transitous.org`) | Default (opt-out) | Server | Server IP, `User-Agent`, origin/destination coordinates, optional departure time | [Transitous / MOTIS](https://transitous.org/) — free, keyless community transit router (fair use, no SLA) or self-hosted MOTIS 2; pairs with any road router for `Transit` and `Train` legs |
| **Weather** | **Open-Meteo** | Default | Server | Server IP, rounded stop coordinates (lat/lng), date range | [Open-Meteo Terms](https://open-meteo.com/en/terms) & [Licence](https://open-meteo.com/en/licence) — CC BY 4.0; free tier is **non-commercial only** (<10,000 calls/day); attribution required |
| **Weather** | **OpenWeatherMap** | Opt-in (API key) | Server | Server IP, API key, stop coordinates (lat/lng) | [OpenWeatherMap Terms](https://openweather.co.uk/terms-and-conditions) — bring your own key |
| **Weather** | **WeatherAPI.com** | Opt-in (API key) | Server | Server IP, API key, stop coordinates (lat/lng) | [WeatherAPI Terms](https://www.weatherapi.com/terms.aspx) — bring your own key |
| **Maps / Places / Routes** | **Google Maps Platform** | Opt-in (BYOK, experimental) | Server (proxied) | Server IP, API key, tile coords / search query / route coords | See [Google Maps Platform (Global vs. EEA)](#google-maps-platform-global-vs-eea) below |
| **Auth** | **OIDC Provider** | Opt-in | Browser & Server | Standard OIDC PKCE login redirect & token exchange | Controlled by your identity provider (Authentik, Keycloak, Authelia, Pocket ID, etc.) |

---

## Browser vs. Server Requests (GDPR Transparency)

Understanding where requests originate helps self-hosters inform their users:

1. **Browser-direct requests (map tiles & styles):**
   When a user opens a map using a public basemap (OpenFreeMap, OpenStreetMap Raster, OpenTopoMap, or a third-party vector/raster provider), the **user's browser** fetches map tiles directly from that provider. The provider sees the user's IP address, standard browser headers, and the geographic viewport being viewed.
   - To eliminate browser-to-third-party traffic completely, self-host your own tile server (see below) and configure it as a custom basemap URL in **Admin → Settings**.

2. **Server-proxied requests (geocoding, routing, weather, Google Maps proxy):**
   Geocoding, routing, and weather requests are performed by the **Wegmarkerl backend** on behalf of users. The upstream provider sees your **server's IP address**, not the end user's IP address.
   - Wegmarkerl caches non-Google routing results in memory (20 minutes) alongside each leg's saved route in PostgreSQL, and caches weather responses to minimize upstream load.
   - No user account details (email, display name, trip titles, notes, or tickets) are sent to external map, routing, or weather providers — only the search query or stop coordinates needed to fulfill the request.

3. **Zero-external-traffic mode:**
   You can run Wegmarkerl with zero third-party API calls by:
   - Pointing the basemap to a self-hosted tile server (e.g., Protomaps / Martin / TileServer GL),
   - Setting routing to **None / Straight-Line** (or a self-hosted OSRM/Valhalla instance),
   - Disabling or self-hosting geocoding (Photon) and weather (Open-Meteo).

---

## Google Maps Platform (Global vs. EEA)

Google Maps Platform support is **opt-in** and requires the instance administrator to supply their own API key (stored encrypted on the server). **You, the self-hoster, are Google's contracting "Customer"** and are responsible for complying with the terms that apply to your Google Cloud billing address:

- **Global Terms (non-EEA billing address):** [Google Maps Platform Terms of Service](https://cloud.google.com/maps-platform/terms) and [Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms).
  - Google Maps content may not be used with or near a non-Google map.
  - Place IDs may be stored indefinitely; latitude/longitude and route data have strict 30-day caching limits.
  - Map tiles must not be prefetched, stored, or cached for offline use.
- **EEA Terms (European Economic Area billing address):** [Google Maps Platform EEA Terms](https://cloud.google.com/terms/maps-platform/eea) and [EEA Service Specific Terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms) (applicable to integrations created or materially modified since 8 July 2025).
  - Under EEA §15.1, Places API content other than `latitude`, `longitude`, and `place_id` may not be displayed with *any* map (including a Google Map) unless rendered via Google's Places UI Kit.
  - Check your Google Cloud billing region carefully before enabling Google Places or Routes on an EEA-billed account.
- **End-user notice:** Google's terms (§3.2.2) require that end users be notified of Google Maps features and bound to the Google Maps End User Additional Terms and Google Privacy Policy.
- **Security:** Restrict your API key in Google Cloud Console to your server's IP address and only the specific APIs you enable.

---

## Attribution Requirements

When using public providers, keep attributions visible:

- **OpenStreetMap (ODbL 1.0):** Credit `© OpenStreetMap contributors` linked to `https://www.openstreetmap.org/copyright`.
- **OpenFreeMap / OpenMapTiles:** Attribution is included automatically by MapLibre from the style metadata.
- **OpenTopoMap:** `Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)`.
- **Open-Meteo (CC BY 4.0):** Display `Weather data by Open-Meteo.com` linked to `https://open-meteo.com/` wherever weather forecasts appear. Commercial operators must use a paid Open-Meteo plan or self-host Open-Meteo.

---

## Self-Hosting Alternatives

For full privacy, offline resilience, or higher throughput, every external dependency can be replaced with a self-hosted equivalent and configured at runtime in **Admin → Settings**:

- **Basemap tiles (vector):**
  - **Built-in same-origin PMTiles (recommended for self-hosting):** Mount a regional `.pmtiles` archive (Protomaps schema) into `/data/tiles/` (or run `docker compose --profile tiles run --rm tiles-fetch`) and point **Admin → Settings → Maps → Custom** at `/api/map/selfhosted/region.pmtiles`. Wegmarkerl renders light and dark Protomaps vector styles client-side with zero extra running tile server. If `/data/tiles/fonts/` is empty, MapLibre loads matching map label glyphs and POI/shield sprites from `protomaps.github.io/basemaps-assets`; place Noto Sans glyph PBFs in `/data/tiles/fonts/` to eliminate all external map-font and sprite requests.
  - [Martin](https://martin.maplibre.org/) / [TileServer GL](https://tileserver.readthedocs.io/) / [VersaTiles](https://versatiles.org/) serving `.pmtiles` or `.versatiles` extracts together with a MapLibre `style.json` (served over HTTPS or same-origin behind your reverse proxy).
  - [OpenFreeMap self-hosting](https://github.com/hyperknot/openfreemap) for planet-scale vector tile hosting.
- **Geocoding:**
  - [Photon](https://github.com/komoot/photon) — fast OSM typeahead geocoder with prebuilt planet/country extracts.
  - [Nominatim](https://nominatim.org/release-docs/latest/admin/Installation/) — full OSM geocoder when running your own instance (no public 1 req/s limit).
- **Routing:**
  - [Valhalla](https://github.com/valhalla/valhalla) — recommended for self-hosting: handles car, bicycle, and pedestrian routing in a single container (set `server_threads=4` on high-core hosts).
  - [OSRM (`osrm-backend`)](https://github.com/Project-OSRM/osrm-backend) — fast routing, but each `osrm-routed` process serves only one profile (requires separate car/bike/foot containers behind a path router matching `{profile}`).
- **Weather:**
  - [Open-Meteo](https://github.com/open-meteo/open-meteo) — open-source weather API server (AGPL-3.0).
