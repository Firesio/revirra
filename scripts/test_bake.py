"""Stdlib-only unittest suite for scripts/bake-earth-chunks.py."""

from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPTS_DIR.parent
PACK_PATH = REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-0-sf-bay.json"
TOKYO_PACK_PATH = REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-1-tokyo-fuji.json"
NAPLES_PACK_PATH = REPO_ROOT / "world-data" / "catalogue" / "packs" / "season-2-naples-vesuvius.json"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))


def load_baker_module() -> Any:
    spec = importlib.util.spec_from_file_location("bake_earth_chunks", SCRIPTS_DIR / "bake-earth-chunks.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


BAKER = load_baker_module()
REQUIRED_CELL_KEYS = {
    "h3_index", "lat", "lon", "elevation_m", "biome", "is_water", "fordable_ruin",
    "sunlight_index", "wind_index", "geothermal_index", "water_availability",
    "urban_ruin_density", "poi", "resources", "revival_metrics",
    "occupied_by_unit_id", "discovered_by", "discovered_at",
}
REQUIRED_MATERIALS = {
    "scrap_steel", "copper", "silicon_waste", "aggregate", "carbon_slag",
    "precision_parts", "neutralizer_chem", "fresh_water", "bio_sample",
}


class BakeEarthChunksTests(unittest.TestCase):
    """Verify determinism, schema compliance, chunk sizing, and placement guarantees."""

    def test_determinism_identical_bytes(self) -> None:
        with tempfile.TemporaryDirectory() as d1, tempfile.TemporaryDirectory() as d2:
            m1 = BAKER.bake_sector("s01-sf-bay", Path(d1), seed="det-seed-1", force_fallback=True)
            m2 = BAKER.bake_sector("s01-sf-bay", Path(d2), seed="det-seed-1", force_fallback=True)
            self.assertEqual(m1, m2)
            files1 = sorted((Path(d1) / "s01-sf-bay").glob("*.json"))
            files2 = sorted((Path(d2) / "s01-sf-bay").glob("*.json"))
            self.assertEqual([f.name for f in files1], [f.name for f in files2])
            for f1, f2 in zip(files1, files2):
                self.assertEqual(f1.read_bytes(), f2.read_bytes())

    def test_chunk_size_and_schema(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            manifest = BAKER.bake_sector("s01-sf-bay", Path(tmp), seed="schema-seed", force_fallback=True)
            self.assertGreaterEqual(manifest["chunk_count"], 2)
            all_cells: dict[str, dict[str, Any]] = {}
            for entry in manifest["chunks"]:
                chunk_path = Path(tmp) / "s01-sf-bay" / entry["file"]
                raw = chunk_path.read_bytes()
                self.assertEqual(len(raw), entry["bytes"])
                self.assertGreaterEqual(len(raw), BAKER.TARGET_MIN_CHUNK_BYTES)
                self.assertLessEqual(len(raw), BAKER.MAX_CHUNK_BYTES)
                chunk = json.loads(raw.decode("utf-8"))
                self.assertEqual(chunk["sector_id"], "s01-sf-bay")
                self.assertEqual(chunk["h3_resolution"], 8)
                self.assertEqual(chunk["cell_count"], len(chunk["cells"]))
                for cell in chunk["cells"]:
                    self.assertEqual(set(cell.keys()), REQUIRED_CELL_KEYS)
                    self.assertEqual(set(cell["resources"].keys()), REQUIRED_MATERIALS)
                    self.assertEqual(set(cell["revival_metrics"].keys()), {"soil_health", "biomass", "air_purity"})
                    self.assertEqual(len(cell["h3_index"]), 15)
                    all_cells[cell["h3_index"]] = cell
            self.assertEqual(len(all_cells), manifest["total_cells"])

    def test_sector_placement_guarantees_and_landmarks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            manifest = BAKER.bake_sector("s01-sf-bay", Path(tmp), seed="guar-seed", force_fallback=True)
            all_cells: dict[str, dict[str, Any]] = {}
            for entry in manifest["chunks"]:
                chunk = json.loads((Path(tmp) / "s01-sf-bay" / entry["file"]).read_text("utf-8"))
                for cell in chunk["cells"]:
                    all_cells[cell["h3_index"]] = cell
            pack = json.loads(PACK_PATH.read_text("utf-8"))
            self.assertEqual(BAKER.validate_guarantees(all_cells, pack), [])
            fords = [c for c in all_cells.values() if c["fordable_ruin"]]
            self.assertEqual(len(fords), 3)
            water_cells = [c for c in all_cells.values() if c["is_water"]]
            self.assertGreater(len(water_cells), 50)
            vaults = [c for c in all_cells.values() if c["poi"] and c["poi"]["type"] == "bio_vault"]
            self.assertTrue(2 <= len(vaults) <= 3)
            self.assertTrue(all(v["poi"]["intact_cryo_core"] for v in vaults))

    def test_guarantee_validator_catches_violations(self) -> None:
        pack = json.loads(PACK_PATH.read_text("utf-8"))
        empty_errors = BAKER.validate_guarantees({}, pack)
        self.assertGreater(len(empty_errors), 5)

    def test_csv_ingestion_path(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "sample_etopo_ghsl.csv"
            lines = ["lat,lon,elevation_m,koppen_arid,ghsl_urban"]
            # Dense 25x25 synthetic CSV spanning SF Bay bounds
            for i in range(25):
                lat = 37.36 + i * (38.80 - 37.36) / 24.0
                for j in range(25):
                    lon = -122.56 + j * (-121.84 - (-122.56)) / 24.0
                    elev = -15.0 if (37.6 <= lat <= 37.9 and -122.35 <= lon <= -122.2) else 45.0
                    lines.append(f"{lat:.5f},{lon:.5f},{elev:.1f},0.48,0.35")
            csv_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
            out_dir = Path(tmp) / "out"
            manifest = BAKER.bake_sector(
                "s01-sf-bay", out_dir, seed="csv-seed", input_csv=csv_path, force_fallback=True
            )
            self.assertGreater(manifest["total_cells"], 400)
            self.assertTrue((out_dir / "s01-sf-bay" / "manifest.json").exists())

    def test_cli_entrypoint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc = BAKER.main(["--sector", "s01-sf-bay", "--synthetic", "sf-bay", "--out-dir", tmp, "--force-fallback"])
            self.assertEqual(rc, 0)
            self.assertTrue((Path(tmp) / "s01-sf-bay" / "manifest.json").exists())

    def test_native_or_auto_backend_size_bounds(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            manifest = BAKER.bake_sector("s01-sf-bay", Path(tmp), seed="auto-seed", force_fallback=False)
            for entry in manifest["chunks"]:
                self.assertGreaterEqual(entry["bytes"], BAKER.TARGET_MIN_CHUNK_BYTES)
                self.assertLessEqual(entry["bytes"], BAKER.MAX_CHUNK_BYTES)

    def test_tokyo_fuji_determinism_schema_size_and_guarantees(self) -> None:
        with tempfile.TemporaryDirectory() as d1, tempfile.TemporaryDirectory() as d2:
            m1 = BAKER.bake_sector(
                "s02-tokyo-fuji", Path(d1), seed="tokyo-det", force_fallback=True, synthetic="tokyo-fuji"
            )
            m2 = BAKER.bake_sector(
                "s02-tokyo-fuji", Path(d2), seed="tokyo-det", force_fallback=True, synthetic="tokyo-fuji"
            )
            self.assertEqual(m1, m2)
            all_cells: dict[str, dict[str, Any]] = {}
            for entry in m1["chunks"]:
                raw1 = (Path(d1) / "s02-tokyo-fuji" / entry["file"]).read_bytes()
                raw2 = (Path(d2) / "s02-tokyo-fuji" / entry["file"]).read_bytes()
                self.assertEqual(raw1, raw2)
                self.assertGreaterEqual(len(raw1), BAKER.TARGET_MIN_CHUNK_BYTES)
                self.assertLessEqual(len(raw1), BAKER.MAX_CHUNK_BYTES)
                chunk = json.loads(raw1.decode("utf-8"))
                self.assertEqual(chunk["sector_id"], "s02-tokyo-fuji")
                for cell in chunk["cells"]:
                    self.assertEqual(set(cell.keys()), REQUIRED_CELL_KEYS)
                    self.assertEqual(set(cell["resources"].keys()), REQUIRED_MATERIALS)
                    all_cells[cell["h3_index"]] = cell
            pack = json.loads(TOKYO_PACK_PATH.read_text("utf-8"))
            self.assertEqual(BAKER.validate_guarantees(all_cells, pack), [])
            fords = [c for c in all_cells.values() if c["fordable_ruin"]]
            self.assertEqual(len(fords), 3)
            self.assertGreater(max(c["elevation_m"] for c in all_cells.values()), 2500)

    def test_tokyo_fuji_cli_entrypoint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc = BAKER.main(["--synthetic", "tokyo-fuji", "--out-dir", tmp, "--force-fallback"])
            self.assertEqual(rc, 0)
            self.assertTrue((Path(tmp) / "s02-tokyo-fuji" / "manifest.json").exists())

    def test_naples_vesuvius_determinism_schema_size_and_guarantees(self) -> None:
        with tempfile.TemporaryDirectory() as d1, tempfile.TemporaryDirectory() as d2:
            m1 = BAKER.bake_sector(
                "s03-naples-vesuvius", Path(d1), seed="naples-det", force_fallback=True, synthetic="naples-vesuvius"
            )
            m2 = BAKER.bake_sector(
                "s03-naples-vesuvius", Path(d2), seed="naples-det", force_fallback=True, synthetic="naples-vesuvius"
            )
            self.assertEqual(m1, m2)
            all_cells: dict[str, dict[str, Any]] = {}
            for entry in m1["chunks"]:
                raw1 = (Path(d1) / "s03-naples-vesuvius" / entry["file"]).read_bytes()
                raw2 = (Path(d2) / "s03-naples-vesuvius" / entry["file"]).read_bytes()
                self.assertEqual(raw1, raw2)
                self.assertGreaterEqual(len(raw1), BAKER.TARGET_MIN_CHUNK_BYTES)
                self.assertLessEqual(len(raw1), BAKER.MAX_CHUNK_BYTES)
                chunk = json.loads(raw1.decode("utf-8"))
                self.assertEqual(chunk["sector_id"], "s03-naples-vesuvius")
                for cell in chunk["cells"]:
                    self.assertEqual(set(cell.keys()), REQUIRED_CELL_KEYS)
                    self.assertEqual(set(cell["resources"].keys()), REQUIRED_MATERIALS)
                    all_cells[cell["h3_index"]] = cell
            pack = json.loads(NAPLES_PACK_PATH.read_text("utf-8"))
            self.assertEqual(BAKER.validate_guarantees(all_cells, pack), [])
            fords = [c for c in all_cells.values() if c["fordable_ruin"]]
            self.assertEqual(len(fords), 3)
            self.assertGreater(max(c["elevation_m"] for c in all_cells.values()), 1100)

    def test_naples_vesuvius_cli_entrypoint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc = BAKER.main(["--synthetic", "naples-vesuvius", "--out-dir", tmp, "--force-fallback"])
            self.assertEqual(rc, 0)
            self.assertTrue((Path(tmp) / "s03-naples-vesuvius" / "manifest.json").exists())


if __name__ == "__main__":
    unittest.main()
