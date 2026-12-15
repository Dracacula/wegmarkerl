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

## Self-Hosted Providers on a Private LAN

If you run your own Photon, Nominatim, OSRM, Valhalla, or OIDC instance on a private network (RFC 1918 / loopback), set `Wegmarkerl__AllowPrivateProviderUrls=true` on the `wegmarkerl` container. By default, outbound provider requests block private/internal IP addresses to prevent SSRF. Cloud metadata endpoints and link-local addresses (`169.254.0.0/16`, `fe80::/10`) stay blocked even with this setting.
