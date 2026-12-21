#!/usr/bin/env python3
"""Offline H3 Res 8 Earth chunk baker for Revirra Seedhead Campaigns.

Fuses ETOPO 2022 (elevation/water), Köppen-Geiger (climate aridity/moisture), and
GHSL (pre-exodus urban density) CSV/JSON rasters — or deterministic `--synthetic`
fixtures (`sf-bay`, `tokyo-fuji`) — into parent-indexed H3 chunks sized 50-200 KB,
enforcing all sector placement guarantees from the season pack.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any

from chunk_packer import (
    DROP_EXCLUSION_KM,
    MAX_CHUNK_BYTES,
    TARGET_MIN_CHUNK_BYTES,
    coalesce_small_buckets,
    serialize_chunk,
    validate_guarantees,
    write_chunks,
)
from h3_backend import H3Backend, get_h3_backend, haversine_km
from naples_vesuvius_synth import (
    NAPLES_ANCHORS,
    NAPLES_BOUNDS,
    NAPLES_FORDS,
    build_naples_cell,
)
from sf_bay_synth import (
    SF_BAY_ANCHORS,
    SF_BAY_BOUNDS,
    SF_BAY_FORDS,
    build_base_cell,
    classify_biome,
    det_unit,
)
from tokyo_fuji_synth import (
    TOKYO_FUJI_ANCHORS,
    TOKYO_FUJI_BOUNDS,
    TOKYO_FUJI_FORDS,
    build_tokyo_cell,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PACK = REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-0-sf-bay.json"
DEFAULT_POIS = REPO_ROOT / "world-data" / "catalogue" / "poi" / "pois.json"

SYNTH_PRESETS: dict[str, dict[str, Any]] = {
    "sf-bay": {
        "sector_id": "s01-sf-bay",
        "pack": REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-0-sf-bay.json",
        "bounds": SF_BAY_BOUNDS,
        "fords": SF_BAY_FORDS,
        "anchors": SF_BAY_ANCHORS,
        "builder": build_base_cell,
        "bb_prefix": "bb_sf",
    },
    "tokyo-fuji": {
        "sector_id": "s02-tokyo-fuji",
        "pack": REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-1-tokyo-fuji.json",
        "bounds": TOKYO_FUJI_BOUNDS,
        "fords": TOKYO_FUJI_FORDS,
        "anchors": TOKYO_FUJI_ANCHORS,
        "builder": build_tokyo_cell,
        "bb_prefix": "bb_tk",
    },
    "naples-vesuvius": {
        "sector_id": "s03-naples-vesuvius",
        "pack": REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-2-naples-vesuvius.json",
        "bounds": NAPLES_BOUNDS,
        "fords": NAPLES_FORDS,
        "anchors": NAPLES_ANCHORS,
        "builder": build_naples_cell,
        "bb_prefix": "bb_np",
    },
}

__all__ = [
    "DROP_EXCLUSION_KM",
    "MAX_CHUNK_BYTES",
    "TARGET_MIN_CHUNK_BYTES",
    "bake_sector",
    "main",
    "validate_guarantees",
]


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_input_grid(csv_path: Path) -> list[dict[str, float]]:
    """Load pre-sampled ETOPO/Koppen/GHSL CSV rows: lat,lon,elevation_m,koppen_arid,ghsl_urban."""
    rows: list[dict[str, float]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            rows.append({
                "lat": float(row["lat"]),
                "lon": float(row["lon"]),
                "elevation_m": float(row["elevation_m"]),
                "koppen_arid": float(row.get("koppen_arid", "0.45")),
                "ghsl_urban": float(row.get("ghsl_urban", "0.1")),
            })
    return rows


def _nearest_cell(
    cells: dict[str, dict[str, Any]],
    target_lat: float,
    target_lon: float,
    allow_water: bool,
    occupied: set[str],
) -> str | None:
    best_id: str | None = None
    best_dist = 1e9
    for h3_id, cell in cells.items():
        if h3_id in occupied or (not allow_water and cell["is_water"]):
            continue
        dist = haversine_km(target_lat, target_lon, cell["lat"], cell["lon"])
        if dist < best_dist:
            best_dist = dist
            best_id = h3_id
    return best_id


def _apply_poi(
    cell: dict[str, Any],
    poi_type: str,
    poi_defs: dict[str, dict[str, Any]],
    seed: str,
    index: int,
    extra_id: str | None = None,
    bb_prefix: str = "bb_sf",
) -> None:
    spec = poi_defs[poi_type]
    cell["is_water"] = False
    cell["fordable_ruin"] = poi_type == "fordable_ruin"
    if poi_type == "fordable_ruin":
        cell["elevation_m"] = max(1, cell["elevation_m"])
    if poi_type == "geothermal_vent":
        cell["geothermal_index"] = max(0.82, cell["geothermal_index"])
    if poi_type == "clean_spring":
        cell["water_availability"] = max(0.86, cell["water_availability"])
    if poi_type == "refinery_slag_yard":
        cell["revival_metrics"]["soil_health"] = min(0.12, cell["revival_metrics"]["soil_health"])
    cell["biome"] = classify_biome(cell["elevation_m"], cell["urban_ruin_density"], False, poi_type)
    for mat, rng in spec.get("deposit_ranges", {}).items():
        if mat == "precision_parts":
            continue
        u = det_unit(seed, f"{cell['h3_index']}:{poi_type}:{mat}")
        val = int(round(rng["min"] + u * (rng["max"] - rng["min"])))
        cell["resources"][mat] = max(cell["resources"].get(mat, 0), val)
    poi_obj: dict[str, Any] = {
        "type": poi_type,
        "intact_cryo_core": poi_type == "bio_vault",
        "black_box_id": f"{bb_prefix}_{index:02d}" if poi_type == "black_box" else None,
    }
    if extra_id:
        poi_obj["landmark_id"] = extra_id
    cell["poi"] = poi_obj


def _assign_precision_parts(
    cells: dict[str, dict[str, Any]],
    tech_ids: list[str],
    budget_min: int,
    budget_max: int,
    seed: str,
) -> None:
    target = int(round(budget_min + det_unit(seed, "precision_parts_budget") * (budget_max - budget_min)))
    remaining = max(budget_min, min(budget_max, target))
    for idx, h3_id in enumerate(tech_ids):
        slots_left = len(tech_ids) - idx
        if remaining <= 0:
            break
        alloc = min(3, max(1, remaining - (slots_left - 1))) if slots_left > 1 else min(3, remaining)
        cells[h3_id]["resources"]["precision_parts"] = alloc
        remaining -= alloc


def _seed_pois_synthetic(
    cells: dict[str, dict[str, Any]],
    poi_defs: dict[str, dict[str, Any]],
    pack: dict[str, Any],
    seed: str,
    preset: dict[str, Any],
) -> None:
    occupied: set[str] = set()
    bb_prefix = str(preset["bb_prefix"])
    for idx, (lat, lon, landmark) in enumerate(preset["fords"], start=1):
        cid = _nearest_cell(cells, lat, lon, allow_water=True, occupied=occupied)
        if cid:
            occupied.add(cid)
            _apply_poi(cells[cid], "fordable_ruin", poi_defs, seed, idx, landmark, bb_prefix)
    tech_ids: list[str] = []
    bb_count = 0
    for idx, (lat, lon, poi_type) in enumerate(preset["anchors"], start=1):
        cid = _nearest_cell(cells, lat, lon, allow_water=False, occupied=occupied)
        if not cid:
            continue
        occupied.add(cid)
        if poi_type == "black_box":
            bb_count += 1
        _apply_poi(cells[cid], poi_type, poi_defs, seed, bb_count if poi_type == "black_box" else idx, None, bb_prefix)
        if poi_type == "tech_ruin":
            tech_ids.append(cid)
    budget = pack["placement_guarantees"]["precision_parts_budget"]
    _assign_precision_parts(cells, tech_ids, budget["min"], budget["max"], seed)


def build_sector_cells(
    backend: H3Backend,
    pack: dict[str, Any],
    poi_defs: dict[str, dict[str, Any]],
    seed: str,
    input_csv: Path | None,
    synthetic: str = "sf-bay",
) -> dict[str, dict[str, Any]]:
    """Generate or ingest H3 Res 8 cells for a sector and apply POI placements."""
    preset = SYNTH_PRESETS[synthetic]
    cell_builder = preset["builder"]
    cells: dict[str, dict[str, Any]] = {}
    if input_csv is not None:
        for row in load_input_grid(input_csv):
            cid = backend.latlng_to_cell(row["lat"], row["lon"], 8)
            if cid not in cells:
                cells[cid] = cell_builder(
                    cid, row["lat"], row["lon"], seed,
                    elev=int(round(row["elevation_m"])), urban=row["ghsl_urban"],
                    is_water=row["elevation_m"] <= 0.0, koppen_arid=row["koppen_arid"],
                )
    else:
        b = preset["bounds"]
        raw_ids = backend.grid_cells_in_bounds(b["lat_min"], b["lat_max"], b["lon_min"], b["lon_max"], 8)
        stride = max(1, len(raw_ids) // 1800)
        for cid in raw_ids[::stride]:
            lat, lon = backend.cell_to_latlng(cid)
            cells[cid] = cell_builder(cid, lat, lon, seed)
    _seed_pois_synthetic(cells, poi_defs, pack, seed, preset)
    return cells


def bake_sector(
    sector_id: str,
    out_dir: Path,
    pack_path: Path | None = None,
    pois_path: Path = DEFAULT_POIS,
    seed: str = "revirra-s01-v1",
    parent_res: int = 4,
    input_csv: Path | None = None,
    force_fallback: bool = False,
    synthetic: str = "sf-bay",
) -> dict[str, Any]:
    """Bake sector chunks to disk, verify all guarantees, and return a deterministic manifest."""
    preset = SYNTH_PRESETS[synthetic]
    pack = load_json(preset["pack"] if pack_path is None else pack_path)
    poi_defs = {p["id"]: p for p in load_json(pois_path)["pois"]}
    backend = get_h3_backend(force_fallback=force_fallback)
    cells = build_sector_cells(backend, pack, poi_defs, seed, input_csv, synthetic=synthetic)
    errors = validate_guarantees(cells, pack)
    if errors:
        raise ValueError("Placement guarantee check failed: " + "; ".join(errors))
    buckets: dict[str, list[dict[str, Any]]] = {}
    for cid, cell in cells.items():
        buckets.setdefault(backend.cell_to_parent(cid, parent_res), []).append(cell)
    sector_dir = out_dir / sector_id
    chunk_entries = write_chunks(
        sector_dir, sector_id, coalesce_small_buckets(buckets), parent_res, backend.name, seed
    )
    manifest = {
        "schema_version": "1.0.0", "sector_id": sector_id, "pack_id": pack["pack_id"],
        "seed": seed, "h3_resolution": 8, "parent_res": parent_res,
        "h3_backend": backend.name, "total_cells": len(cells),
        "chunk_count": len(chunk_entries), "chunks": chunk_entries,
    }
    (sector_dir / "manifest.json").write_bytes(serialize_chunk(manifest))
    return manifest


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Bake Revirra H3 Res 8 Earth sector chunks.")
    parser.add_argument("--sector", default=None, help="Target sector ID (defaults to preset sector_id)")
    parser.add_argument("--synthetic", choices=sorted(SYNTH_PRESETS), default="sf-bay", help="Synthetic sector fixture")
    parser.add_argument("--input-csv", type=Path, default=None, help="Optional ETOPO/Koppen/GHSL CSV grid")
    parser.add_argument("--pack", type=Path, default=None, help="Season pack JSON path (defaults to preset pack)")
    parser.add_argument("--out-dir", type=Path, default=REPO_ROOT / "world-data" / "baked", help="Output base dir")
    parser.add_argument("--seed", default=None, help="Deterministic bake seed")
    parser.add_argument("--parent-res", type=int, default=4, choices=[3, 4], help="Parent chunk H3 resolution")
    parser.add_argument("--force-fallback", action="store_true", help="Force pure-Python H3 fallback")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    sector_id = args.sector or SYNTH_PRESETS[args.synthetic]["sector_id"]
    seed = args.seed or f"revirra-{sector_id}-v1"
    manifest = bake_sector(
        sector_id=sector_id, out_dir=args.out_dir, pack_path=args.pack, seed=seed,
        parent_res=args.parent_res, input_csv=args.input_csv,
        force_fallback=args.force_fallback, synthetic=args.synthetic,
    )
    sizes = [c["bytes"] for c in manifest["chunks"]]
    print(
        f"Baked {manifest['sector_id']} ({manifest['h3_backend']}): "
        f"{manifest['total_cells']} cells across {manifest['chunk_count']} chunks "
        f"(min {min(sizes)} B, max {max(sizes)} B)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
