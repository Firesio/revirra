"""Deterministic SF Bay & Silicon Valley geography and POI placement synthesizer.

Produces realistic ETOPO-2022-style elevation/bathymetry, Köppen-Geiger climate
indices, GHSL urban/industrial ruin density, and guaranteed separated POI clusters
for Sector #01 (`s01-sf-bay`) without external network downloads.
"""

from __future__ import annotations

import hashlib
import math
from typing import Any

from h3_backend import haversine_km

SF_BAY_BOUNDS = {
    "lat_min": 37.36,
    "lat_max": 38.80,
    "lon_min": -122.56,
    "lon_max": -121.84,
}

# Fixed geographic anchors (lat, lon, poi_type, id_hint) representing real SF Bay corridors
SF_BAY_FORDS = [
    (37.8199, -122.4783, "golden_gate_pilings"),
    (37.7983, -122.3778, "bay_bridge_pilings"),
    (37.5850, -122.2517, "san_mateo_pilings"),
]

SF_BAY_ANCHORS: list[tuple[float, float, str]] = [
    # South Bay / Silicon Valley tech & cleanroom ruins (precision_parts, silicon_waste)
    (37.4220, -122.0840, "tech_ruin"),
    (37.3861, -122.0539, "tech_ruin"),
    (37.3705, -121.9700, "tech_ruin"),
    (37.4419, -122.1430, "tech_ruin"),
    (37.4848, -122.1484, "tech_ruin"),
    (37.5290, -122.2660, "tech_ruin"),
    (37.7790, -122.4010, "tech_ruin"),
    # East Bay petrochemical refinery slag yards (carbon_slag)
    (37.9358, -122.3880, "refinery_slag_yard"),
    (38.0190, -122.2680, "refinery_slag_yard"),
    (38.0460, -122.2120, "refinery_slag_yard"),
    (38.0270, -122.1180, "refinery_slag_yard"),
    (37.8050, -122.2950, "refinery_slag_yard"),
    # Northern Geysers geothermal belt (>= 15 km from tech_ruin)
    (38.7780, -122.7550, "geothermal_vent"),
    (38.7820, -122.4950, "geothermal_vent"),
    (38.5840, -122.5210, "geothermal_vent"),
    # Clean springs (north hills, Santa Cruz mtns, East Bay hills)
    (38.4900, -122.4400, "clean_spring"),
    (37.9100, -122.5750, "clean_spring"),
    (37.5600, -122.4200, "clean_spring"),
    (37.8650, -122.2150, "clean_spring"),
    # Southeastern Diablo / Coast Range alkaline ridges (>= 12 km from bio_vault)
    (37.5650, -121.8650, "alkaline_ridge"),
    (37.6850, -121.8750, "alkaline_ridge"),
    (37.4750, -121.8550, "alkaline_ridge"),
    (37.8820, -121.9150, "alkaline_ridge"),
    # Subterranean Bio-Vaults (2-3 total; separated >= 12 km from alkaline & >= 8 km from refinery)
    (37.6520, -122.4350, "bio_vault"),
    (38.2350, -122.4650, "bio_vault"),
    # Pre-Exodus Black Boxes (coordinates/intel nodes)
    (37.7680, -122.4320, "black_box"),
    (37.7120, -122.3920, "black_box"),
    (37.8480, -122.2650, "black_box"),
    (37.6120, -122.3750, "black_box"),
    (37.4600, -122.2100, "black_box"),
    (38.1200, -122.4900, "black_box"),
    # Urban slag mounds across SF, Oakland, San Jose, Peninsula, Marin
    (37.7850, -122.4180, "urban_ruin"),
    (37.7520, -122.4470, "urban_ruin"),
    (37.7980, -122.4520, "urban_ruin"),
    (37.8040, -122.2710, "urban_ruin"),
    (37.8710, -122.2730, "urban_ruin"),
    (37.7240, -122.1560, "urban_ruin"),
    (37.6680, -122.0810, "urban_ruin"),
    (37.5480, -121.9880, "urban_ruin"),
    (37.3920, -121.9300, "urban_ruin"),
    (37.4850, -122.2360, "urban_ruin"),
    (37.5630, -122.3250, "urban_ruin"),
    (37.6540, -122.4070, "urban_ruin"),
    (37.9730, -122.5310, "urban_ruin"),
    (38.1040, -122.2560, "urban_ruin"),
    (37.9780, -122.0310, "urban_ruin"),
    (38.2490, -122.0400, "urban_ruin"),
]


def det_unit(seed: str, key: str) -> float:
    """Deterministic float in [0.0, 1.0) from SHA-256(seed:key)."""
    digest = hashlib.sha256(f"{seed}:{key}".encode("utf-8")).digest()
    return int.from_bytes(digest[:8], "big") / float(1 << 64)


def is_sf_bay_water(lat: float, lon: float) -> bool:
    """Approximate Pacific Ocean, Golden Gate, San Francisco Bay, and San Pablo Bay water mask."""
    # Open Pacific coast west of peninsula / Marin shoreline
    coast_lon = -122.515 - max(0.0, (lat - 37.82) * 0.25) + max(0.0, (37.72 - lat) * 0.14)
    if lon < coast_lon:
        return True
    # Golden Gate strait
    if 37.805 <= lat <= 37.835 and -122.52 <= lon <= -122.44:
        return True
    # Central & South San Francisco Bay basin
    if 37.45 <= lat <= 37.96:
        t = (lat - 37.45) / (37.96 - 37.45)
        west_shore = -122.06 - 0.35 * t
        east_shore = -121.98 - 0.34 * t
        if west_shore <= lon <= east_shore:
            return True
    # San Pablo Bay & Carquinez Strait
    if 37.96 < lat <= 38.14 and -122.46 <= lon <= -122.14:
        return True
    return False


def synthetic_etopo_elevation(lat: float, lon: float, is_water: bool) -> int:
    """Synthetic elevation in meters approximating coastal plains and Coast Ranges."""
    if is_water:
        return -18 if lon > -122.49 else -65
    # Diablo Range (east), Marin/Mayacamas (north), Santa Cruz Mtns (southwest)
    diablo = 520.0 * math.exp(-((lon + 121.86) ** 2 / 0.015 + (lat - 37.82) ** 2 / 0.14))
    mayacamas = 640.0 * math.exp(-((lat - 38.68) ** 2 / 0.05 + (lon + 122.50) ** 2 / 0.06))
    santa_cruz = 420.0 * math.exp(-((lat - 37.44) ** 2 / 0.03 + (lon + 122.28) ** 2 / 0.02))
    marin = 310.0 * math.exp(-((lat - 37.92) ** 2 / 0.015 + (lon + 122.54) ** 2 / 0.015))
    return max(2, int(round(12.0 + diablo + mayacamas + santa_cruz + marin)))


def synthetic_ghsl_urban(lat: float, lon: float, is_water: bool) -> float:
    """Synthetic GHSL pre-exodus urban footprint density in [0, 1]."""
    if is_water:
        return 0.0
    centers = [
        (37.78, -122.41, 0.95, 0.008),  # SF Soma/Downtown
        (37.80, -122.27, 0.90, 0.012),  # Oakland / Berkeley
        (37.40, -122.02, 0.88, 0.018),  # Silicon Valley / San Jose
        (37.55, -122.29, 0.72, 0.012),  # Peninsula
        (37.98, -122.34, 0.70, 0.010),  # Richmond / East Bay industrial
    ]
    density = 0.04
    for clat, clon, amp, var in centers:
        d2 = (lat - clat) ** 2 + (lon - clon) ** 2
        density = max(density, amp * math.exp(-d2 / var))
    return round(min(0.98, density), 3)


def classify_biome(elev: int, urban: float, is_water: bool, poi_type: str | None) -> str:
    """Map physical traits to a canonical Revirra 2427 biome string."""
    if is_water:
        return "acid_bay_channel"
    if poi_type == "refinery_slag_yard":
        return "petrochemical_slag"
    if poi_type == "alkaline_ridge":
        return "alkaline_serpentine_ridge"
    if poi_type == "geothermal_vent":
        return "geothermal_badlands"
    if urban >= 0.55:
        return "coastal_urban_slag"
    if elev >= 260:
        return "scoured_ridge_hardpan"
    return "sulfate_coastal_hardpan"


def build_base_cell(
    h3_index: str,
    lat: float,
    lon: float,
    seed: str,
    elev: int | None = None,
    urban: float | None = None,
    is_water: bool | None = None,
    koppen_arid: float = 0.45,
) -> dict[str, Any]:
    """Assemble a baseline cell matching docs/design/world-kernel.md §3.1."""
    water = is_sf_bay_water(lat, lon) if is_water is None else is_water
    elevation = synthetic_etopo_elevation(lat, lon, water) if elev is None else int(elev)
    ruin = synthetic_ghsl_urban(lat, lon, water) if urban is None else round(max(0.0, min(1.0, urban)), 3)
    jitter = det_unit(seed, h3_index)
    geo_dist = min(haversine_km(lat, lon, 38.78, -122.50), haversine_km(lat, lon, 38.58, -122.52))
    geo_idx = round(max(0.02, min(0.95, 0.92 * math.exp(-((geo_dist / 12.0) ** 2)))), 3)
    sunlight = round(max(0.45, min(0.85, 0.56 + 0.18 * koppen_arid + 0.08 * jitter)), 3)
    wind = round(max(0.25, min(0.92, 0.48 + (0.22 if lon < -122.35 else 0.08) + min(0.18, max(0, elevation) / 2500.0))), 3)
    water_avail = round(0.0 if water else max(0.08, min(0.65, 0.40 - 0.25 * koppen_arid + 0.12 * jitter)), 3)
    return {
        "h3_index": h3_index, "lat": round(lat, 5), "lon": round(lon, 5),
        "elevation_m": elevation, "biome": classify_biome(elevation, ruin, water, None),
        "is_water": water, "fordable_ruin": False,
        "sunlight_index": sunlight, "wind_index": wind,
        "geothermal_index": geo_idx, "water_availability": water_avail,
        "urban_ruin_density": ruin, "poi": None,
        "resources": _baseline_resources(water, ruin, elevation, jitter),
        "revival_metrics": {
            "soil_health": 0.0 if water else round(0.10 + 0.12 * jitter, 3),
            "biomass": 0.0, "air_purity": round(0.42 + 0.10 * jitter, 3),
        },
        "occupied_by_unit_id": None, "discovered_by": None, "discovered_at": None,
    }


def _baseline_resources(water: bool, ruin: float, elev: int, jitter: float) -> dict[str, int]:
    """Compute ambient non-POI cell mineral deposits."""
    if water:
        return {
            "scrap_steel": 0, "copper": 0, "silicon_waste": 0, "aggregate": 0,
            "carbon_slag": 0, "precision_parts": 0, "neutralizer_chem": 0,
            "fresh_water": 0, "bio_sample": 0,
        }
    return {
        "scrap_steel": int(round(ruin * (380 + 240 * jitter))),
        "copper": int(round(ruin * (35 + 45 * jitter))),
        "silicon_waste": int(round(ruin * (25 + 40 * jitter))),
        "aggregate": int(round(120 + 260 * jitter + max(0, elev) * 0.4)),
        "carbon_slag": 0,
        "precision_parts": 0,
        "neutralizer_chem": 0,
        "fresh_water": int(round(20 + 40 * jitter)),
        "bio_sample": 0,
    }
