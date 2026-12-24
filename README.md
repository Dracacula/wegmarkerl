# Wegmarkerl

Self-hosted travel planner for day-by-day itineraries on a map. Keep stops, routes, tickets, weather, packing lists, and notes on your own server.

![Planning a day in Salzburg: timeline with times, walking legs and weather next to the routes on the map](docs/screenshots/02-trip-planning-map.png)

## What it does

- **Day-by-day itineraries & map:** Organize outbound travel, daily stops, city transfers, and return trips in a timeline next to a map. Search places or drop pins, drag to reorder, mark fixed times, set optional opening hours (including split shifts), spot free gaps or conflicts inline, and preview/apply **Adjust times** with Undo (plus overnight `+1` carry-over across days).
- **Routing:** Automatic walk, bike, and car routing (OSRM, Valhalla, OpenRouteService, or Google) plus public transit and trains (MOTIS 2 / Transitous or Google), or manual legs with carrier, line/flight number, times, and booking reference.
- **Tickets, photos & weather:** Attach PDFs, boarding passes, photos (EXIF/GPS stripped on upload), and links to trips, days, or stops. Includes a basic image editor (crop, rotate, flip, annotate) and daily/hourly weather forecasts.
- **Packing lists:** Personal lists per trip with categories, bags, templates, and import from past trips, plus shared categories where trip members claim who brings what.
- **Collaboration & sharing:** Invite editors or viewers by email or invite link. Create read-only share links for a whole trip, selected days, or single stops (private stop notes, packing lists, journal notes, and emails are never shared; tickets are opt-in).
- **Atlas & travel journal:** Interactive country scratch map and a travel journal that is one linen-bound book per user (cover, bookplate, contents and a chapter per trip) that fills itself from your trips and photos. Invite trip editors to design a chapter together; anyone who leaves can go on in a copy.
- **Self-hosted & offline-ready:** Installable PWA with offline reading for pinned trips, ZIP export/import, EN/DE UI, light/dark themes (including dark maps), self-hosted fonts (no outside font requests), local accounts or OIDC SSO, and zero telemetry.
- **Android app:** Keeps trips on the phone or tablet itself, without a server, account or internet, or opens your own server. See [Android app](#android-app).

## Screenshots

| | |
| :---: | :---: |
| ![Trips overview with the next departure and past trips](docs/screenshots/01-trips-dashboard.png) | ![Stop details with weather forecast, notes and a photo](docs/screenshots/03-day-stop-details.png) |
| Trips overview | Stop details, weather and photos |
| ![Train leg entered by hand with carrier, number and booking reference](docs/screenshots/04-transit-and-tickets.png) | ![Personal packing list with categories and bags](docs/screenshots/05-packing-list.png) |
| Transit legs and tickets | Packing list and bags |
| ![Shared packing card with items claimed by two travellers](docs/screenshots/06-shared-packing.png) | ![Scratch map with a country half scratched free](docs/screenshots/07-atlas-scratch-map.png) |
| Shared packing | Scratch map |
| ![Travel journal spread with photos and notes](docs/screenshots/08-travel-journal.png) | ![Sharing a trip with people and invite links](docs/screenshots/09-share-dialog.png) |
| Travel journal | Sharing and invitations |
| ![The day plan in dark mode](docs/screenshots/10-dark-mode.png) | <img src="docs/screenshots/11-phone-day.png" alt="Day plan on a phone" width="200"> <img src="docs/screenshots/12-phone-packing.png" alt="Packing list on a phone" width="200"> |
| Dark mode | Mobile view |
| ![Schedule conflicts with Adjust times preview and opening-hours warning](docs/screenshots/13-schedule-adjust.png) | ![Overnight carry-over strip and opening-hours warning on a stop card](docs/screenshots/14-overnight-and-opening-hours.png) |
| Schedule checks and Adjust times | Overnight carry-over and opening hours |

Screenshots show a demo instance with sample trips and Wikimedia Commons photos (credits in [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt)).

## Setup

### Requirements

- Docker and Docker Compose (`linux/amd64` and `linux/arm64`)
- 512 MB–1 GB RAM for the app and PostgreSQL (more if you enable optional self-hosted Valhalla routing; see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md))
- A reverse proxy for HTTPS if exposed to the internet

### 1. Create `docker-compose.yml`

```yaml
services:
  postgres:
    image: postgres:17-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: wegmarkerl
      POSTGRES_USER: wegmarkerl
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
    volumes:
      - wegmarkerl_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U wegmarkerl -d wegmarkerl"]
      interval: 5s
      timeout: 3s
      retries: 20

  wegmarkerl:
    image: ghcr.io/dracacula/wegmarkerl:0.4.0
    restart: unless-stopped
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      ConnectionStrings__Default: "Host=postgres;Port=5432;Database=wegmarkerl;Username=wegmarkerl;Password=${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}"
      Wegmarkerl__PublicBaseUrl: ${WEGMARKERL_PUBLIC_URL:-http://localhost:8080}
      Wegmarkerl__SetupToken: ${WEGMARKERL_SETUP_TOKEN:-}
      Wegmarkerl__AllowPrivateProviderUrls: ${ALLOW_PRIVATE_PROVIDER_URLS:-false}
      Wegmarkerl__TrustedProviderHosts: ${TRUSTED_PROVIDER_HOSTS:-}
      RateLimiting__RoutingGlobalPermitLimit: ${ROUTING_GLOBAL_LIMIT:-60}
      Wegmarkerl__TrustForwardedHeaders: ${TRUST_FORWARDED_HEADERS:-false}
      Wegmarkerl__KnownProxies: ${KNOWN_PROXIES:-}
      Wegmarkerl__KnownNetworks: ${KNOWN_NETWORKS:-}
      Storage__UploadsPath: /data/uploads
      Storage__DataProtectionKeysPath: /data/dataprotection-keys
      Storage__TilesPath: /data/tiles
    ports:
      - "${WEGMARKERL_BIND:-127.0.0.1}:${WEGMARKERL_PORT:-8080}:8080"
    volumes:
      - wegmarkerl_data:/data
      - wegmarkerl_tiles:/data/tiles:ro

volumes:
  wegmarkerl_pgdata:
    name: wegmarkerl_pgdata
  wegmarkerl_data:
    name: wegmarkerl_data
  wegmarkerl_tiles:
    name: wegmarkerl_tiles
```

To build from source or enable optional self-hosted **Valhalla** routing (`--profile routing`) and **PMTiles** basemaps (`--profile tiles`), clone the repo, copy `deploy/.env.example` to `deploy/.env`, and run `docker compose -f deploy/docker-compose.yml up -d --build`. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### 2. Create `.env`

```bash
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
WEGMARKERL_PUBLIC_URL=https://travel.example.com

# Local without a reverse proxy:
# WEGMARKERL_PUBLIC_URL=http://localhost:8080

# Behind a reverse proxy (Caddy, Nginx, Traefik):
# TRUST_FORWARDED_HEADERS=true
# KNOWN_NETWORKS=172.16.0.0/12
EOF
```

### 3. Start and create the admin account

```bash
docker compose up -d
```

Migrations run automatically on startup. Creating the first (admin) account requires a one-time setup token printed to the logs (or set via `WEGMARKERL_SETUP_TOKEN` in `.env`):

```bash
docker compose logs wegmarkerl | grep -i "setup token"
```

For private instances, disable **Allow local registration** under **Admin Settings > Auth** afterwards.

## Configuration

Server-level options live in `.env`. Maps, routing, geocoding, weather, upload limits, and OIDC are configured live in **Admin Settings**.

### `.env` variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `POSTGRES_PASSWORD` | Yes | (none) | Database password. |
| `WEGMARKERL_PUBLIC_URL` | Recommended | `http://localhost:8080` | External URL for OIDC callbacks and share/invite links. `https://` enables Secure cookies and HSTS. |
| `WEGMARKERL_SETUP_TOKEN` | No | (random, logged) | One-time token for creating the first admin account. |
| `ALLOW_PRIVATE_PROVIDER_URLS` | No | `false` | Allow LAN/Docker URLs for OIDC and providers (cloud metadata and link-local remain blocked). |
| `TRUSTED_PROVIDER_HOSTS` | No | (empty) | Comma-separated exact hostnames (e.g. `valhalla`) allowed over private IPs for data providers only (never OIDC) and exempt from routing rate limits. |
| `ROUTING_GLOBAL_LIMIT` | No | `60` | Instance-wide routing requests per minute. Raise for Google Maps or use `TRUSTED_PROVIDER_HOSTS` for local routers. |
| `WEGMARKERL_BIND` | No | `127.0.0.1` | Host interface to bind (`0.0.0.0` only for direct LAN access without a proxy). |
| `WEGMARKERL_PORT` | No | `8080` | Host port. |
| `TRUST_FORWARDED_HEADERS` | No | `false` | Trust `X-Forwarded-*` headers from your reverse proxy. |
| `KNOWN_PROXIES` | No | (empty) | Comma-separated trusted proxy IPs. |
| `KNOWN_NETWORKS` | No | (empty) | Comma-separated trusted proxy CIDRs (e.g. `172.16.0.0/12`). |

Optional Valhalla (`COMPOSE_PROFILES=routing`, `VALHALLA_*`) and PMTiles (`PMTILES_*`) variables are documented in `deploy/.env.example` and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Reverse proxy (HTTPS)

Wegmarkerl serves plain HTTP on port `8080`. Example with Caddy:

```caddyfile
travel.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Set `TRUST_FORWARDED_HEADERS=true` and `WEGMARKERL_PUBLIC_URL=https://travel.example.com` in `.env` (plus `KNOWN_PROXIES` or `KNOWN_NETWORKS` if the proxy is in Docker or on another host).

### Default providers

Works out of the box with no API keys:

- **Maps:** OpenFreeMap (auto light/dark), or switch to OSM Raster, OpenTopoMap, custom URL, self-hosted PMTiles, or Google Maps
- **Place search:** Photon (or Nominatim, Google Maps)
- **Road routing:** OSRM (`routing.openstreetmap.de/routed-{profile}`), or Valhalla, OpenRouteService, Google Maps, or straight lines
- **Transit & train routing:** MOTIS 2 via [Transitous](https://transitous.org) (or manual-only, self-hosted MOTIS 2, Google Maps)
- **Weather:** Open-Meteo (or OpenWeatherMap, WeatherAPI). While a trip day is happening, the server also fetches that day's weather in the background (every 3 hours, at most 20 days per run) and keeps a snapshot for the journal; set the weather provider to disabled to stop those calls
- **Auth:** Local accounts, optional OIDC SSO

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for OIDC, Google Maps, and self-hosted Valhalla/PMTiles setup, and [`docs/EXTERNAL_SERVICES.md`](docs/EXTERNAL_SERVICES.md) for privacy details and what each provider receives.

### Security notes

- Share and invite tokens are stored in plaintext in the database. If a database dump leaks, revoke active links in the Share dialog.
- Uploaded and imported photos have EXIF/XMP metadata stripped (JPEG, PNG, WebP, GIF). Of a JPEG only the rotation is kept.

## Android app

For Android 10 or newer (64-bit ARM). Download `wegmarkerl-<version>.apk` from the [latest release](https://github.com/Dracacula/wegmarkerl/releases/latest), open it on the device and allow the installation. Later versions are offered inside the app.

- **On this device** (default): no server and no account. Trips, photos, journal and packing lists stay on the device and work without internet; only new map areas, place search, routes and weather need a connection. Save a backup file now and then under **Settings → Backup**, because uninstalling the app deletes the trips.
- **On a server:** connect the app to your own Wegmarkerl server at any time. Trips on the device stay there and can be copied to the server.

How it works, building it yourself and signing: [`docs/ANDROID.md`](docs/ANDROID.md).

## Backups and updates

Back up both persistent volumes (`wegmarkerl_tiles` and `wegmarkerl_valhalla_data` are regenerable):

1. **Database (`wegmarkerl_pgdata`):**
   ```bash
   docker compose exec -T postgres pg_dump -U wegmarkerl wegmarkerl > "wegmarkerl-$(date +%F).sql"
   ```
2. **Files & keys (`wegmarkerl_data`):** `/data/uploads` and `/data/dataprotection-keys` (losing keys requires re-entering saved OIDC/API secrets).

To update, back up first (downgrades after migrations are not supported), bump the image tag in `docker-compose.yml` (e.g. `0.4.0` → `0.4.1`, see [`CHANGELOG.md`](CHANGELOG.md)), and run:

```bash
docker compose pull && docker compose up -d
```

## Development

Build and run all backend and frontend tests:

```bash
bash scripts/gate.sh
```

Local dev setup (.NET 10 SDK, Node.js, PostgreSQL), architecture rules, and coding conventions are in [`AGENTS.md`](AGENTS.md); cross-feature couplings are mapped in [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md). Parts of this codebase were written with AI coding assistants (Claude and Gemini) and reviewed and tested before merging.

## License

Copyright (c) 2026 The Wegmarkerl Authors.

Licensed under `AGPL-3.0-only`. See [`LICENSE`](LICENSE) and [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt).
