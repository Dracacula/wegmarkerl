# Deployment and Provider Setup

This guide covers self-hosting Wegmarkerl behind a reverse proxy, setting up OIDC single sign-on, and configuring optional map, routing, geocoding, and weather providers.

## Reverse Proxy and HTTPS

Wegmarkerl serves plain HTTP on port `8080`. Put a reverse proxy (Caddy, Nginx, Traefik, or Nginx Proxy Manager) in front of it for HTTPS and set these values in `.env`:

```env
WEGMARKERL_PUBLIC_URL=https://travel.example.com
TRUST_FORWARDED_HEADERS=true
KNOWN_NETWORKS=172.16.0.0/12
```

- Keep `WEGMARKERL_BIND=127.0.0.1` when the proxy runs on the same host.
- Set `KNOWN_PROXIES` (comma-separated IPs) or `KNOWN_NETWORKS` (CIDR ranges) so only your reverse proxy is trusted to supply `X-Forwarded-For` and `X-Forwarded-Proto`.
- After the first start, open `WEGMARKERL_PUBLIC_URL` and create the first account with the one-time setup token from `docker compose logs wegmarkerl` (or the value of `WEGMARKERL_SETUP_TOKEN`). That first account automatically becomes **Admin**.

## OIDC / Single Sign-On

Wegmarkerl supports any standard OpenID Connect provider (Authentik, Authelia, Keycloak, Pocket ID, Zitadel, etc.) with PKCE.

1. In your OIDC provider, create a new client/application with redirect URI:
   ```text
   https://travel.example.com/api/auth/oidc/callback
   ```
2. Open **Admin Settings > Auth** in Wegmarkerl and enable **OIDC / SSO**.
3. Enter the **Issuer URL**, **Client ID**, and **Client Secret** (stored encrypted using ASP.NET Core DataProtection).
4. Optional:
   - Set **Admin group claim** and **Admin group value** to sync Admin roles from your identity provider.
   - Turn off **Allow local registration** if you want a private or SSO-only instance.
   - If your OIDC provider runs on a private LAN address, set `Wegmarkerl__AllowPrivateProviderUrls=true` in the container environment.

## Optional: Google Maps

Wegmarkerl defaults to OpenFreeMap Liberty vector tiles, OSRM routing (or straight-line `none`), and Photon search. An admin can switch **Admin Settings > Maps > Map style** to *Google Maps*, which uses Google for the map, routes, and place search.

1. In Google Cloud, create (or pick) a project with billing enabled. Usage is billed per API with a monthly free allowance.
2. Enable **Map Tiles API**, **Routes API**, and **Places API (New)**.
3. Create an API key and restrict it to those three APIs. The key is used only by the Wegmarkerl server (tiles are proxied through `/api/map/tiles`), so an IP restriction to the server's egress address works; no HTTP-referrer restriction is needed.
4. Paste the key in the admin Maps tab. Saving tests it against all three APIs first; if Google refuses it (invalid key, an API not enabled), nothing is saved and the reason appears under the key field. If a daily quota is used up, the key is still saved and a note says Google works again once the quota resets. It is stored encrypted and never sent to browsers.
5. Set per-day quotas for the three APIs in Google Cloud (APIs & Services > Quotas) and a billing budget alert. Wegmarkerl rate-limits tiles (1200/min per IP, and one shared budget of `Wegmarkerl__ShareTilesPerMinute`, default 1200/min, per public share link) and routing calls (60/min per user and `ROUTING_GLOBAL_LIMIT`, default 60/min, for the whole instance; raise the latter for Google), but only Google's quotas put a hard cap on the bill.

Google's terms only allow Google routes and place results on a Google map, so Wegmarkerl rejects Google routing/search while another map style is active. After switching away from Google, legs Google routed show as straight lines until an editor opens the day; Wegmarkerl then re-routes them with the current router.

Built-in map styles (OpenStreetMap, OpenTopoMap) need no key. For a *Custom tile URL*, set **Max zoom** to the deepest zoom that server provides; beyond it the map enlarges the last tiles.

## Optional: Self-Hosted Routing (Valhalla) & Basemap Tiles (PMTiles)

**You do not need to self-host maps or routing.** Standard `docker compose up -d` starts only `postgres` and `wegmarkerl` and works worldwide out of the box using free, keyless public providers (**OpenFreeMap** for maps, **OSRM** `routing.openstreetmap.de/routed-{profile}` or **FOSSGIS Valhalla** `valhalla1.openstreetmap.de` for Walk/Bike/Car, **MOTIS 2 / Transitous** `api.transitous.org` for Transit/Train, **Photon** for search, and **Open-Meteo** for weather).

If you want local offline maps, zero third-party routing/tile traffic, or no public fair-use rate limits, `deploy/docker-compose.yml` provides two **opt-in Compose profiles** (`routing` and `tiles`) that stay dormant unless enabled.

### 1. Self-Hosted Road Routing with Valhalla (`routing` profile)

Valhalla is the recommended self-hosted road router because a single container serves **Walk** (`pedestrian`), **Bike** (`bicycle`), and **Car** (`auto`) routes on the internal Docker network (no host port exposed). *(By contrast, `osrm-backend` serves only one profile per process and needs three separate containers behind a `{profile}` router.)*

#### Which routing dataset (`.osm.pbf`) to download

Valhalla builds its routing graph directly from OpenStreetMap `.osm.pbf` extracts from [Geofabrik](https://download.geofabrik.de/) or the full [OSM Planet](https://planet.openstreetmap.org/pbf/planet-latest.osm.pbf):

| Coverage | Example `VALHALLA_TILE_URLS` | PBF size | Build RAM / time | Built tiles on disk | Runtime RAM |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Single country** | `https://download.geofabrik.de/europe/austria-latest.osm.pbf` | ~780 MB | ~2 GB / ~2–4 min | ~1.5 GB | ~512 MB–1 GB |
| **Multi-country region (DACH)** | `https://download.geofabrik.de/europe/dach-latest.osm.pbf` | ~5 GB | ~6–8 GB / ~15–25 min | ~8 GB | ~2–4 GB |
| **Continent (Europe)** | `https://download.geofabrik.de/europe-latest.osm.pbf` | ~32 GB | ~16–24 GB / ~1–2 h | ~35 GB | ~4–8 GB |
| **Worldwide (Planet)** | `https://planet.openstreetmap.org/pbf/planet-latest.osm.pbf` | ~80 GB | ~32–64 GB / several hours | ~70 GB (~200 GB scratch) | ~8–16 GB (NVMe) |

- **Tip for worldwide routing on a smaller VPS:** Because `use_tiles_ignore_pbf: "True"` is set in `deploy/docker-compose.yml`, you can build `valhalla_tiles.tar` once on a larger machine or temporary cloud VM and copy `/custom_files/valhalla_tiles.tar` into the `wegmarkerl_valhalla_data` volume on your VPS—the VPS then serves it directly without rebuilding.
- **Avoid passing many separate PBF URLs:** Valhalla warns against building from multiple unmerged extracts; prefer a single parent Geofabrik extract (e.g. `europe/dach-latest.osm.pbf` or `europe-latest.osm.pbf`) or merge extracts first with `osmium merge`.

#### Setup steps

1. In `deploy/.env`, enable the `routing` profile, pick your `.osm.pbf` URL, and allow the internal `valhalla` hostname without loosening SSRF rules globally:
   ```env
   COMPOSE_PROFILES=routing
   TRUSTED_PROVIDER_HOSTS=valhalla
   VALHALLA_TILE_URLS=https://download.geofabrik.de/europe/austria-latest.osm.pbf
   VALHALLA_THREADS=4
   ```
   - Keep `VALHALLA_THREADS=4` (or `<= 8`) on high-core hosts (16–32+ cores); Valhalla defaults to one thread per core and can otherwise hit container `nofile` limits on startup.
2. Start the stack (`docker compose -f deploy/docker-compose.yml up -d`). Wegmarkerl starts immediately while Valhalla downloads the PBF and builds tiles in the background; check progress with `docker compose -f deploy/docker-compose.yml logs -f valhalla`.
3. In **Admin Settings → Maps**, set **Routing provider** to **Valhalla** and **Routing base URL** to `http://valhalla:8002`, then click **Save** and **Recalculate all routes** (or **Retry fallback routes**). Hosts listed in `TRUSTED_PROVIDER_HOSTS` are automatically exempt from the 60/min public-demo routing budget.

### 2. Self-Hosted Vector Basemap (`tiles` profile / PMTiles)

Wegmarkerl serves mounted `.pmtiles` archives directly from `/data/tiles` over same-origin HTTP Range requests (`/api/map/selfhosted/<filename>.pmtiles`) and renders light/dark Protomaps vector styles in the browser—no extra always-on tile server, CORS config, or CSP loosening required, and virtually **0 MB extra RAM**.

#### Which map dataset (`.pmtiles`) to download

Use the official daily [Protomaps Basemaps](https://maps.protomaps.com/builds/) vector builds (`https://build.protomaps.com/<YYYYMMDD>.pmtiles`, schema v4):

| Coverage | How to fetch | Example `PMTILES_BBOX` | Size on disk (`z0–14`) |
| :--- | :--- | :--- | :---: |
| **Single country (e.g. Austria + LI)** | `tiles-fetch` profile | `9.4,46.3,17.2,49.1` | ~1.1 GB |
| **Multi-country region (DACH / Alps)** | `tiles-fetch` profile | `5.5,45.5,17.5,55.1` | ~4–6 GB |
| **Continent (Europe)** | `tiles-fetch` profile | `-11,34,40,71` | ~25–30 GB |
| **Worldwide (Full Planet)** | Direct `curl` download | *(none — full archive)* | ~125 GB |

- **Note on regional bounds:** A bbox extract only contains tiles inside that rectangle; areas outside the box render as flat background. If you plan trips globally and don't want to store the ~125 GB planet archive, keep **OpenFreeMap** as your basemap even if you self-host Valhalla.

#### Setup steps (regional extract)

1. Pick the latest daily Protomaps build URL from [maps.protomaps.com/builds](https://maps.protomaps.com/builds/) and set your bounding box (`minLon,minLat,maxLon,maxLat`) in `deploy/.env`:
   ```env
   PMTILES_SOURCE_URL=https://build.protomaps.com/20261215.pmtiles
   PMTILES_FILENAME=region.pmtiles
   PMTILES_BBOX=9.4,46.3,17.2,49.1
   PMTILES_MAXZOOM=14
   ```
2. Run the one-shot extractor (uses HTTP Range requests, so it downloads only your region into the `wegmarkerl_tiles` volume):
   ```bash
   docker compose -f deploy/docker-compose.yml --profile tiles run --rm tiles-fetch
   ```
3. In **Admin Settings → Maps**, select **Custom** basemap, set **Tile / style URL** to `/api/map/selfhosted/region.pmtiles`, and set **Attribution** to `© OpenStreetMap contributors · Protomaps`.

#### Setup steps (worldwide `planet.pmtiles`)

Download the full planet archive straight into the `wegmarkerl_tiles` volume (no `tiles-fetch` extraction needed):
```bash
docker run --rm -v wegmarkerl_tiles:/tiles curlimages/curl:latest \
  -L -o /tiles/planet.pmtiles https://build.protomaps.com/<YYYYMMDD>.pmtiles
```
Then set **Admin Settings → Maps → Custom** to `/api/map/selfhosted/planet.pmtiles`.

#### Optional: 100% air-gapped fonts (zero external CDN requests)

By default, PMTiles styles load Noto Sans label glyphs and v4 POI/shield sprites from `protomaps.github.io/basemaps-assets`. To eliminate all third-party map asset requests, place Protomaps Noto Sans glyph PBF directories (`Noto Sans Regular/`, `Noto Sans Medium/`, `Noto Sans Italic/` from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets)) under `/data/tiles/fonts/` in the `wegmarkerl_tiles` volume. Wegmarkerl detects them automatically, serves `/api/map/selfhosted/fonts/{fontstack}/{range}.pbf`, and omits external sprites.

### 3. Optional: Self-Hosted Transit & Train Routing (MOTIS 2)

By default, **Transit** and **Train** legs use the free public [Transitous](https://transitous.org/) MOTIS 2 instance (`https://api.transitous.org`). To self-host transit routing:

1. Run a [MOTIS 2](https://github.com/motis-project/motis) container on the same Docker network loaded with your regional OSM `.pbf` and GTFS timetable feeds (e.g., from [Mobility Database](https://mobilitydatabase.org/) or national open-data portals like Austrian ÖBB/VAO GTFS).
2. Add its service hostname to `TRUSTED_PROVIDER_HOSTS` in `deploy/.env` (e.g., `TRUSTED_PROVIDER_HOSTS=valhalla,motis`).
3. In **Admin Settings → Maps**, set **Transit & train routing** to **MOTIS 2** and **Transit routing base URL** to `http://motis:8080`.

## Self-Hosted Providers on a Private LAN

If you run your own Photon, Nominatim, OSRM, Valhalla, or OIDC instance on a private network (RFC 1918 / loopback), prefer listing the exact hostname(s) in `TRUSTED_PROVIDER_HOSTS` (e.g. `TRUSTED_PROVIDER_HOSTS=valhalla,photon`). If you need broad LAN access across multiple hosts, set `ALLOW_PRIVATE_PROVIDER_URLS=true` (`Wegmarkerl__AllowPrivateProviderUrls=true`). Cloud metadata endpoints and link-local addresses (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::254`) stay blocked under both settings.
