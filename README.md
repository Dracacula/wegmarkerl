# Wegmarkerl

Wegmarkerl is a self-hosted travel planner. You plan a trip day by day on a map and keep stops, routes, tickets, weather and notes together on your own server.

The name is Austrian/Styrian for a small trail signpost, the kind you follow on a hike.

This is a personal project I build in my spare time. I'm sharing it as-is in case it's useful to you too. It's an early release (`v0.1.2`), so expect some rough edges.

![Planning a day in Salzburg: timeline with times, walking legs and weather next to the routes on the map](docs/screenshots/02-trip-planning-map.png)

## Features

- Plan a trip day by day: outbound travel, daily stops, transfers between cities and the trip home, all in one timeline next to a map.
- Add stops by searching for a place or dropping a pin on the map. Reorder them by drag and drop, and later stop times shift automatically.
- Walking, cycling and driving routes are calculated for you (via OSRM, Valhalla, OpenRouteService or Google), and route lines are drawn on the map.
- Automatic public transit and train routing via MOTIS 2 (default: Transitous) or Google, or enter trains, flights, ferries and other transit by hand with carrier, line or flight number, times and booking reference.
- Attach PDFs, ticket images, boarding passes and links to a trip, a day or a stop. Location data (EXIF/GPS) is removed from uploaded photos.
- A simple image editor (crop, rotate, flip, annotate) and daily and hourly weather forecasts.
- Mark stop notes as private so they don't show up in public share links.
- Keep a private packing list per trip with categories, multiple bags, saved templates, fill from earlier trips, and offline reading for pinned trips.
- Pack together: shared categories on a trip where everyone can add things and claim who brings what.
- Invite other people to a trip as Editor or Viewer, by email (they accept on their trips page) or with an invite link.
- Scratch map: every country you have travelled to waits under gold foil on a globe until you scratch it free.
- Travel journal: a photo-album book of your past trips with a map plate, your photos and your own notes per trip.
- Create read-only share links for the whole trip, some days or single stops. A link always shows the visible stops' names, places, times and non-private notes, plus the notes of transit legs between them; day notes come with whole-day links and the trip's general notes with whole-trip links. Booking references and ticket attachments are only included if you tick *Include tickets*. Packing lists, journal notes and member emails are never shared.
- Works on phone, tablet and desktop. Installable as a PWA, with offline reading for pinned trips.
- English and German, light and dark theme (including automatic dark map styles).
- Export and import trips as ZIP files.
- Local accounts or single sign-on through any OIDC provider (Authentik, Authelia, Keycloak, Pocket ID, ...).
- No telemetry, no analytics, no update checks.

## Screenshots

| | |
| :---: | :---: |
| ![Trips overview with the next departure and past trips](docs/screenshots/01-trips-dashboard.png) | ![Stop details with weather forecast, notes and a photo](docs/screenshots/03-day-stop-details.png) |
| Your trips | Stop details with weather, notes and photos |
| ![Train leg entered by hand with carrier, number and booking reference](docs/screenshots/04-transit-and-tickets.png) | ![Personal packing list with categories and bags](docs/screenshots/05-packing-list.png) |
| Transit legs and tickets | Packing list with bags |
| ![Shared packing card with items claimed by two travellers](docs/screenshots/06-shared-packing.png) | ![Scratch map with a country half scratched free](docs/screenshots/07-atlas-scratch-map.png) |
| Shared packing | Scratch map |
| ![Travel journal spread with photos and notes](docs/screenshots/08-travel-journal.png) | ![Sharing a trip with people and invite links](docs/screenshots/09-share-dialog.png) |
| Travel journal | Sharing and invitations |
| ![The day plan in dark mode](docs/screenshots/10-dark-mode.png) | <img src="docs/screenshots/11-phone-day.png" alt="Day plan on a phone" width="200"> <img src="docs/screenshots/12-phone-packing.png" alt="Packing list on a phone" width="200"> |
| Dark mode | On your phone |

Screenshots show a demo instance with made-up trips and generated pictures.

## Setup

### Requirements

- A machine with Docker and Docker Compose (a VPS, NAS or Raspberry Pi is fine; images exist for `linux/amd64` and `linux/arm64`).
- About 512 MB to 1 GB of RAM for the app and PostgreSQL (more if you also enable the optional self-hosted Valhalla routing container; see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)).
- A reverse proxy for HTTPS if you want to reach it from the internet (optional).

### 1. Create `docker-compose.yml`

Make a new folder and put this `docker-compose.yml` in it:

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
    image: ghcr.io/dracacula/wegmarkerl:0.1.2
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

If you'd rather build from source or run optional self-hosted routing (**Valhalla**, `--profile routing`) and regional **PMTiles** basemaps (`--profile tiles`) alongside the app, clone this repo, copy `deploy/.env.example` to `deploy/.env`, set `POSTGRES_PASSWORD` and run `docker compose -f deploy/docker-compose.yml up -d --build`. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the optional Compose profiles.

### 2. Create `.env`

In the same folder, create a `.env` file with a random database password:

```bash
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 24)
WEGMARKERL_PUBLIC_URL=https://travel.example.com

# Running locally without a reverse proxy:
# WEGMARKERL_PUBLIC_URL=http://localhost:8080

# Running behind a reverse proxy (Caddy, Nginx, Traefik):
# TRUST_FORWARDED_HEADERS=true
# KNOWN_NETWORKS=172.16.0.0/12
EOF
```

### 3. Start it

```bash
docker compose up -d
```

The database is set up automatically on first start. `docker compose ps` shows whether both containers are healthy.

### 4. Create the admin account

Open the app in your browser. On a fresh instance it asks you to create the admin account, which needs a one-time **setup token** so nobody else can claim your instance first. The token is printed in the log on startup:

```bash
docker compose logs wegmarkerl | grep -i "setup token"
```

To choose the token yourself instead, set `WEGMARKERL_SETUP_TOKEN` in `.env`. It is only used until the first account exists.

If only you and a few friends or family members will use it, turn off **Allow local registration** under **Admin Settings > Auth** afterwards. You can still invite people to trips or use OIDC.

## Configuration

Server-level settings live in `.env`. Everything else (sign-in, maps, place search, routing, weather, upload limits) is changed in **Admin Settings** inside the app and applies without a restart.

### `.env` variables

| Variable | Required | Default | What it does |
| :--- | :---: | :--- | :--- |
| `POSTGRES_PASSWORD` | Yes | (none) | Database password. Compose won't start without it. |
| `WEGMARKERL_PUBLIC_URL` | Recommended | `http://localhost:8080` | The address people use to open the app. Used for OIDC callbacks and share/invite links. If it starts with `https://`, session cookies are HTTPS-only and HSTS is sent, so open the app through this address. |
| `WEGMARKERL_SETUP_TOKEN` | No | (random, logged) | One-time token needed to create the first admin account. If unset, a random one is printed in the log on each start until an account exists. |
| `ALLOW_PRIVATE_PROVIDER_URLS` | No | `false` | Set to `true` when OIDC or self-hosted routing/geocoding/tile servers live on your LAN or Docker network. Cloud metadata and link-local addresses stay blocked. |
| `TRUSTED_PROVIDER_HOSTS` | No | (empty) | Narrower alternative to `ALLOW_PRIVATE_PROVIDER_URLS`: comma-separated exact hostnames (e.g. `valhalla`) allowed over HTTP/private IPs for data providers (never OIDC) and exempt from the public routing call budget. |
| `ROUTING_GLOBAL_LIMIT` | No | `60` | Routing calls per minute for the whole instance, all users together. The default suits public fair-use servers (about one request per second); raise it for Google Maps, or list your local router in `TRUSTED_PROVIDER_HOSTS` to bypass it. Above it, edited legs show as straight lines and *Recalculate* asks you to try again in a minute. |
| `WEGMARKERL_BIND` | No | `127.0.0.1` | Host interface the port is bound to. Use `0.0.0.0` only for direct LAN access without a proxy. |
| `WEGMARKERL_PORT` | No | `8080` | Host port for the app. |
| `TRUST_FORWARDED_HEADERS` | No | `false` | Set to `true` only behind a reverse proxy you control, so real client IPs and HTTPS are detected. |
| `KNOWN_PROXIES` | No | (empty) | Comma-separated proxy IPs allowed to send forwarded headers. |
| `KNOWN_NETWORKS` | No | (empty) | Comma-separated proxy networks in CIDR form, e.g. `172.16.0.0/12` for a proxy in Docker. |

`deploy/.env.example` also defines optional variables for the self-hosted Valhalla routing profile (`COMPOSE_PROFILES=routing`, `VALHALLA_TILE_URLS`, `VALHALLA_THREADS`, `VALHALLA_FORCE_REBUILD`) and one-shot regional PMTiles extraction (`PMTILES_SOURCE_URL`, `PMTILES_FILENAME`, `PMTILES_BBOX`, `PMTILES_MAXZOOM`). See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for details.

### Reverse proxy (HTTPS)

The app serves plain HTTP on port `8080`. Put a reverse proxy in front of it for HTTPS. With Caddy that's just:

```caddyfile
travel.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Then set `TRUST_FORWARDED_HEADERS=true` and `WEGMARKERL_PUBLIC_URL=https://travel.example.com` in `.env`. If the proxy connects over a Docker network or another machine, also set `KNOWN_PROXIES` or `KNOWN_NETWORKS`.

### Default providers

Wegmarkerl works without any API keys. By default it uses:

- **Maps:** OpenFreeMap (with automatic light/dark switching), plus built-in presets for OSM Raster, OpenTopoMap, custom vector/raster styles, or self-hosted `.pmtiles` archives served same-origin at `/api/map/selfhosted/<file>.pmtiles`
- **Place search:** Photon
- **Road routing:** Multi-mode OSRM (`routing.openstreetmap.de/routed-{profile}` for walking, cycling and driving), or switchable to Valhalla, OpenRouteService, Google Maps or straight lines
- **Transit & train routing:** MOTIS 2 via the free public [Transitous](https://transitous.org) instance by default (switchable to manual-only `none`, your own MOTIS 2 server, or Google Maps)
- **Weather:** Open-Meteo
- **Sign-in:** local accounts, with optional OIDC single sign-on

You can switch any of these in Admin Settings (and bulk-recalculate existing trip legs when switching routers), run optional self-hosted Valhalla routing and regional or worldwide PMTiles basemaps via the opt-in profiles in `deploy/docker-compose.yml`, or use Google Maps Platform with your own key. See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for OIDC, provider setup, and which map/routing datasets to download (with disk and RAM sizing), and [`docs/EXTERNAL_SERVICES.md`](docs/EXTERNAL_SERVICES.md) for what each provider receives.

### Security notes

- Share links and invite links are stored as-is in the database, so anyone who can read the database (or a dump of it) can open them. If a database dump leaks, revoke the trip's share links and pending invite links in the Share dialog.
- Uploaded photos lose their location and other EXIF/XMP metadata (JPEG, PNG, WebP; comments and XMP in GIFs).

## Backups and updates

### Backups

All persistent user data lives in two Docker volumes. Back up both (optional `wegmarkerl_tiles` and `wegmarkerl_valhalla_data` volumes only hold regenerable map and routing extracts):

1. `wegmarkerl_pgdata`: the PostgreSQL database. The easiest way is a dump:
   ```bash
   docker compose exec -T postgres pg_dump -U wegmarkerl wegmarkerl > "wegmarkerl-$(date +%F).sql"
   ```
2. `wegmarkerl_data`: uploaded files (`/data/uploads`) and the encryption keys (`/data/dataprotection-keys`). Without these keys, saved secrets like the OIDC client secret or API keys can't be read anymore and have to be entered again in Admin Settings.

### Updating

1. Make a database backup first. Going back to an older version after an update is not supported.
2. Change the image tag in `docker-compose.yml`, e.g. from `0.1.2` to `0.2.0`. Check [`CHANGELOG.md`](CHANGELOG.md) for notes.
3. Pull and restart:
   ```bash
   docker compose pull && docker compose up -d
   ```

## Building and running tests

To build everything and run all backend and frontend tests locally:

```bash
bash scripts/gate.sh
```

To run it from source for development (PostgreSQL, the .NET 10 SDK and Node.js needed), see *Run it locally* in [`AGENTS.md`](AGENTS.md).

## AI assistance

A lot of this code was written with help from AI coding assistants (Claude and Gemini). I review and test everything before it goes in. [`AGENTS.md`](AGENTS.md) holds the project layout, conventions and security rules that both people and coding agents should follow when working on it, and [`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md) maps feature dependencies and shared components that must be updated together when making changes.

## License

Copyright (c) 2026 The Wegmarkerl Authors.

Licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`). See [`LICENSE`](LICENSE) and [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt) for bundled libraries, fonts and data attributions.
