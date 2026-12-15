#!/usr/bin/env python3
"""Build backend and frontend country outlines datasets (countries.json) from Natural Earth GeoJSON.

Zero third-party dependencies (Python 3 standard library only).

Generates two datasets sharing the exact same ISO 3166-1 alpha-2 country list,
mainland/progress flags, verified interior labels, and antimeridian-safe bboxes:
  - backend/Wegmarkerl.Businesslogic/Data/countries.json:
      High-precision Natural Earth 1:10m outlines (topology-preserving arc
      simplification, 4 decimal places) for exact server-side CountryLookup.
  - frontend/public/data/countries.json:
      Natural Earth 1:10m outlines at a display tolerance (topology-preserving
      arc simplification, 3 decimal places) for lazy loading on the /atlas globe.
      Built from the same 1:10m source as the backend so the gold foil follows the
      coastlines and borders of the basemap tiles when zoomed in.

Usage:
  python3 scripts/build-countries-data.py --fetch
  python3 scripts/build-countries-data.py \
      --input-10m /path/to/ne_10m_admin_0_countries.geojson
"""

from __future__ import annotations

import argparse
import heapq
import json
import math
import sys
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_NE_10M_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/"
    "geojson/ne_10m_admin_0_countries.geojson"
)
BACKEND_SOURCE_LABEL = "Natural Earth 1:10m Admin 0 Countries (Public Domain)"
FRONTEND_SOURCE_LABEL = "Natural Earth 1:10m Admin 0 Countries, display tolerance (Public Domain)"

EARTH_RADIUS_KM = 6371.0088
MAINLAND_MAX_GAP_KM = 300.0
PROGRESS_MIN_AREA_RATIO = 0.01

DEFAULT_BACKEND_TOLERANCE_DEG = 0.005
# 0.01 deg is about 1.1 km: under 1 px up to zoom 6 and about 3.6 px at zoom 8 on the
# globe (the old 1:50m / 0.06 deg outlines were off by 5+ px at zoom 6).
DEFAULT_FRONTEND_TOLERANCE_DEG = 0.01
BACKEND_DECIMALS = 4
FRONTEND_DECIMALS = 3

# Microstates and tiny territories whose outlines are never simplified.
MICROSTATE_10M_CODES = {"VA", "MC", "SM", "LI", "AD", "SG", "MT", "GI", "UM"}

# Public-domain Vatican City wall boundary (~0.48 km^2) enclosing St Peter's Basilica,
# St Peter's Square, Sistine Chapel, Vatican Museums, and Vatican Gardens.
# Natural Earth 1:50m shifts VA ~1.5 km west into Rome and 1:10m shrinks VA to a
# 110m x 130m stub omitting St Peter's Basilica; replacing both VA and Italy's VA hole
# with this boundary fixes real-world Vatican lookups with zero VA/IT overlap.
VATICAN_CITY_RING: list[list[float]] = [
    [12.4457, 41.9006],
    [12.4458, 41.9038],
    [12.4472, 41.9066],
    [12.4530, 41.9073],
    [12.4573, 41.9069],
    [12.4573, 41.9035],
    [12.4583, 41.9022],
    [12.4565, 41.9010],
    [12.4525, 41.9002],
    [12.4480, 41.9002],
    [12.4457, 41.9006],
]

# Fallback ISO 3166-1 alpha-2 overrides for Natural Earth -99 or non-standard entries.
ADM0_A3_TO_ISO2: dict[str, str] = {
    "FRA": "FR",
    "NOR": "NO",
    "KOS": "XK",
    "TWN": "TW",
    "IOA": "AU",
    "ATC": "AU",
    "CSI": "AU",
    "CLP": "FR",
    "BRI": "BR",
    "KAB": "KZ",
    "SOL": "SO",
    "CYN": "CY",
    "CNM": "CY",
    "WSB": "CY",
    "ESB": "CY",
    "USG": "CU",
}

ADMIN_TO_ISO2: dict[str, str] = {
    "France": "FR",
    "Norway": "NO",
    "Kosovo": "XK",
    "Taiwan": "TW",
    "Somaliland": "SO",
    "Northern Cyprus": "CY",
}

EXCLUDED_ISO_CODES = {"AQ"}


def resolve_iso2(props: dict[str, Any]) -> str | None:
    """Resolve a clean 2-letter uppercase ISO alpha-2 code from Natural Earth properties."""
    for key in ("ISO_A2_EH", "ISO_A2"):
        val = props.get(key)
        if isinstance(val, str):
            val = val.strip().upper()
            if len(val) == 2 and val.isalpha():
                return val

    adm0 = props.get("ADM0_A3")
    if isinstance(adm0, str) and adm0.strip().upper() in ADM0_A3_TO_ISO2:
        return ADM0_A3_TO_ISO2[adm0.strip().upper()]

    for key in ("ADMIN", "NAME"):
        name = props.get(key)
        if isinstance(name, str) and name.strip() in ADMIN_TO_ISO2:
            return ADMIN_TO_ISO2[name.strip()]

    return None


def sq_point_to_segment_dist(
    px: float, py: float, ax: float, ay: float, bx: float, by: float
) -> float:
    dx = bx - ax
    dy = by - ay
    if dx != 0.0 or dy != 0.0:
        t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)
        if t > 1.0:
            ax, ay = bx, by
        elif t > 0.0:
            ax += dx * t
            ay += dy * t
    dx = px - ax
    dy = py - ay
    return dx * dx + dy * dy


def dp_open(points: list[tuple[float, float]], sq_tol: float) -> list[tuple[float, float]]:
    """Iterative Douglas-Peucker on an open polyline."""
    n = len(points)
    if n <= 2:
        return list(points)

    keep = [False] * n
    keep[0] = True
    keep[-1] = True
    stack = [(0, n - 1)]

    while stack:
        first, last = stack.pop()
        if last - first <= 1:
            continue
        ax, ay = points[first]
        bx, by = points[last]
        max_sq = -1.0
        max_idx = -1
        for i in range(first + 1, last):
            px, py = points[i]
            d2 = sq_point_to_segment_dist(px, py, ax, ay, bx, by)
            if d2 > max_sq:
                max_sq = d2
                max_idx = i
        if max_sq > sq_tol and max_idx != -1:
            keep[max_idx] = True
            stack.append((first, max_idx))
            stack.append((max_idx, last))

    return [points[i] for i in range(n) if keep[i]]


def normalize_closed_ring(
    pts: list[tuple[float, float]], decimals: int
) -> list[list[float]]:
    """Round coordinates, remove consecutive duplicates, and close the ring."""
    cleaned: list[list[float]] = []
    for x, y in pts:
        rx = round(float(x), decimals)
        ry = round(float(y), decimals)
        if rx == -0.0:
            rx = 0.0
        if ry == -0.0:
            ry = 0.0
        if not cleaned or cleaned[-1][0] != rx or cleaned[-1][1] != ry:
            cleaned.append([rx, ry])

    while len(cleaned) > 1 and cleaned[0][0] == cleaned[-1][0] and cleaned[0][1] == cleaned[-1][1]:
        cleaned.pop()

    if not cleaned:
        return []
    cleaned.append([cleaned[0][0], cleaned[0][1]])
    return cleaned


def clean_open_ring(raw_ring: list[list[float]], key_decimals: int = 5) -> list[tuple[float, float]]:
    """Convert a raw closed ring to a deduplicated open vertex list rounded for topological matching."""
    pts: list[tuple[float, float]] = []
    for p in raw_ring:
        rx = round(float(p[0]), key_decimals)
        ry = round(float(p[1]), key_decimals)
        if rx == -0.0:
            rx = 0.0
        if ry == -0.0:
            ry = 0.0
        if not pts or pts[-1][0] != rx or pts[-1][1] != ry:
            pts.append((rx, ry))
    while len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    return pts


def simplify_grouped_topology(
    grouped_raw: dict[str, list[list[list[list[float]]]]],
    tolerance_deg: float,
    decimals: int,
    protected_codes: set[str],
) -> dict[str, list[list[list[list[float]]]]]:
    """Simplify all rings using topology-preserving shared-arc Douglas-Peucker.

    Vertices where three or more arcs meet (degree != 2) act as fixed junctions.
    Every shared border arc between neighboring countries is canonicalized,
    simplified once, and spliced identically into both rings so borders stay
    aligned with zero slivers or overlaps.
    """
    cleaned_grouped: dict[str, list[list[list[tuple[float, float]]]]] = {}
    nbrs: dict[tuple[float, float], set[tuple[float, float]]] = {}
    protected_verts: set[tuple[float, float]] = set()

    for code, raw_polys in grouped_raw.items():
        is_protected = code in protected_codes
        polys_out: list[list[list[tuple[float, float]]]] = []
        for raw_poly in raw_polys:
            if not raw_poly:
                continue
            cleaned_rings: list[list[tuple[float, float]]] = []
            for raw_ring in raw_poly:
                ring = clean_open_ring(raw_ring)
                if len(ring) < 3:
                    continue
                cleaned_rings.append(ring)
                n = len(ring)
                for i in range(n):
                    a = ring[i]
                    b = ring[(i + 1) % n]
                    if a == b:
                        continue
                    nbrs.setdefault(a, set()).add(b)
                    nbrs.setdefault(b, set()).add(a)
                    if is_protected:
                        protected_verts.add(a)
            if cleaned_rings:
                polys_out.append(cleaned_rings)
        if polys_out:
            cleaned_grouped[code] = polys_out

    junctions = {v for v, s in nbrs.items() if len(s) != 2}
    arc_cache: dict[tuple[tuple[float, float], ...], list[tuple[float, float]]] = {}
    sq_tol = tolerance_deg * tolerance_deg

    def simplify_arc(arc: list[tuple[float, float]]) -> list[tuple[float, float]]:
        if tolerance_deg <= 0.0 or len(arc) <= 2 or all(v in protected_verts for v in arc):
            return arc
        rev = arc[0] > arc[-1]
        key = tuple(reversed(arc)) if rev else tuple(arc)
        cached = arc_cache.get(key)
        if cached is None:
            mid_lat = 0.5 * (min(p[1] for p in key) + max(p[1] for p in key))
            cos_lat = max(0.15, math.cos(math.radians(mid_lat)))
            spts = [(x * cos_lat, y) for x, y in key]
            simp = dp_open(spts, sq_tol)
            cached = [(x / cos_lat, y) for x, y in simp]
            arc_cache[key] = cached
        return list(reversed(cached)) if rev else cached

    def simplify_ring(ring: list[tuple[float, float]], is_protected: bool) -> list[list[float]]:
        if tolerance_deg <= 0.0 or is_protected or len(ring) <= 12 or all(v in protected_verts for v in ring):
            res = normalize_closed_ring(ring, decimals)
            if len(res) - 1 >= min(4, len(ring)):
                return res
            return normalize_closed_ring(ring, max(decimals, 4))

        j_idxs = [i for i, v in enumerate(ring) if v in junctions]
        if j_idxs:
            out_pts: list[tuple[float, float]] = []
            m = len(j_idxs)
            for k in range(m):
                i1 = j_idxs[k]
                i2 = j_idxs[(k + 1) % m]
                arc = ring[i1 : i2 + 1] if i2 > i1 else ring[i1:] + ring[: i2 + 1]
                simp = simplify_arc(arc)
                out_pts.extend(simp[:-1])
        else:
            # Closed loop with no shared junctions (island or enclave/hole ring).
            min_idx = min(range(len(ring)), key=lambda i: (ring[i][0], ring[i][1]))
            rot = ring[min_idx:] + ring[:min_idx]
            reversed_flag = False
            if len(rot) > 2 and rot[-1] < rot[1]:
                rot = [rot[0]] + list(reversed(rot[1:]))
                reversed_flag = True

            mid_lat = 0.5 * (min(p[1] for p in rot) + max(p[1] for p in rot))
            cos_lat = max(0.15, math.cos(math.radians(mid_lat)))
            spts = [(x * cos_lat, y) for x, y in rot]

            p0x, p0y = spts[0]
            far_idx = max(
                range(1, len(spts)),
                key=lambda i: (spts[i][0] - p0x) ** 2 + (spts[i][1] - p0y) ** 2,
            )
            part1 = dp_open(spts[: far_idx + 1], sq_tol)
            part2 = dp_open(spts[far_idx:] + [spts[0]], sq_tol)
            simp_scaled = part1[:-1] + part2[:-1]
            out_pts = [(x / cos_lat, y) for x, y in simp_scaled]
            if reversed_flag:
                out_pts = [out_pts[0]] + list(reversed(out_pts[1:]))

        simplified = normalize_closed_ring(out_pts, decimals)
        min_unique = min(6 if not j_idxs else 4, len(ring))
        if len(simplified) - 1 < min_unique:
            fallback = normalize_closed_ring(ring, decimals)
            if len(fallback) - 1 >= min(4, len(ring)):
                return fallback
            return normalize_closed_ring(ring, max(decimals, 4))
        return simplified

    result: dict[str, list[list[list[list[float]]]]] = {}
    for code, polys in cleaned_grouped.items():
        is_protected = code in protected_codes
        polys_out: list[list[list[list[float]]]] = []
        for rings in polys:
            outer = simplify_ring(rings[0], is_protected)
            if len(outer) < 4:
                continue
            out_rings: list[list[list[float]]] = [outer]
            for hole in rings[1:]:
                sh = simplify_ring(hole, is_protected)
                if len(sh) >= 4:
                    out_rings.append(sh)
            polys_out.append(out_rings)
        if polys_out:
            result[code] = polys_out

    return result


def ring_spherical_area_km2(ring: list[list[float]]) -> float:
    """Compute spherical area in km^2 using the Chamberlain-Duquette formula."""
    if len(ring) < 4:
        return 0.0
    total = 0.0
    for i in range(len(ring) - 1):
        lon1 = math.radians(ring[i][0])
        lat1 = math.radians(ring[i][1])
        lon2 = math.radians(ring[i + 1][0])
        lat2 = math.radians(ring[i + 1][1])
        total += (lon2 - lon1) * (2.0 + math.sin(lat1) + math.sin(lat2))
    return abs(total) * (EARTH_RADIUS_KM * EARTH_RADIUS_KM) / 2.0


def polygon_spherical_area_km2(rings: list[list[list[float]]]) -> float:
    if not rings:
        return 0.0
    area = ring_spherical_area_km2(rings[0])
    for hole in rings[1:]:
        area -= ring_spherical_area_km2(hole)
    return max(0.0, area)


def ring_bbox(ring: list[list[float]]) -> list[float]:
    lons = [p[0] for p in ring]
    lats = [p[1] for p in ring]
    return [min(lons), min(lats), max(lons), max(lats)]


def merge_bboxes_antimeridian(bboxes: list[list[float]], decimals: int) -> list[float]:
    """Merge polygon bboxes into a country bbox with shortest antimeridian-aware longitude span.

    Individual polygon bboxes remain strictly in [-180, 180]. When a country crosses
    the antimeridian (e.g. RU, FJ, KI), the returned [west, south, east, north] uses
    east > 180 so MapLibre fitBounds frames the country instead of the whole world.
    """
    min_lat = min(b[1] for b in bboxes)
    max_lat = max(b[3] for b in bboxes)

    intervals = sorted((b[0], b[2]) for b in bboxes)
    merged: list[list[float]] = [[intervals[0][0], intervals[0][1]]]
    for start, end in intervals[1:]:
        if start <= merged[-1][1] + 1e-9:
            if end > merged[-1][1]:
                merged[-1][1] = end
        else:
            merged.append([start, end])

    if len(merged) == 1:
        return [merged[0][0], min_lat, merged[0][1], max_lat]

    # Compare all empty longitudinal gaps around the 360-degree circle.
    # Wrap-around gap keeps standard [west, east] in [-180, 180].
    best_gap = (merged[0][0] + 360.0) - merged[-1][1]
    best_west = merged[0][0]
    best_east = merged[-1][1]

    for i in range(len(merged) - 1):
        gap = merged[i + 1][0] - merged[i][1]
        if gap > best_gap + 1e-9:
            best_gap = gap
            best_west = merged[i + 1][0]
            best_east = round(merged[i][1] + 360.0, decimals)

    return [best_west, min_lat, best_east, max_lat]


def bbox_lower_bound_km(b1: list[float], b2: list[float]) -> float:
    """Safe lower bound on geodesic distance between two non-wrapping bboxes."""
    if b1[3] < b2[1]:
        dlat = b2[1] - b1[3]
    elif b2[3] < b1[1]:
        dlat = b1[1] - b2[3]
    else:
        dlat = 0.0

    lat_km = dlat * 111.195
    if lat_km > MAINLAND_MAX_GAP_KM:
        return lat_km

    if b1[2] < b2[0]:
        dlon_direct = b2[0] - b1[2]
        dlon_wrap = (b1[0] + 360.0) - b2[2]
        dlon = min(dlon_direct, max(0.0, dlon_wrap))
    elif b2[2] < b1[0]:
        dlon_direct = b1[0] - b2[2]
        dlon_wrap = (b2[0] + 360.0) - b1[2]
        dlon = min(dlon_direct, max(0.0, dlon_wrap))
    else:
        dlon = 0.0

    max_abs_lat = max(abs(b1[1]), abs(b1[3]), abs(b2[1]), abs(b2[3]))
    lon_km = dlon * 111.195 * max(0.0, math.cos(math.radians(min(90.0, max_abs_lat))))
    return math.hypot(lat_km, lon_km)


def sample_ring_for_distance(ring: list[list[float]], max_step_deg: float = 0.5) -> list[tuple[float, float]]:
    """Return ring vertices with extra midpoints along any long segment."""
    pts: list[tuple[float, float]] = []
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        pts.append((x1, y1))
        dist = math.hypot(x2 - x1, y2 - y1)
        if dist > max_step_deg:
            steps = int(math.ceil(dist / max_step_deg))
            for s in range(1, steps):
                frac = s / steps
                pts.append((x1 + (x2 - x1) * frac, y1 + (y2 - y1) * frac))
    return pts


def polygons_within_distance_km(
    pts_a: list[tuple[float, float]],
    bbox_a: list[float],
    pts_b: list[tuple[float, float]],
    bbox_b: list[float],
    max_km: float,
) -> bool:
    if bbox_lower_bound_km(bbox_a, bbox_b) > max_km:
        return False

    rad_b = [
        (math.radians(lon), math.radians(lat), math.cos(math.radians(lat)))
        for lon, lat in pts_b
    ]
    for lon1, lat1 in pts_a:
        rlon1 = math.radians(lon1)
        rlat1 = math.radians(lat1)
        cos1 = math.cos(rlat1)
        for rlon2, rlat2, cos2 in rad_b:
            dp = rlat2 - rlat1
            dl = rlon2 - rlon1
            a = math.sin(dp * 0.5) ** 2 + cos1 * cos2 * math.sin(dl * 0.5) ** 2
            d = 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))
            if d <= max_km:
                return True
    return False


def point_in_ring(px: float, py: float, ring: list[list[float]]) -> bool:
    """Ray-casting point-in-ring test (strictly excludes vertices/edges on boundary)."""
    inside = False
    n = len(ring) - 1
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if (y1 > py) != (y2 > py):
            x_intersect = x1 + (py - y1) * (x2 - x1) / (y2 - y1)
            if px < x_intersect:
                inside = not inside
    return inside


def point_strictly_in_polygon(
    px: float, py: float, rings: list[list[list[float]]], eps: float = 1e-12
) -> bool:
    """Verify point is strictly inside rings[0], outside all holes, and not on any edge."""
    if not point_in_ring(px, py, rings[0]):
        return False
    for hole in rings[1:]:
        if point_in_ring(px, py, hole):
            return False
    eps2 = eps * eps
    for ring in rings:
        for i in range(len(ring) - 1):
            if sq_point_to_segment_dist(
                px, py, ring[i][0], ring[i][1], ring[i + 1][0], ring[i + 1][1]
            ) <= eps2:
                return False
    return True


def _signed_dist_scaled(
    x: float, y: float, scaled_rings: list[list[tuple[float, float]]]
) -> float:
    inside = False
    min_dist_sq = float("inf")
    for ring_idx, ring in enumerate(scaled_rings):
        ring_inside = False
        for i in range(len(ring) - 1):
            ax, ay = ring[i]
            bx, by = ring[i + 1]
            if (ay > y) != (by > y):
                if x < ax + (y - ay) * (bx - ax) / (by - ay):
                    ring_inside = not ring_inside
            d2 = sq_point_to_segment_dist(x, y, ax, ay, bx, by)
            if d2 < min_dist_sq:
                min_dist_sq = d2
        if ring_idx == 0:
            inside = ring_inside
        elif ring_inside:
            inside = False
    dist = math.sqrt(min_dist_sq)
    return dist if inside else -dist


def _ring_centroid_scaled(ring: list[tuple[float, float]]) -> tuple[float, float]:
    area = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        f = x1 * y2 - x2 * y1
        cx += (x1 + x2) * f
        cy += (y1 + y2) * f
        area += f * 3.0
    if abs(area) < 1e-12:
        return ring[0]
    return (cx / area, cy / area)


def compute_polylabel(rings: list[list[list[float]]], base_decimals: int) -> list[float]:
    """Compute pole of inaccessibility strictly inside the polygon (outside all holes)."""
    bbox = ring_bbox(rings[0])
    min_lon, min_lat, max_lon, max_lat = bbox
    mid_lat = 0.5 * (min_lat + max_lat)
    cos_lat = max(0.1, math.cos(math.radians(mid_lat)))

    scaled_rings: list[list[tuple[float, float]]] = [
        [(p[0] * cos_lat, p[1]) for p in ring] for ring in rings
    ]

    min_x = min_lon * cos_lat
    max_x = max_lon * cos_lat
    min_y = min_lat
    max_y = max_lat
    width = max_x - min_x
    height = max_y - min_y
    cell_size = min(width, height)

    if cell_size <= 0.0:
        return [round(0.5 * (min_lon + max_lon), base_decimals), round(mid_lat, base_decimals)]

    precision = max(1e-5, min(0.001, cell_size * 0.005))
    sqrt2 = math.sqrt(2.0)

    best_x, best_y = _ring_centroid_scaled(scaled_rings[0])
    best_dist = _signed_dist_scaled(best_x, best_y, scaled_rings)

    bbox_cx = min_x + width * 0.5
    bbox_cy = min_y + height * 0.5
    bbox_dist = _signed_dist_scaled(bbox_cx, bbox_cy, scaled_rings)
    if bbox_dist > best_dist:
        best_x, best_y, best_dist = bbox_cx, bbox_cy, bbox_dist

    init_step = cell_size / 4.0
    h = init_step * 0.5
    heap: list[tuple[float, int, float, float, float, float]] = []
    counter = 0

    x = min_x
    while x < max_x:
        y = min_y
        while y < max_y:
            cx = x + h
            cy = y + h
            d = _signed_dist_scaled(cx, cy, scaled_rings)
            max_d = d + h * sqrt2
            heapq.heappush(heap, (-max_d, counter, cx, cy, h, d))
            counter += 1
            if d > best_dist:
                best_x, best_y, best_dist = cx, cy, d
            y += init_step
        x += init_step

    max_iters = 50000
    iters = 0
    while heap and iters < max_iters:
        iters += 1
        neg_max_d, _, cx, cy, ch, d = heapq.heappop(heap)
        max_d = -neg_max_d
        if d > best_dist:
            best_x, best_y, best_dist = cx, cy, d
        if max_d - best_dist <= precision:
            continue
        nh = ch * 0.5
        for dx in (-nh, nh):
            for dy in (-nh, nh):
                nx = cx + dx
                ny = cy + dy
                nd = _signed_dist_scaled(nx, ny, scaled_rings)
                nmax = nd + nh * sqrt2
                if nmax > best_dist:
                    heapq.heappush(heap, (-nmax, counter, nx, ny, nh, nd))
                    counter += 1

    lon = best_x / cos_lat
    lat = best_y

    for dec in (base_decimals, base_decimals + 1, base_decimals + 2, 6):
        rlon = round(lon, dec)
        rlat = round(lat, dec)
        if point_strictly_in_polygon(rlon, rlat, rings):
            return [rlon, rlat]

    return [round(lon, 6), round(lat, 6)]


def extract_raw_polygons(geometry: dict[str, Any]) -> list[list[list[list[float]]]]:
    gtype = geometry.get("type")
    coords = geometry.get("coordinates")
    if gtype == "Polygon":
        return [coords]
    if gtype == "MultiPolygon":
        return list(coords)
    return []


def group_geojson_by_iso2(
    geojson: dict[str, Any],
) -> tuple[dict[str, list[list[list[list[float]]]]], list[str]]:
    grouped: dict[str, list[list[list[list[float]]]]] = {}
    skipped: list[str] = []

    for feat in geojson.get("features", []):
        props = feat.get("properties") or {}
        geom = feat.get("geometry")
        admin = props.get("ADMIN") or props.get("NAME") or "unknown"

        if not geom:
            skipped.append(f"{admin} (no geometry)")
            continue

        code = resolve_iso2(props)
        if not code:
            skipped.append(
                f"{admin} (ISO_A2_EH={props.get('ISO_A2_EH')}, ISO_A2={props.get('ISO_A2')}, ADM0_A3={props.get('ADM0_A3')})"
            )
            continue

        if code in EXCLUDED_ISO_CODES:
            skipped.append(f"{code} ({admin}, excluded)")
            continue

        raw_polys = extract_raw_polygons(geom)
        if not raw_polys:
            skipped.append(f"{code} ({admin}, unsupported geometry {geom.get('type')})")
            continue

        grouped.setdefault(code, []).extend(raw_polys)

    return grouped, skipped


def _replace_it_hole(
    it_polys: list[list[list[list[float]]]],
    lon_range: tuple[float, float],
    lat_range: tuple[float, float],
    replacement_ring: list[list[float]],
) -> None:
    """Replace an enclave hole ring inside Italy's mainland polygon matching the given bbox range."""
    for poly in it_polys:
        if len(poly) <= 1:
            continue
        for h_idx in range(1, len(poly)):
            hb = ring_bbox(poly[h_idx])
            if (
                hb[0] >= lon_range[0]
                and hb[2] <= lon_range[1]
                and hb[1] >= lat_range[0]
                and hb[3] <= lat_range[1]
            ):
                poly[h_idx] = [list(pt) for pt in reversed(replacement_ring)]
                return


def apply_vatican_override(grouped: dict[str, list[list[list[list[float]]]]]) -> None:
    """Replace VA and Italy's VA hole with the accurate public-domain Vatican City wall boundary."""
    va_ring = [list(pt) for pt in VATICAN_CITY_RING]
    grouped["VA"] = [[va_ring]]
    if "IT" in grouped:
        _replace_it_hole(grouped["IT"], (12.35, 12.50), (41.85, 41.95), va_ring)


def build_dataset_from_grouped(
    grouped_raw: dict[str, list[list[list[list[float]]]]],
    tolerance_deg: float,
    decimals: int,
    source_label: str,
) -> dict[str, Any]:
    simplified_grouped = simplify_grouped_topology(
        grouped_raw,
        tolerance_deg=tolerance_deg,
        decimals=decimals,
        protected_codes=MICROSTATE_10M_CODES,
    )

    countries_out: list[dict[str, Any]] = []

    for code in sorted(simplified_grouped.keys()):
        polys = simplified_grouped[code]
        poly_records: list[dict[str, Any]] = []

        for rings in polys:
            if not rings or len(rings[0]) < 4:
                continue
            area_km2 = polygon_spherical_area_km2(rings)
            bbox = ring_bbox(rings[0])
            poly_records.append(
                {
                    "rings": rings,
                    "area": area_km2,
                    "bbox": bbox,
                    "sample_pts": sample_ring_for_distance(rings[0]),
                }
            )

        if not poly_records:
            continue

        poly_records.sort(key=lambda r: r["area"], reverse=True)

        mainland_indices = [0]
        remaining = list(range(1, len(poly_records)))
        changed = True
        while changed and remaining:
            changed = False
            next_remaining: list[int] = []
            for idx in remaining:
                cand = poly_records[idx]
                is_near = any(
                    polygons_within_distance_km(
                        cand["sample_pts"],
                        cand["bbox"],
                        poly_records[m_idx]["sample_pts"],
                        poly_records[m_idx]["bbox"],
                        MAINLAND_MAX_GAP_KM,
                    )
                    for m_idx in mainland_indices
                )
                if is_near:
                    mainland_indices.append(idx)
                    changed = True
                else:
                    next_remaining.append(idx)
            remaining = next_remaining

        mainland_set = set(mainland_indices)
        total_mainland_area = sum(poly_records[i]["area"] for i in mainland_indices)

        polygons_json: list[dict[str, Any]] = []
        for idx, rec in enumerate(poly_records):
            is_mainland = idx in mainland_set
            if idx == 0:
                counts_for_progress = True
            else:
                counts_for_progress = is_mainland and (
                    total_mainland_area > 0.0
                    and rec["area"] >= PROGRESS_MIN_AREA_RATIO * total_mainland_area
                )
            polygons_json.append(
                {
                    "mainland": is_mainland,
                    "countsForProgress": counts_for_progress,
                    "bbox": rec["bbox"],
                    "rings": rec["rings"],
                }
            )

        country_bbox = merge_bboxes_antimeridian(
            [p["bbox"] for p in polygons_json], decimals
        )
        mainland_bbox = merge_bboxes_antimeridian(
            [p["bbox"] for p in polygons_json if p["mainland"]], decimals
        )
        label = compute_polylabel(poly_records[0]["rings"], decimals)

        if not point_strictly_in_polygon(label[0], label[1], poly_records[0]["rings"]):
            raise RuntimeError(
                f"Label verification failed for {code}: {label} is not strictly inside largest mainland polygon"
            )

        countries_out.append(
            {
                "code": code,
                "bbox": country_bbox,
                "mainlandBbox": mainland_bbox,
                "label": label,
                "polygons": polygons_json,
            }
        )

    return {
        "version": 1,
        "source": source_label,
        "countries": countries_out,
    }


def verify_dataset(dataset: dict[str, Any], label: str) -> None:
    countries = dataset["countries"]
    codes = [c["code"] for c in countries]
    if len(codes) != len(set(codes)):
        raise RuntimeError(f"[{label}] Duplicate ISO codes found in output dataset")

    required_codes = {
        "AT", "DE", "FR", "NO", "XK", "US", "JP", "LS", "SM", "VA",
        "MC", "LI", "AD", "SG", "MT", "LU", "ZA", "IT", "HR", "CL",
        "GR", "ID", "GB", "NZ", "GI", "SO", "CY", "ES", "RU", "FJ",
    }
    missing = sorted(required_codes - set(codes))
    if missing:
        raise RuntimeError(f"[{label}] Missing required country codes: {missing}")

    for c in countries:
        code = c["code"]
        polys = c["polygons"]
        if not polys:
            raise RuntimeError(f"[{label}] {code}: no polygons")
        if not any(p["mainland"] for p in polys):
            raise RuntimeError(f"[{label}] {code}: no mainland polygon")
        if not any(p["countsForProgress"] for p in polys):
            raise RuntimeError(f"[{label}] {code}: no polygon with countsForProgress")
        for p_idx, p in enumerate(polys):
            pb = p["bbox"]
            if pb[0] < -180.0 - 1e-6 or pb[2] > 180.0 + 1e-6:
                raise RuntimeError(f"[{label}] {code} poly {p_idx}: polygon bbox outside [-180, 180]: {pb}")
            for r_idx, ring in enumerate(p["rings"]):
                if len(ring) < 4:
                    raise RuntimeError(f"[{label}] {code} poly {p_idx} ring {r_idx}: < 4 vertices")
                if ring[0] != ring[-1]:
                    raise RuntimeError(f"[{label}] {code} poly {p_idx} ring {r_idx}: ring is not closed")
        lbl = c["label"]
        if not point_strictly_in_polygon(lbl[0], lbl[1], polys[0]["rings"]):
            raise RuntimeError(f"[{label}] {code}: label {lbl} failed strict interior check")

    by_code = {c["code"]: c for c in countries}

    # Verify enclaves are excluded from surrounding country holes.
    for enclave, host in (("LS", "ZA"), ("SM", "IT"), ("VA", "IT")):
        elbl = by_code[enclave]["label"]
        host_polys = by_code[host]["polygons"]
        if any(point_strictly_in_polygon(elbl[0], elbl[1], p["rings"]) for p in host_polys):
            raise RuntimeError(
                f"[{label}] Enclave check failed: {enclave} label {elbl} fell inside host {host}"
            )

    # Verify antimeridian-aware mainlandBbox for Russia and Fiji.
    for code in ("RU", "FJ"):
        mb = by_code[code]["mainlandBbox"]
        if not (mb[2] > 180.0 and (mb[2] - mb[0]) < 180.0):
            raise RuntimeError(
                f"[{label}] Antimeridian mainlandBbox check failed for {code}: {mb}"
            )


def fetch_json(url: str, description: str) -> dict[str, Any]:
    print(f"Fetching {description} from {url}", file=sys.stderr)
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Wegmarkerl-Countries-Builder/2.0"},
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        raw = resp.read().decode("utf-8")
    return json.loads(raw)


def load_source_geojson(args: argparse.Namespace) -> dict[str, Any]:
    if args.fetch:
        return fetch_json(args.url_10m, "Natural Earth 1:10m GeoJSON")

    if not args.input_10m:
        raise SystemExit(
            "Error: pass --fetch, or pass --input-10m <ne_10m_admin_0_countries.geojson>."
        )

    p10 = Path(args.input_10m)
    print(f"Reading local 1:10m GeoJSON: {p10}", file=sys.stderr)
    return json.loads(p10.read_text(encoding="utf-8"))


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Build backend (lookup precision) and frontend (display tolerance) countries.json datasets from Natural Earth 1:10m."
    )
    parser.add_argument(
        "--fetch",
        action="store_true",
        help="Download the Natural Earth 1:10m GeoJSON file.",
    )
    parser.add_argument(
        "--input",
        help="Deprecated and ignored: the frontend dataset no longer uses the 1:50m file.",
    )
    parser.add_argument(
        "--input-10m",
        dest="input_10m",
        help="Path to local Natural Earth 1:10m ne_10m_admin_0_countries.geojson file.",
    )
    parser.add_argument(
        "--url-10m",
        default=DEFAULT_NE_10M_URL,
        help="Override 1:10m download URL used with --fetch.",
    )
    parser.add_argument(
        "--backend-tolerance",
        type=float,
        default=DEFAULT_BACKEND_TOLERANCE_DEG,
        help=f"Backend topology-preserving simplification tolerance in degrees (default: {DEFAULT_BACKEND_TOLERANCE_DEG}).",
    )
    parser.add_argument(
        "--frontend-tolerance",
        type=float,
        default=DEFAULT_FRONTEND_TOLERANCE_DEG,
        help=f"Frontend topology-preserving simplification tolerance in degrees (default: {DEFAULT_FRONTEND_TOLERANCE_DEG}).",
    )
    parser.add_argument(
        "--output-backend",
        type=Path,
        default=repo_root / "backend" / "Wegmarkerl.Businesslogic" / "Data" / "countries.json",
        help="Backend output path for countries.json.",
    )
    parser.add_argument(
        "--output-frontend",
        type=Path,
        default=repo_root / "frontend" / "public" / "data" / "countries.json",
        help="Frontend output path for countries.json.",
    )
    args = parser.parse_args()

    geo10 = load_source_geojson(args)

    grouped_10m, skipped_10m = group_geojson_by_iso2(geo10)

    # Both datasets: 1:10m with Vatican override. Only tolerance and precision differ,
    # so the frontend foil outlines match the backend lookup and the basemap borders.
    backend_raw: dict[str, list[list[list[list[float]]]]] = {
        code: [[[list(pt) for pt in ring] for ring in poly] for poly in polys]
        for code, polys in grouped_10m.items()
    }
    apply_vatican_override(backend_raw)
    frontend_raw = backend_raw

    backend_dataset = build_dataset_from_grouped(
        backend_raw,
        tolerance_deg=args.backend_tolerance,
        decimals=BACKEND_DECIMALS,
        source_label=BACKEND_SOURCE_LABEL,
    )
    frontend_dataset = build_dataset_from_grouped(
        frontend_raw,
        tolerance_deg=args.frontend_tolerance,
        decimals=FRONTEND_DECIMALS,
        source_label=FRONTEND_SOURCE_LABEL,
    )

    verify_dataset(backend_dataset, "backend")
    verify_dataset(frontend_dataset, "frontend")

    backend_codes = [c["code"] for c in backend_dataset["countries"]]
    frontend_codes = [c["code"] for c in frontend_dataset["countries"]]
    if backend_codes != frontend_codes:
        only_be = sorted(set(backend_codes) - set(frontend_codes))
        only_fe = sorted(set(frontend_codes) - set(backend_codes))
        raise RuntimeError(
            f"Country list mismatch between backend and frontend: only_backend={only_be}, only_frontend={only_fe}"
        )

    backend_bytes = json.dumps(backend_dataset, ensure_ascii=True, separators=(",", ":")).encode("utf-8")
    frontend_bytes = json.dumps(frontend_dataset, ensure_ascii=True, separators=(",", ":")).encode("utf-8")

    args.output_backend.parent.mkdir(parents=True, exist_ok=True)
    args.output_backend.write_bytes(backend_bytes)
    print(
        f"Wrote backend  {args.output_backend} ({len(backend_bytes):,} bytes, {len(backend_bytes) / 1024:.1f} KB)",
        file=sys.stderr,
    )

    args.output_frontend.parent.mkdir(parents=True, exist_ok=True)
    args.output_frontend.write_bytes(frontend_bytes)
    print(
        f"Wrote frontend {args.output_frontend} ({len(frontend_bytes):,} bytes, {len(frontend_bytes) / 1024:.1f} KB)",
        file=sys.stderr,
    )

    print(
        f"Summary: {len(backend_codes)} countries (backend={len(backend_bytes) / 1024:.1f} KB, "
        f"frontend={len(frontend_bytes) / 1024:.1f} KB)",
        file=sys.stderr,
    )
    if skipped_10m:
        print(f"Skipped {len(skipped_10m)} 1:10m features:", file=sys.stderr)
        for item in skipped_10m:
            print(f"  - {item}", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
