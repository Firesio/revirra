"""Deterministic Bay of Naples & Mt. Vesuvius geography and POI synthesizer.

Produces ETOPO-2022-style elevation/bathymetry (Mt. Vesuvius 1281m, Sorrento
Peninsula, Apennine limestone ridge, Campanian plain, Bay of Naples / Tyrrhenian
water mask), GHSL urban density (Naples, Pompeii, Salerno, Caserta), river/bay
fords, and guaranteed separated POI clusters for Sector #03 (`s03-naples-vesuvius`).
"""

from __future__ import annotations

import math
from typing import Any

from h3_backend import haversine_km
from sf_bay_synth import classify_biome, det_unit

NAPLES_BOUNDS = {
    "lat_min": 40.58,
    "lat_max": 41.22,
    "lon_min": 13.88,
    "lon_max": 14.82,
}

NAPLES_FORDS = [
    (41.0220, 13.9380, "volturno_estuary_pilings"),
    (40.7280, 14.4680, "sarno_delta_pilings"),
    (40.7990, 14.1650, "nisida_causeway_pilings"),
]

NAPLES_ANCHORS: list[tuple[float, float, str]] = [
    # Northern Caserta / Aversa / Maddaloni cleanroom & tech ruins (>= 15 km from Vesuvius vents)
    (41.0720, 14.3320, "tech_ruin"),  # Caserta industrial park
    (41.0380, 14.2120, "tech_ruin"),  # Aversa tech corridor
    (41.0450, 14.3850, "tech_ruin"),  # Maddaloni cleanroom
    (41.1050, 14.2450, "tech_ruin"),  # Santa Maria Capua Vetere
    (41.0150, 14.2850, "tech_ruin"),  # Marcianise semiconductor ruin
    (40.9850, 14.2050, "tech_ruin"),  # Giugliano industrial vault
    (41.0950, 14.4150, "tech_ruin"),  # Caserta east lab
    # Port of Naples East & Bagnoli / Salerno refinery slag yards (>= 8 km from bio_vault)
    (40.8420, 14.3120, "refinery_slag_yard"),  # San Giovanni a Teduccio refinery
    (40.8180, 14.1720, "refinery_slag_yard"),  # Bagnoli industrial slag
    (40.8650, 14.3350, "refinery_slag_yard"),  # Casoria petrochemical yard
    (40.6780, 14.7650, "refinery_slag_yard"),  # Salerno port industrial
    (40.7520, 14.4850, "refinery_slag_yard"),  # Torre Annunziata slag
    # Mt. Vesuvius & Campi Flegrei volcanic geothermal belt (>= 15 km from tech_ruin)
    (40.8210, 14.4260, "geothermal_vent"),  # Mt. Vesuvius crater flank
    (40.8050, 14.4550, "geothermal_vent"),  # Terzigno volcanic vent
    (40.8280, 14.1390, "geothermal_vent"),  # Solfatara / Campi Flegrei
    # Clean springs (Sarno headwaters, Apennine foothills, Sorrento karst)
    (40.8150, 14.6180, "clean_spring"),  # Sarno headwater spring
    (40.9620, 14.6450, "clean_spring"),  # Avella mountain spring
    (40.6620, 14.5350, "clean_spring"),  # Monti Lattari karst spring
    (41.1650, 14.4950, "clean_spring"),  # Matese southern spring
    # Apennine / Partenio & Monti Picentini alkaline limestone ridges (>= 12 km from bio_vault)
    (40.9450, 14.7450, "alkaline_ridge"),  # Montevergine limestone
    (40.8850, 14.7850, "alkaline_ridge"),  # Picentini carbonate ridge
    (41.0450, 14.7250, "alkaline_ridge"),  # Benevento south limestone
    (40.7850, 14.7650, "alkaline_ridge"),  # Cava limestone massif
    # Subterranean Bio-Vaults (2 total; >= 12 km from alkaline & >= 8 km from refinery)
    (41.1450, 14.0850, "bio_vault"),  # Northern Volturno basalt vault
    (40.6280, 14.3850, "bio_vault"),  # Sorrento Peninsula sea-cliff vault
    # Pre-Exodus Black Boxes
    (40.8680, 14.2520, "black_box"),
    (40.7480, 14.4980, "black_box"),
    (40.9350, 14.3750, "black_box"),
    (40.6950, 14.6350, "black_box"),
    (41.0650, 14.1250, "black_box"),
    (40.8950, 14.5250, "black_box"),
    # Urban slag mounds across Naples, Pompeii, Ercolano, Nola, Salerno, Caserta
    (40.8518, 14.2681, "urban_ruin"),  # Central Naples
    (40.8350, 14.2350, "urban_ruin"),  # Chiaia / Vomero
    (40.8950, 14.2480, "urban_ruin"),  # Secondigliano
    (40.8060, 14.3480, "urban_ruin"),  # Ercolano
    (40.7850, 14.3720, "urban_ruin"),  # Torre del Greco
    (40.7490, 14.5020, "urban_ruin"),  # Pompeii slag
    (40.7020, 14.4850, "urban_ruin"),  # Castellammare
    (40.7480, 14.6380, "urban_ruin"),  # Nocera Inferiore
    (40.9250, 14.5280, "urban_ruin"),  # Nola
    (40.9680, 14.3780, "urban_ruin"),  # Acerra
    (40.9220, 14.3050, "urban_ruin"),  # Afragola
    (40.8250, 14.1220, "urban_ruin"),  # Pozzuoli
    (41.0920, 14.0150, "urban_ruin"),  # Mondragone coast
    (41.1250, 14.1850, "urban_ruin"),  # Capua
    (40.6820, 14.7680, "urban_ruin"),  # Salerno central
    (40.9150, 14.6250, "urban_ruin"),  # Baiano corridor
]


def is_naples_water(lat: float, lon: float) -> bool:
    """Approximate Bay of Naples, Gulf of Salerno, and Tyrrhenian Sea water mask."""
    # Open Tyrrhenian Sea west of coastline (~14.03 at 40.90, curving NW toward 13.92 at 41.15)
    coast_lon = 14.08 - max(0.0, (lat - 40.82) * 0.65)
    if lon < coast_lon and lat > 40.78:
        return True
    # Bay of Naples embayment between Campi Flegrei, Vesuvius coast, and Sorrento
    if 40.64 <= lat <= 40.81:
        east_shore = 14.36 + max(0.0, (40.76 - lat) * 0.9)
        if lon < east_shore and not (40.60 <= lat <= 40.66 and 14.32 <= lon <= 14.55):
            return True
    # Gulf of Salerno south of Sorrento/Amalfi peninsula
    if lat < 40.63 and lon < 14.72:
        return True
    return False


def synthetic_naples_elevation(lat: float, lon: float, is_water: bool) -> int:
    """Synthetic elevation approximating Mt. Vesuvius (1281m), Monti Lattari, and Apennines."""
    if is_water:
        return -45 if lon > 14.10 else -120
    vesuvius = 1260.0 * math.exp(-((lat - 40.8210) ** 2 / 0.0025 + (lon - 14.4260) ** 2 / 0.0030))
    lattari = 1120.0 * math.exp(-((lat - 40.6550) ** 2 / 0.0040 + (lon - 14.5200) ** 2 / 0.0120))
    apennine = 1380.0 * math.exp(-((lat - 40.9400) ** 2 / 0.0250 + (lon - 14.7600) ** 2 / 0.0180))
    flegrei = 340.0 * math.exp(-((lat - 40.8400) ** 2 / 0.0035 + (lon - 14.1400) ** 2 / 0.0045))
    return max(3, int(round(16.0 + vesuvius + lattari + apennine + flegrei)))


def synthetic_naples_urban(lat: float, lon: float, is_water: bool) -> float:
    """Synthetic GHSL pre-exodus metropolitan density in [0, 1]."""
    if is_water:
        return 0.0
    centers = [
        (40.85, 14.27, 0.96, 0.009),  # Naples core
        (40.75, 14.49, 0.82, 0.008),  # Pompeii / Vesuvian coast
        (41.07, 14.33, 0.80, 0.010),  # Caserta / Marcianise
        (40.68, 14.76, 0.78, 0.008),  # Salerno
        (40.93, 14.52, 0.65, 0.008),  # Nola basin
    ]
    density = 0.05
    for clat, clon, amp, var in centers:
        d2 = (lat - clat) ** 2 + (lon - clon) ** 2
        density = max(density, amp * math.exp(-d2 / var))
    return round(min(0.98, density), 3)


def _ambient_resources(water: bool, ruin: float, elev: int, jitter: float) -> dict[str, int]:
    if water:
        return {
            "scrap_steel": 0, "copper": 0, "silicon_waste": 0, "aggregate": 0,
            "carbon_slag": 0, "precision_parts": 0, "neutralizer_chem": 0,
            "fresh_water": 0, "bio_sample": 0,
        }
    return {
        "scrap_steel": int(round(ruin * (390 + 250 * jitter))),
        "copper": int(round(ruin * (38 + 46 * jitter))),
        "silicon_waste": int(round(ruin * (24 + 42 * jitter))),
        "aggregate": int(round(150 + 270 * jitter + min(350, max(0, elev) * 0.35))),
        "carbon_slag": 0,
        "precision_parts": 0,
        "neutralizer_chem": 0,
        "fresh_water": int(round(22 + 38 * jitter)),
        "bio_sample": 0,
    }


def build_naples_cell(
    h3_index: str,
    lat: float,
    lon: float,
    seed: str,
    elev: int | None = None,
    urban: float | None = None,
    is_water: bool | None = None,
    koppen_arid: float = 0.50,
) -> dict[str, Any]:
    """Assemble a Naples-Vesuvius cell matching docs/design/world-kernel.md §3.1."""
    water = is_naples_water(lat, lon) if is_water is None else is_water
    elevation = synthetic_naples_elevation(lat, lon, water) if elev is None else int(elev)
    ruin = synthetic_naples_urban(lat, lon, water) if urban is None else round(max(0.0, min(1.0, urban)), 3)
    jitter = det_unit(seed, h3_index)
    geo_dist = min(haversine_km(lat, lon, 40.821, 14.426), haversine_km(lat, lon, 40.828, 14.139))
    geo_idx = round(max(0.03, min(0.96, 0.94 * math.exp(-((geo_dist / 10.0) ** 2)))), 3)
    sunlight = round(max(0.50, min(0.88, 0.60 + 0.16 * koppen_arid + 0.08 * jitter)), 3)
    wind = round(max(0.28, min(0.92, 0.44 + min(0.28, max(0, elevation) / 1800.0) + 0.08 * jitter)), 3)
    water_avail = round(0.0 if water else max(0.08, min(0.68, 0.38 - 0.20 * koppen_arid + 0.12 * jitter)), 3)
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
            "biomass": 0.0, "air_purity": round(0.41 + 0.10 * jitter, 3),
        },
        "occupied_by_unit_id": None, "discovered_by": None, "discovered_at": None,
    }
