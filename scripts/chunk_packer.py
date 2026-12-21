"""Chunk serialization, coalescing, size-cap splitting, and placement-guarantee checks."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from h3_backend import haversine_km

MAX_CHUNK_BYTES = 200 * 1000
TARGET_MIN_CHUNK_BYTES = 50 * 1000
DROP_EXCLUSION_KM = 6.0


def serialize_chunk(payload: dict[str, Any]) -> bytes:
    return (json.dumps(payload, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8")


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


def split_for_size_cap(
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
    raw = serialize_chunk({**base, "cell_count": len(cell_list), "cells": cell_list})
    if len(raw) <= MAX_CHUNK_BYTES:
        return [(f"chunk-{parent_h3}.json", raw)]
    parts = max(2, (len(raw) + MAX_CHUNK_BYTES - 1) // MAX_CHUNK_BYTES)
    while True:
        step = (len(cell_list) + parts - 1) // parts
        out: list[tuple[str, bytes]] = []
        for idx in range(parts):
            sub = cell_list[idx * step : (idx + 1) * step]
            if sub:
                raw_sub = serialize_chunk({**base, "shard": idx, "cell_count": len(sub), "cells": sub})
                out.append((f"chunk-{parent_h3}-p{idx}.json", raw_sub))
        if all(len(b) <= MAX_CHUNK_BYTES for _, b in out):
            return out
        parts += 1


def coalesce_small_buckets(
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


def write_chunks(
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
        for fname, raw in split_for_size_cap(sector_id, parent_h3, parent_res, backend_name, seed, buckets[parent_h3]):
            (sector_dir / fname).write_bytes(raw)
            chunk_entries.append({"file": fname, "parent_h3": parent_h3, "bytes": len(raw)})
    return chunk_entries
