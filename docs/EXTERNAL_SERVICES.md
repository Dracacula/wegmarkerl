# External Services & Privacy

Every external service Wegmarkerl can call, whether requests come from the browser or server, what data is sent, and how to self-host alternatives.

> **Fonts:** UI fonts (`Instrument Sans`, `Barlow Semi Condensed`) are bundled locally via `@fontsource`. When using self-hosted PMTiles without local glyphs in `/data/tiles/fonts/`, MapLibre loads Noto Sans glyphs and sprites from `protomaps.github.io/basemaps-assets`.

## Service Overview

| Category | Provider | Default | Origin | Data Sent | Policy / Notes |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **Basemap** | **OpenFreeMap** | Yes | Browser | Client IP, `Referer`, tile coords | [openfreemap.org](https://openfreemap.org/) (free, attribution required, no SLA) |
| **Basemap** | **OSM Raster** (`tile.openstreetmap.org`) | Opt-in | Browser | Client IP, `Referer`, tile coords | [OSM Tile Policy](https://operations.osmfoundation.org/policies/tiles/) (no bulk prefetch, no SLA) |
| **Basemap** | **OpenTopoMap** | Opt-in | Browser | Client IP, `Referer`, tile coords | [OpenTopoMap](https://opentopomap.org/about) (CC-BY-SA, fair use) |
| **Basemap** | **Custom / Self-Hosted PMTiles** | Opt-in | Browser | Client IP, tile coords to your host | Controlled by your server |
| **Geocoding** | **Photon** (`photon.komoot.io`) | Yes | Server | Server IP, `User-Agent`, query, map center bias, language | [photon.komoot.io](https://photon.komoot.io/) (fair use, no SLA) |
| **Geocoding** | **Nominatim** | Opt-in | Server | Server IP, `User-Agent`, query (submit-only) | [Nominatim Policy](https://operations.osmfoundation.org/policies/nominatim/) (max 1 req/s, no autocomplete) |
| **Routing** | **None (Straight-Line)** | Opt-in | None | None | Zero external traffic |
| **Routing** | **OSRM** (`routing.openstreetmap.de/routed-{profile}`) | Yes | Server | Server IP, `User-Agent`, coordinates, travel mode | [FOSSGIS Terms](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) / [OSRM Policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy) (fair use) |
| **Routing** | **Valhalla** (`valhalla1.openstreetmap.de`) | Opt-in | Server | Server IP, `User-Agent`, coordinates, travel mode | [FOSSGIS Terms](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/) or self-hosted |
| **Routing** | **OpenRouteService** (`api.heigit.org/openrouteservice`) | Opt-in (key) | Server | Server IP, API key, coordinates, travel mode | [HeiGIT ToS](https://account.heigit.org/info/tos) (self-hosted uses `<root>/ors`) |
| **Transit Routing** | **MOTIS 2 / Transitous** (`api.transitous.org`) | Yes | Server | Server IP, `User-Agent`, coordinates, optional departure time | [Transitous](https://transitous.org/) (free community server, fair use) or self-hosted MOTIS 2 |
| **Weather** | **Open-Meteo** | Yes | Server | Server IP, rounded stop coordinates, date range | [Terms](https://open-meteo.com/en/terms) / [CC BY 4.0](https://open-meteo.com/en/licence) (free tier is non-commercial, <10k calls/day) |
| **Weather** | **OpenWeatherMap** | Opt-in (key) | Server | Server IP, API key, stop coordinates | [Terms](https://openweather.co.uk/terms-and-conditions) |
| **Weather** | **WeatherAPI.com** | Opt-in (key) | Server | Server IP, API key, stop coordinates | [Terms](https://www.weatherapi.com/terms.aspx) |
| **Maps / Places / Routes** | **Google Maps Platform** | Opt-in (key) | Server (proxied) | Server IP, API key, tiles / query / route coords | See [Google Maps Platform](#google-maps-platform-global-vs-eea) below |
| **Auth** | **OIDC Provider** | Opt-in | Browser & Server | Standard OIDC PKCE redirect & token exchange | Controlled by your identity provider |

## Browser vs. Server Requests

- **Browser-direct (public basemaps):** The user's browser fetches tiles directly, exposing the client IP, headers, and map viewport. Self-host tiles to avoid this.
- **Server-proxied (geocoding, routing, weather, Google Maps):** Requests come from the Wegmarkerl server, so upstream providers see only your server IP and the coordinates or search query. No user accounts, trip titles, notes, or tickets are sent. Non-Google routes are cached in memory (20 min) and saved on each leg; weather responses are cached server-side. While a trip day is happening, the server also fetches that day's weather every 3 hours in the background (at most 20 days per run) and stores a snapshot for the journal; disabling the weather provider stops those calls.
- **Zero-external-traffic setup:** Use self-hosted PMTiles (with local `/data/tiles/fonts/`), set road and transit routing to **None** (or self-hosted Valhalla/MOTIS), and disable or self-host geocoding and weather.

## Google Maps Platform (Global vs. EEA)

When enabling Google Maps with your own API key, you are Google's contracting customer and must comply with the terms for your billing region:

- **Global (non-EEA):** [Terms](https://cloud.google.com/maps-platform/terms) and [Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms). Do not combine Google data with non-Google maps, observe 30-day caching limits on coordinates/routes (Place IDs may be stored), and do not prefetch tiles for offline use.
- **EEA billing address:** [EEA Terms](https://cloud.google.com/terms/maps-platform/eea) and [EEA Service Specific Terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms). Under EEA §15.1, Places API data beyond `latitude`, `longitude`, and `place_id` may not be shown with any map unless rendered via Google's Places UI Kit.
- **Notices & key restriction:** Notify users of Google Maps Terms and Privacy Policy (§3.2.2), and restrict your API key to your server IP and the three enabled APIs.

## Attribution

Keep provider attributions visible when using public services:

- **OpenStreetMap (ODbL 1.0):** `© OpenStreetMap contributors` (`https://www.openstreetmap.org/copyright`)
- **OpenFreeMap / OpenMapTiles:** Included automatically by MapLibre
- **OpenTopoMap:** `Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)`
- **Open-Meteo (CC BY 4.0):** `Weather data by Open-Meteo.com` (`https://open-meteo.com/`); commercial instances need a paid plan or self-hosted Open-Meteo

## Self-Hosting Alternatives

All providers can be swapped at runtime in **Admin Settings**:

- **Basemaps:** Built-in same-origin PMTiles (see [`docs/DEPLOYMENT.md`](DEPLOYMENT.md)), [Martin](https://martin.maplibre.org/), [TileServer GL](https://tileserver.readthedocs.io/), [VersaTiles](https://versatiles.org/), or [OpenFreeMap](https://github.com/hyperknot/openfreemap)
- **Geocoding:** [Photon](https://github.com/komoot/photon) or [Nominatim](https://nominatim.org/release-docs/latest/admin/Installation/)
- **Routing:** [Valhalla](https://github.com/valhalla/valhalla) (recommended; Walk/Bike/Car in one container), [OSRM](https://github.com/Project-OSRM/osrm-backend), or [MOTIS 2](https://github.com/motis-project/motis) (transit/train)
- **Weather:** [Open-Meteo](https://github.com/open-meteo/open-meteo) (`AGPL-3.0`)
