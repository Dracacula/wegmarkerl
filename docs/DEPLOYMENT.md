# Deployment and Provider Setup

Reverse proxy configuration, OIDC single sign-on, Google Maps, and optional self-hosted maps and routing.

## Reverse Proxy and HTTPS

Wegmarkerl serves plain HTTP on port `8080`. Put a reverse proxy (Caddy, Nginx, Traefik, or Nginx Proxy Manager) in front of it and set in `.env`:

```env
WEGMARKERL_PUBLIC_URL=https://travel.example.com
TRUST_FORWARDED_HEADERS=true
KNOWN_NETWORKS=172.16.0.0/12
```

- Keep `WEGMARKERL_BIND=127.0.0.1` when the proxy runs on the same host.
- Set `KNOWN_PROXIES` (IPs) or `KNOWN_NETWORKS` (CIDRs) so only your proxy is trusted for `X-Forwarded-For` and `X-Forwarded-Proto`.
- Open `WEGMARKERL_PUBLIC_URL` on first start and register the first (admin) account using the setup token from `docker compose logs wegmarkerl` or `WEGMARKERL_SETUP_TOKEN`.

## OIDC / Single Sign-On

Supports any standard OpenID Connect provider (Authentik, Authelia, Keycloak, Pocket ID, Zitadel, etc.) with PKCE.

1. Create a client in your identity provider with redirect URI:
   ```text
   https://travel.example.com/api/auth/oidc/callback
   ```
2. In **Admin Settings > Auth**, enable **OIDC / SSO** and enter the **Issuer URL**, **Client ID**, and **Client Secret** (encrypted with ASP.NET Core DataProtection).
3. Optional:
   - Set **Admin group claim** and **Admin group value** to sync Admin roles.
   - Disable **Allow local registration** for an SSO-only or private instance.
   - Set `ALLOW_PRIVATE_PROVIDER_URLS=true` if your OIDC provider is on a private LAN.

## Optional: Google Maps

An admin can switch **Admin Settings > Maps > Map style** to *Google Maps* to use Google for maps, routes, and place search.

1. Create a Google Cloud project with billing enabled and enable **Map Tiles API**, **Routes API**, and **Places API (New)**.
2. Create an API key restricted to those three APIs (and optionally your server's egress IP; no HTTP-referrer restriction is needed since all requests are proxied server-side).
3. Save the key in **Admin Settings > Maps**. Wegmarkerl tests all three APIs before saving and stores the key encrypted on the server (never sent to browsers).
4. Configure daily API quotas and a billing alert in Google Cloud. Wegmarkerl applies per-IP tile limits (1200/min; `Wegmarkerl__ShareTilesPerMinute` per share link) and routing limits (60/min per user; `ROUTING_GLOBAL_LIMIT` globally—raise for Google), but only Google Cloud quotas cap spend.

Per Google's terms, Google routing and search are only allowed while the Google map style is active. Switching away clears Google route lines and re-routes them when an editor opens a day.

For a *Custom tile URL*, set **Max zoom** to the highest zoom level the tile server provides.

## Optional: Self-Hosted Routing (Valhalla) & Basemaps (PMTiles)

Standard `docker compose up -d` starts only `postgres` and `wegmarkerl` and works worldwide with free public providers. If you want local offline maps or no third-party routing traffic, `deploy/docker-compose.yml` includes opt-in `routing` and `tiles` profiles.

### 1. Self-Hosted Road Routing with Valhalla (`routing` profile)

Valhalla handles **Walk**, **Bike**, and **Car** in a single internal container (unlike `osrm-backend`, which needs one container per profile).

#### Dataset sizing (`.osm.pbf`)

Download extracts from [Geofabrik](https://download.geofabrik.de/) or [OSM Planet](https://planet.openstreetmap.org/pbf/planet-latest.osm.pbf):

| Coverage | Example `VALHALLA_TILE_URLS` | PBF size | Build RAM / time | Built tiles | Runtime RAM |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Single country** | `https://download.geofabrik.de/europe/austria-latest.osm.pbf` | ~780 MB | ~2 GB / ~2–4 min | ~1.5 GB | ~512 MB–1 GB |
| **Region (DACH)** | `https://download.geofabrik.de/europe/dach-latest.osm.pbf` | ~5 GB | ~6–8 GB / ~15–25 min | ~8 GB | ~2–4 GB |
| **Continent (Europe)** | `https://download.geofabrik.de/europe-latest.osm.pbf` | ~32 GB | ~16–24 GB / ~1–2 h | ~35 GB | ~4–8 GB |
| **Worldwide (Planet)** | `https://planet.openstreetmap.org/pbf/planet-latest.osm.pbf` | ~80 GB | ~32–64 GB / hours | ~70 GB (~200 GB scratch) | ~8–16 GB (NVMe) |

- **Smaller VPS tip:** `use_tiles_ignore_pbf: "True"` is enabled, so you can build `valhalla_tiles.tar` on a bigger machine and copy it into the `wegmarkerl_valhalla_data` volume.
- Use a single parent extract (or merge with `osmium merge`) rather than multiple unmerged PBF URLs.

#### Setup

1. Configure `deploy/.env`:
   ```env
   COMPOSE_PROFILES=routing
   TRUSTED_PROVIDER_HOSTS=valhalla
   VALHALLA_TILE_URLS=https://download.geofabrik.de/europe/austria-latest.osm.pbf
   VALHALLA_THREADS=4
   ```
   Keep `VALHALLA_THREADS` at `4`–`8` on high-core hosts so Valhalla doesn't hit container `nofile` limits.
2. Start the stack (`docker compose -f deploy/docker-compose.yml up -d`) and monitor tile building with `docker compose -f deploy/docker-compose.yml logs -f valhalla`.
3. In **Admin Settings > Maps**, set **Routing provider** to **Valhalla** and **Routing base URL** to `http://valhalla:8002`, then save and click **Recalculate all routes**. Hosts in `TRUSTED_PROVIDER_HOSTS` bypass the 60/min public routing budget.

### 2. Self-Hosted Vector Basemap (`tiles` profile / PMTiles)

Wegmarkerl serves `.pmtiles` files from `/data/tiles` over same-origin HTTP Range requests (`/api/map/selfhosted/<file>.pmtiles`) and renders light/dark Protomaps styles in the browser with no extra tile server and negligible RAM overhead.

#### Dataset sizing (`.pmtiles`)

Source: daily [Protomaps Basemaps](https://maps.protomaps.com/builds/) builds (`https://build.protomaps.com/<YYYYMMDD>.pmtiles`, schema v4).

| Coverage | Method | Example `PMTILES_BBOX` | Disk size (`z0–14`) |
| :--- | :--- | :--- | :---: |
| **Single country (Austria + LI)** | `tiles-fetch` | `9.4,46.3,17.2,49.1` | ~1.1 GB |
| **Region (DACH / Alps)** | `tiles-fetch` | `5.5,45.5,17.5,55.1` | ~4–6 GB |
| **Continent (Europe)** | `tiles-fetch` | `-11,34,40,71` | ~25–30 GB |
| **Worldwide (Planet)** | Direct `curl` | *(full archive)* | ~125 GB |

Areas outside a regional bbox render blank. For global trips without storing 125 GB, keep **OpenFreeMap** as the basemap even if you self-host Valhalla.

#### Setup (regional extract)

1. Set the build URL and bounding box (`minLon,minLat,maxLon,maxLat`) in `deploy/.env`:
   ```env
   PMTILES_SOURCE_URL=https://build.protomaps.com/20261215.pmtiles
   PMTILES_FILENAME=region.pmtiles
   PMTILES_BBOX=9.4,46.3,17.2,49.1
   PMTILES_MAXZOOM=14
   ```
2. Extract into the `wegmarkerl_tiles` volume:
   ```bash
   docker compose -f deploy/docker-compose.yml --profile tiles run --rm tiles-fetch
   ```
3. In **Admin Settings > Maps**, choose **Custom**, set **Tile / style URL** to `/api/map/selfhosted/region.pmtiles`, and set **Attribution** to `© OpenStreetMap contributors · Protomaps`.

#### Setup (worldwide `planet.pmtiles`)

```bash
docker run --rm -v wegmarkerl_tiles:/tiles curlimages/curl:latest \
  -L -o /tiles/planet.pmtiles https://build.protomaps.com/<YYYYMMDD>.pmtiles
```

Then set **Admin Settings > Maps > Custom** to `/api/map/selfhosted/planet.pmtiles`.

#### Air-gapped map fonts (optional)

By default, PMTiles styles load Noto Sans glyphs and sprites from `protomaps.github.io/basemaps-assets`. To remove all external map asset requests, place `Noto Sans Regular/`, `Noto Sans Medium/`, and `Noto Sans Italic/` from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets) into `/data/tiles/fonts/` in `wegmarkerl_tiles`. Wegmarkerl auto-detects them, serves `/api/map/selfhosted/fonts/{fontstack}/{range}.pbf`, and omits external sprites.

### 3. Self-Hosted Transit & Train Routing (MOTIS 2)

By default, **Transit** and **Train** legs use public [Transitous](https://transitous.org/) (`https://api.transitous.org`). To self-host:

1. Run [MOTIS 2](https://github.com/motis-project/motis) on the same Docker network with your regional OSM `.pbf` and GTFS feeds (e.g. [Mobility Database](https://mobilitydatabase.org/)).
2. Add its hostname to `TRUSTED_PROVIDER_HOSTS` (e.g. `valhalla,motis`).
3. In **Admin Settings > Maps**, set **Transit & train routing** to **MOTIS 2** and **Transit routing base URL** to `http://motis:8080`.

## Private LAN Providers

For self-hosted Photon, Nominatim, OSRM, Valhalla, or MOTIS on a private network, list exact hostnames in `TRUSTED_PROVIDER_HOSTS` (e.g. `valhalla,photon`). For OIDC on a private LAN or broad internal access, set `ALLOW_PRIVATE_PROVIDER_URLS=true`. Cloud metadata and link-local ranges (`169.254.0.0/16`, `fe80::/10`, `fd00:ec2::254`) are always blocked.
