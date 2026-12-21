#!/usr/bin/env python3
"""Offline H3 Res 8 Earth chunk baker for Revirra Seedhead Campaigns.

Fuses ETOPO 2022 (elevation/water), Köppen-Geiger (climate aridity/moisture), and
GHSL (pre-exodus urban density) CSV/JSON rasters — or a deterministic `--synthetic sf-bay`
fixture — into parent-indexed H3 chunks (`world-data/baked/<sector>/chunk-<parentH3>.json`)
sized 50-200 KB each, enforcing all sector placement guarantees from the season pack.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path
from typing import Any

from h3_backend import H3Backend, get_h3_backend, haversine_km
from sf_bay_synth import (
    SF_BAY_ANCHORS,
    SF_BAY_BOUNDS,
    SF_BAY_FORDS,
    build_base_cell,
    classify_biome,
    det_unit,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PACK = REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-0-sf-bay.json"
DEFAULT_POIS = REPO_ROOT / "world-data" / "catalogue" / "poi" / "pois.json"
MAX_CHUNK_BYTES = 200 * 1000
TARGET_MIN_CHUNK_BYTES = 50 * 1000
DROP_EXCLUSION_KM = 6.0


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
        "black_box_id": f"bb_sf_{index:02d}" if poi_type == "black_box" else None,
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
    target = max(budget_min, min(budget_max, target))
    remaining = target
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
) -> None:
    occupied: set[str] = set()
    for idx, (lat, lon, landmark) in enumerate(SF_BAY_FORDS, start=1):
        cid = _nearest_cell(cells, lat, lon, allow_water=True, occupied=occupied)
        if cid:
            occupied.add(cid)
            _apply_poi(cells[cid], "fordable_ruin", poi_defs, seed, idx, landmark)
    tech_ids: list[str] = []
    bb_count = 0
    for idx, (lat, lon, poi_type) in enumerate(SF_BAY_ANCHORS, start=1):
        cid = _nearest_cell(cells, lat, lon, allow_water=False, occupied=occupied)
        if not cid:
            continue
        occupied.add(cid)
        if poi_type == "black_box":
            bb_count += 1
        _apply_poi(cells[cid], poi_type, poi_defs, seed, bb_count if poi_type == "black_box" else idx)
        if poi_type == "tech_ruin":
            tech_ids.append(cid)
    budget = pack["placement_guarantees"]["precision_parts_budget"]
    _assign_precision_parts(cells, tech_ids, budget["min"], budget["max"], seed)


def _check_poi_counts_and_sep(
    by_poi: dict[str, list[dict[str, Any]]], g: dict[str, Any]
) -> list[str]:
    errors: list[str] = []
    for poi_type, minimum in g["poi_minimums"].items():
        actual = len(by_poi.get(poi_type, []))
        if actual < minimum:
            errors.append(f"POI {poi_type}: {actual} < minimum {minimum}")
    for poi_type, maximum in g.get("poi_maximums", {}).items():
        actual = len(by_poi.get(poi_type, []))
        if actual > maximum:
            errors.append(f"POI {poi_type}: {actual} > maximum {maximum}")
    for rule in g.get("separation_rules", []):
        for a in by_poi.get(rule["poi_a"], []):
            for b in by_poi.get(rule["poi_b"], []):
                dist = haversine_km(a["lat"], a["lon"], b["lat"], b["lon"])
                if dist < rule["min_distance_km"]:
                    errors.append(
                        f"{rule['poi_a']} too close to {rule['poi_b']}: {dist:.1f}km < {rule['min_distance_km']}km"
                    )
    return errors


def validate_guarantees(cells: dict[str, dict[str, Any]], pack: dict[str, Any]) -> list[str]:
    """Verify placement guarantees, separation rules, parts budget, and drop-zone non-self-sufficiency."""
    g = pack["placement_guarantees"]
    by_poi: dict[str, list[dict[str, Any]]] = {}
    totals: dict[str, int] = {}
    for cell in cells.values():
        if cell.get("poi"):
            by_poi.setdefault(cell["poi"]["type"], []).append(cell)
        for mat, qty in cell["resources"].items():
            totals[mat] = totals.get(mat, 0) + int(qty)
    errors = _check_poi_counts_and_sep(by_poi, g)
    parts = totals.get("precision_parts", 0)
    b_min, b_max = g["precision_parts_budget"]["min"], g["precision_parts_budget"]["max"]
    if not (b_min <= parts <= b_max):
        errors.append(f"precision_parts total {parts} outside [{b_min}, {b_max}]")
    for mat in g["guaranteed_materials"]:
        if totals.get(mat, 0) <= 0:
            errors.append(f"guaranteed material missing: {mat}")
    center = pack["geography"]["landing_corridor_center"]
    nearby_special = {
        cell["poi"]["type"]
        for cell in cells.values()
        if cell.get("poi")
        and cell["poi"]["type"] in {"geothermal_vent", "alkaline_ridge", "bio_vault"}
        and haversine_km(center["lat"], center["lon"], cell["lat"], cell["lon"]) < DROP_EXCLUSION_KM
    }
    if nearby_special:
        errors.append(f"drop corridor self-sufficient: {sorted(nearby_special)} within {DROP_EXCLUSION_KM}km")
    return errors


def _serialize_chunk(payload: dict[str, Any]) -> bytes:
    return (json.dumps(payload, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


def _split_for_size_cap(
    sector_id: str,
    parent_h3: str,
    parent_res: int,
    backend_name: str,
    seed: str,
    cell_list: list[dict[str, Any]],
) -> list[tuple[str, bytes]]:
    """Split oversized parent buckets deterministically so every chunk stays <= MAX_CHUNK_BYTES."""
    cell_list = sorted(cell_list, key=lambda c: c["h3_index"])
    base = {
        "schema_version": "1.0.0", "sector_id": sector_id, "parent_h3": parent_h3,
        "parent_res": parent_res, "h3_resolution": 8, "h3_backend": backend_name, "seed": seed,
    }
    raw = _serialize_chunk({**base, "cell_count": len(cell_list), "cells": cell_list})
    if len(raw) <= MAX_CHUNK_BYTES:
        return [(f"chunk-{parent_h3}.json", raw)]
    parts = max(2, (len(raw) + MAX_CHUNK_BYTES - 1) // MAX_CHUNK_BYTES)
    while True:
        step = (len(cell_list) + parts - 1) // parts
        out: list[tuple[str, bytes]] = []
        for idx in range(parts):
            sub = cell_list[idx * step : (idx + 1) * step]
            if sub:
                raw_sub = _serialize_chunk({**base, "shard": idx, "cell_count": len(sub), "cells": sub})
                out.append((f"chunk-{parent_h3}-p{idx}.json", raw_sub))
        if all(len(b) <= MAX_CHUNK_BYTES for _, b in out):
            return out
        parts += 1


def _coalesce_small_buckets(
    buckets: dict[str, list[dict[str, Any]]],
    target_min_cells: int = 125,
    target_max_cells: int = 330,
) -> dict[str, list[dict[str, Any]]]:
    """Merge sparse edge parent buckets into adjacent keys so chunk sizes sit cleanly in 50-200 KB."""
    merged: dict[str, list[dict[str, Any]]] = {}
    cur_key: str | None = None
    cur_cells: list[dict[str, Any]] = []
    for key, cells in sorted(buckets.items()):
        if cur_key is None:
            cur_key, cur_cells = key, list(cells)
        elif len(cur_cells) < target_min_cells or (
            len(cells) < target_min_cells and len(cur_cells) + len(cells) <= target_max_cells
        ):
            cur_cells.extend(cells)
        else:
            merged[cur_key] = cur_cells
            cur_key, cur_cells = key, list(cells)
    if cur_key is not None:
        if len(cur_cells) < target_min_cells and merged:
            last_key = list(merged.keys())[-1]
            merged[last_key].extend(cur_cells)
        else:
            merged[cur_key] = cur_cells
    return merged


def build_sector_cells(
    backend: H3Backend,
    pack: dict[str, Any],
    poi_defs: dict[str, dict[str, Any]],
    seed: str,
    input_csv: Path | None,
) -> dict[str, dict[str, Any]]:
    """Generate or ingest H3 Res 8 cells for a sector and apply POI placements."""
    cells: dict[str, dict[str, Any]] = {}
    if input_csv is not None:
        for row in load_input_grid(input_csv):
            cid = backend.latlng_to_cell(row["lat"], row["lon"], 8)
            if cid in cells:
                continue
            water = row["elevation_m"] <= 0.0
            cells[cid] = build_base_cell(
                cid, row["lat"], row["lon"], seed,
                elev=int(round(row["elevation_m"])),
                urban=row["ghsl_urban"],
                is_water=water,
                koppen_arid=row["koppen_arid"],
            )
    else:
        b = SF_BAY_BOUNDS
        # Sample every 3rd step (~2.4 km corridor resolution) in synthetic mode for compact 50-200 KB chunks
        raw_ids = backend.grid_cells_in_bounds(b["lat_min"], b["lat_max"], b["lon_min"], b["lon_max"], 8)
        stride = max(1, len(raw_ids) // 1800)
        for cid in raw_ids[::stride]:
            lat, lon = backend.cell_to_latlng(cid)
            cells[cid] = build_base_cell(cid, lat, lon, seed)
    _seed_pois_synthetic(cells, poi_defs, pack, seed)
    return cells


def _write_chunks(
    sector_dir: Path,
    sector_id: str,
    buckets: dict[str, list[dict[str, Any]]],
    parent_res: int,
    backend_name: str,
    seed: str,
) -> list[dict[str, Any]]:
    sector_dir.mkdir(parents=True, exist_ok=True)
    for old in sector_dir.glob("chunk-*.json"):
        old.unlink()
    chunk_entries: list[dict[str, Any]] = []
    for parent_h3 in sorted(buckets):
        for fname, raw in _split_for_size_cap(sector_id, parent_h3, parent_res, backend_name, seed, buckets[parent_h3]):
            (sector_dir / fname).write_bytes(raw)
            chunk_entries.append({"file": fname, "parent_h3": parent_h3, "bytes": len(raw)})
    return chunk_entries


def bake_sector(
    sector_id: str,
    out_dir: Path,
    pack_path: Path = DEFAULT_PACK,
    pois_path: Path = DEFAULT_POIS,
    seed: str = "revirra-s01-v1",
    parent_res: int = 4,
    input_csv: Path | None = None,
    force_fallback: bool = False,
) -> dict[str, Any]:
    """Bake sector chunks to disk, verify all guarantees, and return a deterministic manifest."""
    pack = load_json(pack_path)
    poi_defs = {p["id"]: p for p in load_json(pois_path)["pois"]}
    backend = get_h3_backend(force_fallback=force_fallback)
    cells = build_sector_cells(backend, pack, poi_defs, seed, input_csv)
    errors = validate_guarantees(cells, pack)
    if errors:
        raise ValueError("Placement guarantee check failed: " + "; ".join(errors))
    buckets: dict[str, list[dict[str, Any]]] = {}
    for cid, cell in cells.items():
        buckets.setdefault(backend.cell_to_parent(cid, parent_res), []).append(cell)
    sector_dir = out_dir / sector_id
    chunk_entries = _write_chunks(
        sector_dir, sector_id, _coalesce_small_buckets(buckets), parent_res, backend.name, seed
    )
    manifest = {
        "schema_version": "1.0.0", "sector_id": sector_id, "pack_id": pack["pack_id"],
        "seed": seed, "h3_resolution": 8, "parent_res": parent_res,
        "h3_backend": backend.name, "total_cells": len(cells),
        "chunk_count": len(chunk_entries), "chunks": chunk_entries,
    }
    (sector_dir / "manifest.json").write_bytes(_serialize_chunk(manifest))
    return manifest


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Bake Revirra H3 Res 8 Earth sector chunks.")
    parser.add_argument("--sector", default="s01-sf-bay", help="Target sector ID (default: s01-sf-bay)")
    parser.add_argument("--synthetic", choices=["sf-bay"], default="sf-bay", help="Synthetic sector fixture")
    parser.add_argument("--input-csv", type=Path, default=None, help="Optional ETOPO/Koppen/GHSL CSV grid")
    parser.add_argument("--pack", type=Path, default=DEFAULT_PACK, help="Season pack JSON path")
    parser.add_argument("--out-dir", type=Path, default=REPO_ROOT / "world-data" / "baked", help="Output base dir")
    parser.add_argument("--seed", default="revirra-s01-v1", help="Deterministic bake seed")
    parser.add_argument("--parent-res", type=int, default=4, choices=[3, 4], help="Parent chunk H3 resolution")
    parser.add_argument("--force-fallback", action="store_true", help="Force pure-Python H3 fallback")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    manifest = bake_sector(
        sector_id=args.sector,
        out_dir=args.out_dir,
        pack_path=args.pack,
        seed=args.seed,
        parent_res=args.parent_res,
        input_csv=args.input_csv,
        force_fallback=args.force_fallback,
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
