# Country Outlines Dataset License and Provenance

## Source

The backend lookup dataset (`backend/Wegmarkerl.Businesslogic/Data/countries.json`) and the frontend display dataset (`frontend/public/data/countries.json`) are derived from Natural Earth:

- **Backend Dataset:** Natural Earth 1:10m Cultural Vectors - Admin 0 Countries (`ne_10m_admin_0_countries`)
  - Upstream GeoJSON: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson`
- **Frontend Dataset:** Natural Earth 1:10m Cultural Vectors - Admin 0 Countries (`ne_10m_admin_0_countries`) at display tolerance, built from the same 1:10m source as the backend with microstates (`VA`, `MC`, `SM`, `LI`, `AD`, `SG`, `MT`, `GI`, `UM`) kept unsimplified
  - Upstream GeoJSON: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson`
- **Upstream Homepage:** `https://www.naturalearthdata.com/`
- **License:** Public Domain (`https://www.naturalearthdata.com/about/terms-of-use/`)

Natural Earth is in the public domain. No permission is required to use, modify, or redistribute the data, and no attribution is legally required, though credit to Natural Earth is appreciated.

## Derived Transformations

Both `countries.json` files are generated deterministically by `scripts/build-countries-data.py` and share the exact same ISO 3166-1 alpha-2 country list:

- Resolves ISO 3166-1 alpha-2 codes (`ISO_A2_EH` with fallback to `ISO_A2` and explicit fixes for Natural Earth `-99` entries including `FR`, `NO`, `XK`, `TW`, `SO` for Somaliland `SOL`, `CY` for Northern Cyprus `CYN` and Cyprus buffer/base zones `CNM`/`WSB`/`ESB`, `CU` for `USG`, `AU` territories, `FR` Clipperton, `BR` Brazilian Island, `KZ` Baykonur), merges multi-feature territories sharing an ISO code, and excludes Antarctica (`AQ`) and unpopulated disputed reefs/glaciers without ISO codes.
- Replaces Natural Earth's shifted/shrunk Vatican City (`VA`) polygon and Italy's (`IT`) matching hole ring with an accurate public-domain 10-vertex Vatican City wall boundary (~0.48 km^2) enclosing St Peter's Basilica, St Peter's Square, the Sistine Chapel, Vatican Museums, and Vatican Gardens.
- Uses topology-preserving shared-arc Douglas-Peucker simplification (high precision 0.005 deg / 4 decimals for backend lookup; display tolerance 0.01 deg / 3 decimals for frontend display) while preserving microstate boundaries and enclave hole rings so neighboring borders stay aligned without overlaps or slivers.
- Computes spherical areas, per-polygon bounding boxes strictly in `[-180, 180]`, antimeridian-aware country bounding boxes (`bbox`, `mainlandBbox` with `east > 180` for wrapping countries like `RU` and `FJ`), 300 km mainland clusters (`mainland`), progress flags (`countsForProgress`), and interior label anchors (`label`, pole of inaccessibility strictly inside the largest mainland polygon and outside all holes).

## Regeneration

Run from the repository root (requires only Python 3 standard library):

```bash
python3 scripts/build-countries-data.py --fetch
```

Or from a local copy of `ne_10m_admin_0_countries.geojson`:

```bash
python3 scripts/build-countries-data.py \
  --input-10m /path/to/ne_10m_admin_0_countries.geojson
```
