"""Deterministic Tokyo Bay & Mt. Fuji geography and POI placement synthesizer.

Produces ETOPO-2022-style elevation/bathymetry (Mt. Fuji, Hakone caldera, Okutama
limestone massif, Kanto coastal plain, Tokyo Bay / Sagami Bay water mask), GHSL
urban density (Tokyo, Yokohama, Kawasaki, Chiba), Tama/Arakawa/Aqua-Line bridge
piling fords, and guaranteed separated POI clusters for Sector #02 (`s02-tokyo-fuji`).
"""

from __future__ import annotations

import math
from typing import Any

from h3_backend import haversine_km
from sf_bay_synth import classify_biome, det_unit

TOKYO_FUJI_BOUNDS = {
    "lat_min": 35.18,
    "lat_max": 35.92,
    "lon_min": 138.68,
    "lon_max": 140.12,
}

TOKYO_FUJI_FORDS = [
    (35.5480, 139.7350, "tama_river_pilings"),
    (35.6510, 139.8520, "arakawa_estuary_pilings"),
    (35.4640, 139.8740, "aqua_line_pilings"),
]

TOKYO_FUJI_ANCHORS: list[tuple[float, float, str]] = [
    # Tokyo & Yokohama cleanroom / semiconductor tech ruins (precision_parts, >= 15 km from Hakone vents)
    (35.6895, 139.6917, "tech_ruin"),  # Shinjuku
    (35.6290, 139.7390, "tech_ruin"),  # Shinagawa / Osaki
    (35.4530, 139.6317, "tech_ruin"),  # Minato Mirai Yokohama
    (35.5120, 139.6180, "tech_ruin"),  # Shin-Yokohama
    (35.6730, 139.4800, "tech_ruin"),  # Fuchu tech corridor
    (35.5780, 139.5550, "tech_ruin"),  # Kohoku / Yokohama north
    (35.7295, 139.7109, "tech_ruin"),  # Ikebukuro
    # Kawasaki & Chiba petrochemical refinery slag yards (carbon_slag, >= 8 km from bio_vault)
    (35.5050, 139.7480, "refinery_slag_yard"),  # Kawasaki waterfront
    (35.4850, 139.6950, "refinery_slag_yard"),  # Tsurumi industrial
    (35.5350, 140.0680, "refinery_slag_yard"),  # Ichihara / Chiba refinery
    (35.4550, 140.0150, "refinery_slag_yard"),  # Sodegaura petrochemical
    (35.6050, 140.0950, "refinery_slag_yard"),  # Chiba port
    # Hakone-Fuji volcanic geothermal belt (>= 15 km from tech_ruin)
    (35.2430, 139.0200, "geothermal_vent"),  # Owakudani / Hakone
    (35.3350, 138.8650, "geothermal_vent"),  # Mt. Fuji eastern flank
    (35.2150, 138.9450, "geothermal_vent"),  # Ashinoko / South Hakone
    # Clean springs (Fuji foothill aquifers & Tanzawa/Chichibu)
    (35.4620, 138.8320, "clean_spring"),  # Oshino Hakkai / Fuji north
    (35.3850, 139.1550, "clean_spring"),  # Tanzawa foothills
    (35.2850, 139.2150, "clean_spring"),  # Odawara hills
    (35.7950, 139.2750, "clean_spring"),  # Ome valley
    # Okutama & Chichibu alkaline limestone ridges (>= 12 km from bio_vault)
    (35.8150, 139.0950, "alkaline_ridge"),  # Okutama karst
    (35.8750, 139.0350, "alkaline_ridge"),  # Nippara limestone
    (35.8450, 139.1850, "alkaline_ridge"),  # Hinohara / Okutama east
    (35.9020, 139.1200, "alkaline_ridge"),  # Chichibu south ridge
    # Subterranean Bio-Vaults (2-3 total; >= 12 km from alkaline & >= 8 km from refinery)
    (35.3550, 139.3550, "bio_vault"),  # Hiratsuka / Sagami inland
    (35.7850, 139.9550, "bio_vault"),  # Matsudo / northern Chiba ridge
    # Pre-Exodus Black Boxes
    (35.6620, 139.7720, "black_box"),
    (35.5880, 139.6550, "black_box"),
    (35.4150, 139.5350, "black_box"),
    (35.7450, 139.5650, "black_box"),
    (35.3050, 139.1150, "black_box"),
    (35.6950, 139.9650, "black_box"),
    # Urban slag mounds across Greater Tokyo, Yokohama, Kawasaki, Saitama, Chiba
    (35.6812, 139.7671, "urban_ruin"),  # Tokyo Marunouchi
    (35.6580, 139.7016, "urban_ruin"),  # Shibuya
    (35.7148, 139.7967, "urban_ruin"),  # Asakusa
    (35.6470, 139.7910, "urban_ruin"),  # Toyosu
    (35.5308, 139.7030, "urban_ruin"),  # Kawasaki central
    (35.4437, 139.6380, "urban_ruin"),  # Yokohama Kannai
    (35.3910, 139.5320, "urban_ruin"),  # Totsuka
    (35.3390, 139.4880, "urban_ruin"),  # Fujisawa
    (35.5490, 139.4480, "urban_ruin"),  # Machida
    (35.6660, 139.3220, "urban_ruin"),  # Hachioji
    (35.6980, 139.4140, "urban_ruin"),  # Tachikawa
    (35.7880, 139.6150, "urban_ruin"),  # Wako / Saitama south
    (35.8617, 139.6455, "urban_ruin"),  # Saitama Urawa
    (35.7750, 139.7980, "urban_ruin"),  # Adachi / Arakawa north
    (35.7020, 139.9850, "urban_ruin"),  # Funabashi
    (35.6074, 140.1065, "urban_ruin"),  # Chiba city
]


def is_tokyo_fuji_water(lat: float, lon: float) -> bool:
    """Approximate Tokyo Bay, Uraga Channel, Sagami Bay, and Tama/Arakawa estuary water mask."""
    # Tokyo Bay central basin
    if 35.24 <= lat <= 35.66:
        t = (lat - 35.24) / (35.66 - 35.24)
        west_shore = 139.69 + 0.08 * t
        east_shore = 139.84 + 0.21 * t
        if west_shore <= lon <= east_shore:
            return True
    # Sagami Bay south of Shonan coast
    if lat < 35.31 and 139.15 <= lon <= 139.58:
        return True
    # Lower Tama & Arakawa river channels near estuaries
    if 35.535 <= lat <= 35.560 and 139.68 <= lon <= 139.78:
        return True
    if 35.640 <= lat <= 35.720 and 139.840 <= lon <= 139.865:
        return True
    return False


def synthetic_tokyo_elevation(lat: float, lon: float, is_water: bool) -> int:
    """Synthetic elevation approximating Mt. Fuji (3776m), Hakone, Okutama, and Kanto Plain."""
    if is_water:
        return -25 if lat > 35.35 else -95
    fuji = 3600.0 * math.exp(-((lat - 35.3606) ** 2 / 0.012 + (lon - 138.7274) ** 2 / 0.014))
    hakone = 1220.0 * math.exp(-((lat - 35.2330) ** 2 / 0.012 + (lon - 139.0210) ** 2 / 0.014))
    tanzawa = 1350.0 * math.exp(-((lat - 35.4750) ** 2 / 0.018 + (lon - 139.1600) ** 2 / 0.020))
    okutama = 1480.0 * math.exp(-((lat - 35.8400) ** 2 / 0.030 + (lon - 139.0600) ** 2 / 0.035))
    boso = 280.0 * math.exp(-((lat - 35.2600) ** 2 / 0.025 + (lon - 140.0200) ** 2 / 0.030))
    return max(3, int(round(14.0 + fuji + hakone + tanzawa + okutama + boso)))


def synthetic_tokyo_urban(lat: float, lon: float, is_water: bool) -> float:
    """Synthetic GHSL pre-exodus megacity footprint density in [0, 1]."""
    if is_water:
        return 0.0
    centers = [
        (35.68, 139.74, 0.98, 0.025),  # Central Tokyo
        (35.46, 139.63, 0.92, 0.016),  # Yokohama / Kawasaki
        (35.61, 140.09, 0.80, 0.014),  # Chiba industrial belt
        (35.85, 139.65, 0.78, 0.018),  # Saitama
        (35.67, 139.38, 0.72, 0.012),  # Hachioji / Tachikawa
    ]
    density = 0.05
    for clat, clon, amp, var in centers:
        d2 = (lat - clat) ** 2 + (lon - clon) ** 2
        density = max(density, amp * math.exp(-d2 / var))
    return round(min(0.99, density), 3)


def _ambient_resources(water: bool, ruin: float, elev: int, jitter: float) -> dict[str, int]:
    if water:
        return {
            "scrap_steel": 0, "copper": 0, "silicon_waste": 0, "aggregate": 0,
            "carbon_slag": 0, "precision_parts": 0, "neutralizer_chem": 0,
            "fresh_water": 0, "bio_sample": 0,
        }
    return {
        "scrap_steel": int(round(ruin * (420 + 260 * jitter))),
        "copper": int(round(ruin * (40 + 50 * jitter))),
        "silicon_waste": int(round(ruin * (30 + 45 * jitter))),
        "aggregate": int(round(140 + 260 * jitter + min(400, max(0, elev) * 0.25))),
        "carbon_slag": 0,
        "precision_parts": 0,
        "neutralizer_chem": 0,
        "fresh_water": int(round(25 + 45 * jitter)),
        "bio_sample": 0,
    }


def build_tokyo_cell(
    h3_index: str,
    lat: float,
    lon: float,
    seed: str,
    elev: int | None = None,
    urban: float | None = None,
    is_water: bool | None = None,
    koppen_arid: float = 0.35,
) -> dict[str, Any]:
    """Assemble a Tokyo-Fuji cell matching docs/design/world-kernel.md §3.1."""
    water = is_tokyo_fuji_water(lat, lon) if is_water is None else is_water
    elevation = synthetic_tokyo_elevation(lat, lon, water) if elev is None else int(elev)
    ruin = synthetic_tokyo_urban(lat, lon, water) if urban is None else round(max(0.0, min(1.0, urban)), 3)
    jitter = det_unit(seed, h3_index)
    geo_dist = min(haversine_km(lat, lon, 35.243, 139.020), haversine_km(lat, lon, 35.335, 138.865))
    geo_idx = round(max(0.02, min(0.96, 0.94 * math.exp(-((geo_dist / 13.0) ** 2)))), 3)
    sunlight = round(max(0.45, min(0.84, 0.54 + 0.16 * koppen_arid + 0.08 * jitter)), 3)
    wind = round(max(0.28, min(0.94, 0.45 + min(0.32, max(0, elevation) / 3800.0) + 0.08 * jitter)), 3)
    water_avail = round(0.0 if water else max(0.12, min(0.72, 0.46 - 0.20 * koppen_arid + 0.12 * jitter)), 3)
    return {
        "h3_index": h3_index, "lat": round(lat, 5), "lon": round(lon, 5),
        "elevation_m": elevation, "biome": classify_biome(elevation, ruin, water, None),
        "is_water": water, "fordable_ruin": False,
        "sunlight_index": sunlight, "wind_index": wind,
        "geothermal_index": geo_idx, "water_availability": water_avail,
        "urban_ruin_density": ruin, "poi": None,
        "resources": _ambient_resources(water, ruin, elevation, jitter),
        "revival_metrics": {
            "soil_health": 0.0 if water else round(0.11 + 0.12 * jitter, 3),
            "biomass": 0.0, "air_purity": round(0.40 + 0.10 * jitter, 3),
        },
        "occupied_by_unit_id": None, "discovered_by": None, "discovered_at": None,
    }
