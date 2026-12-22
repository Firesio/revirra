#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["certifi", "numpy>=2", "pillow>=11"]
# ///
"""Bakes the real Earth into the tiles read by the simulation and by the map.

    uv run scripts/bake-earth.py fetch RAW_DIR    # about 140 MB of public data
    uv run scripts/bake-earth.py bake RAW_DIR     # writes apps/web/public/earth/v1/ and land-tiles.ts

The tile layout is defined in packages/kernel/src/terrain/terrain-tile.ts.
Sources: Natural Earth (public domain), Terrain Tiles on AWS (Mapzen/Tilezen, see
https://github.com/tilezen/joerd/blob/master/docs/attribution.md), and plate
boundaries after Bird (2003), digitised by Hugo Ahlenius (ODC-By).
"""

from __future__ import annotations

import gzip
import json
import ssl
import struct
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import certifi
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "apps" / "web" / "public" / "earth" / "v1"
LAND_INDEX = ROOT / "packages" / "kernel" / "src" / "terrain" / "land-tiles.ts"
NATURAL_EARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson"
PLATES = "https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json"
ELEVATION = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
LAYERS = [
    "ne_10m_land",
    "ne_10m_lakes",
    "ne_10m_urban_areas",
    "ne_10m_populated_places_simple",
    "ne_10m_geography_regions_polys",
    "ne_50m_rivers_lake_centerlines",
    "ne_50m_admin_0_countries",
]
ZOOM = 5
TILE_DEG, ELEVATION_SIZE, CLIMATE_SIZE, MASK_SIZE = 5, 101, 26, 500
LAND, LAKE, URBAN, RIVER = 1, 2, 4, 8
# Volcanic ground far from any plate edge: Hawaii, Yellowstone, Reunion, Tibesti, Canaries, Hoggar.
HOTSPOTS = [(19.4, -155.3), (44.5, -110.6), (-21.2, 55.7), (21.0, 17.5), (28.3, -16.6), (23.3, 5.5)]


def fetch(raw: Path) -> None:
    raw.mkdir(parents=True, exist_ok=True)
    jobs = [(f"{NATURAL_EARTH}/{name}.geojson", raw / f"{name}.geojson") for name in LAYERS]
    jobs.append((PLATES, raw / "plates.json"))
    for x in range(2**ZOOM):
        for y in range(2**ZOOM):
            jobs.append((f"{ELEVATION}/{ZOOM}/{x}/{y}.png", raw / f"elev-{x}-{y}.png"))

    trust = ssl.create_default_context(cafile=certifi.where())

    def get(job: tuple[str, Path]) -> None:
        url, path = job
        if path.exists():
            return
        with urllib.request.urlopen(url, timeout=60, context=trust) as res:
            data = res.read()
        path.write_bytes(data)

    with ThreadPoolExecutor(12) as pool:
        list(pool.map(get, jobs))


def features(raw: Path, name: str) -> list[dict]:
    return [f for f in json.loads((raw / f"{name}.geojson").read_text())["features"] if f["geometry"]]


def polygons(feature: dict) -> list[list[np.ndarray]]:
    geo = feature["geometry"]
    parts = [geo["coordinates"]] if geo["type"] == "Polygon" else geo["coordinates"] if geo["type"] == "MultiPolygon" else []
    return [[np.asarray(ring, dtype=np.float64)[:, :2] for ring in part] for part in parts]


def lines(feature: dict) -> list[np.ndarray]:
    geo = feature["geometry"]
    parts = [geo["coordinates"]] if geo["type"] == "LineString" else geo["coordinates"] if geo["type"] == "MultiLineString" else []
    return [np.asarray(part, dtype=np.float64)[:, :2] for part in parts]


class Shapes:
    """Shapes with their bounding boxes, so a tile only draws what touches it."""

    def __init__(self, items: list) -> None:
        self.items = items
        boxes = [(outer := item[0] if isinstance(item, list) else item).min(0).tolist() + outer.max(0).tolist() for item in items]
        self.boxes = np.asarray(boxes)

    def touching(self, west: float, south: float) -> list:
        b = self.boxes
        hit = (b[:, 0] <= west + TILE_DEG) & (b[:, 2] >= west) & (b[:, 1] <= south + TILE_DEG) & (b[:, 3] >= south)
        return [self.items[i] for i in np.flatnonzero(hit)]


def to_pixels(ring: np.ndarray, west: float, north: float, scale: float) -> list[tuple[float, float]]:
    return [((x - west) * scale, (north - y) * scale) for x, y in ring]


def draw_polygons(shapes: Shapes, west: float, south: float) -> np.ndarray:
    image = Image.new("L", (MASK_SIZE, MASK_SIZE))
    pen = ImageDraw.Draw(image)
    scale = MASK_SIZE / TILE_DEG
    for rings in shapes.touching(west, south):
        layer = image if len(rings) == 1 else Image.new("L", image.size)
        brush = pen if layer is image else ImageDraw.Draw(layer)
        for i, ring in enumerate(rings):
            brush.polygon(to_pixels(ring, west, south + TILE_DEG, scale), fill=0 if i else 1)
        if layer is not image:
            image.paste(1, mask=layer.point(lambda v: 255 * v))
    return np.asarray(image, dtype=np.uint8)


def draw_rivers(shapes: Shapes, west: float, south: float) -> np.ndarray:
    image = Image.new("L", (MASK_SIZE, MASK_SIZE))
    pen = ImageDraw.Draw(image)
    for line in shapes.touching(west, south):
        pen.line(to_pixels(line, west, south + TILE_DEG, MASK_SIZE / TILE_DEG), fill=1, width=2)
    return np.asarray(image, dtype=np.uint8)


def load_elevation(raw: Path) -> np.ndarray:
    size = 256 * 2**ZOOM
    mosaic = np.zeros((size, size), dtype=np.float32)
    for x in range(2**ZOOM):
        for y in range(2**ZOOM):
            rgb = np.asarray(Image.open(raw / f"elev-{x}-{y}.png").convert("RGB"), dtype=np.float32)
            mosaic[y * 256 : (y + 1) * 256, x * 256 : (x + 1) * 256] = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
    return mosaic


def sample_mercator(mosaic: np.ndarray, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    size = mosaic.shape[0]
    phi = np.radians(np.clip(lats, -85.0, 85.0))
    row = (1 - np.arcsinh(np.tan(phi)) / np.pi) / 2 * size - 0.5
    col = (lons + 180) / 360 * size - 0.5
    r0, c0 = np.floor(row).astype(int), np.floor(col).astype(int)
    fr, fc = (row - r0)[:, None], (col - c0)[None, :]
    r1 = np.clip(r0 + 1, 0, size - 1)
    r0 = np.clip(r0, 0, size - 1)
    at = lambda r, c: mosaic[np.ix_(r, c % size)]
    return (at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc) * (1 - fr) + (at(r1, c0) * (1 - fc) + at(r1, c0 + 1) * fc) * fr


def bake_aridity(regions: list[dict]) -> np.ndarray:
    """1801 x 901 samples, 0.2 degrees apart: deserts, subtropical highs and the wet tropics."""
    image = Image.new("L", (1801, 901))
    pen = ImageDraw.Draw(image)
    for region in regions:
        if region["properties"].get("FEATURECLA") == "Desert":
            for rings in polygons(region):
                pen.polygon(to_pixels(rings[0], -180, 90, 5), fill=255)
    desert = np.asarray(image.filter(ImageFilter.GaussianBlur(4)), dtype=np.float32) / 255
    lat = np.abs(np.linspace(90, -90, 901))[:, None]
    belt = 0.36 + 0.26 * np.exp(-(((lat - 25) / 9) ** 2)) - 0.24 * np.exp(-((lat / 9) ** 2)) - 0.1 * np.exp(-(((lat - 52) / 10) ** 2))
    return np.clip(np.maximum(belt * (1 - desert) + 0.97 * desert, 0.02), 0, 1)


def bake_geothermal(raw: Path, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    dense = []
    for feature in json.loads((raw / "plates.json").read_text())["features"]:
        for line in lines(feature):
            for a, b in zip(line[:-1], line[1:]):
                if abs(a[0] - b[0]) < 180:
                    dense.append(np.linspace(a, b, max(2, int(np.hypot(*(b - a)) / 0.2))))
    points = np.radians(np.vstack([*dense, [(lon, lat) for lat, lon in HOTSPOTS]]))
    vec = lambda lon, lat: np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=-1)
    edges = vec(points[:, 0], points[:, 1]).astype(np.float32)
    grid_lon, grid_lat = np.meshgrid(np.radians(lons), np.radians(lats))
    centre = vec(np.radians(lons.mean()), np.radians(lats.mean()))
    near = edges[edges @ centre > np.cos(np.radians(10))]
    if len(near) == 0:
        return np.zeros(grid_lon.shape, dtype=np.float32)
    km = 6371 * np.arccos(np.clip((vec(grid_lon, grid_lat).astype(np.float32) @ near.T).max(-1), -1, 1))
    return 0.95 * np.exp(-((km / 75) ** 2))


def tile_id(south: int, west: int) -> str:
    return f"{'s' if south < 0 else 'n'}{abs(south):02d}{'w' if west < 0 else 'e'}{abs(west):03d}"


def bake_tiles(raw: Path, mosaic: np.ndarray, aridity: np.ndarray) -> int:
    land = Shapes([p for f in features(raw, "ne_10m_land") for p in polygons(f)])
    lakes = Shapes([p for f in features(raw, "ne_10m_lakes") for p in polygons(f)])
    urban = Shapes([p for f in features(raw, "ne_10m_urban_areas") for p in polygons(f)])
    rivers = Shapes([p for f in features(raw, "ne_50m_rivers_lake_centerlines") for p in lines(f)])
    target = OUT / "tiles"
    target.mkdir(parents=True, exist_ok=True)
    for old in target.glob("*.bin"):
        old.unlink()
    written = 0
    for south in range(-90, 90, TILE_DEG):
        for west in range(-180, 180, TILE_DEG):
            ground = draw_polygons(land, west, south)
            if not ground.any():
                continue
            mask = ground * LAND + draw_polygons(lakes, west, south) * LAKE + draw_polygons(urban, west, south) * URBAN
            mask = mask + draw_rivers(rivers, west, south) * ground * RIVER
            lats = np.linspace(south + TILE_DEG, south, ELEVATION_SIZE)
            lons = np.linspace(west, west + TILE_DEG, ELEVATION_SIZE)
            metres = np.round(sample_mercator(mosaic, lats, lons)).astype("<i2")
            row, col = (90 - south - TILE_DEG) * 5, (west + 180) * 5
            dry = aridity[row : row + CLIMATE_SIZE, col : col + CLIMATE_SIZE]
            if dry.shape[1] == 1:
                dry = np.broadcast_to(dry, (CLIMATE_SIZE, CLIMATE_SIZE))
            heat = bake_geothermal(raw, lats[::4], lons[::4])
            body = struct.pack("<4s", b"RVT1") + metres.tobytes()
            body += (dry * 255).astype(np.uint8).tobytes() + (heat * 255).astype(np.uint8).tobytes()
            body += mask.astype(np.uint8).tobytes()
            (target / f"{tile_id(south, west)}.bin").write_bytes(gzip.compress(body, 9, mtime=0))
            written += 1
    return written


def write_land_index() -> None:
    """Which tiles exist, one bit each from the South Pole up and from 180 W on, so nobody asks for open sea."""
    rows = []
    for south in range(-90, 90, TILE_DEG):
        exists = [(OUT / "tiles" / f"{tile_id(south, west)}.bin").exists() for west in range(-180, 180, TILE_DEG)]
        rows.append(f"{int(''.join('1' if e else '0' for e in exists), 2):018x}")
    lines = "\n".join(f'  "{row}",' for row in rows)
    LAND_INDEX.write_text(f"/** Written by scripts/bake-earth.py: the terrain tiles that hold any land, one row per 5 degrees from the South Pole. */\n\nexport const LAND_TILE_ROWS: readonly string[] = [\n{lines}\n];\n")


def bake_globe(raw: Path, mosaic: np.ndarray, aridity: np.ndarray) -> None:
    """The whole Earth in three small grey images, for the map seen from far away (`globe.ts` reads them)."""
    width, height = 4096, 2048
    land = Image.new("L", (width * 2, height * 2))
    pen = ImageDraw.Draw(land)
    for name, fill in (("ne_10m_land", 255), ("ne_10m_lakes", 0)):
        for feature in features(raw, name):
            for rings in polygons(feature):
                for i, ring in enumerate(rings):
                    pen.polygon(to_pixels(ring, -180, 90, width * 2 / 360), fill=255 - fill if i else fill)
    land.resize((width, height), Image.BOX).save(OUT / "globe-land.webp", lossless=True, method=6)
    lats = 90 - (np.arange(height) + 0.5) * 180 / height
    lons = -180 + (np.arange(width) + 0.5) * 360 / width
    metres = sample_mercator(mosaic, lats, lons).reshape(height // 2, 2, width // 2, 2).mean((1, 3))
    above = 96 + 159 * np.sqrt(np.clip(metres, 0, 7000) / 7000)
    below = 96 - 96 * np.sqrt(np.clip(-metres, 0, 9000) / 9000)
    relief = Image.fromarray(np.where(metres > 0, above, below).astype(np.uint8))
    relief.save(OUT / "globe-height.webp", quality=80, method=6)
    dry = Image.fromarray((aridity[:900, :1800] * 255).astype(np.uint8)).resize((512, 256), Image.BOX)
    dry.save(OUT / "globe-dry.webp", quality=85, method=6)


def two_digits(people: int) -> int:
    """Only the order of towns matters, and round numbers compress well."""
    step = 10 ** max(0, len(str(people)) - 2)
    return people // step * step


# Places the area list knows under another code or not at all.
REGION_OF = {"SSD": "Eastern Africa", "GIB": "Southern Europe", "SJM": "Northern Europe", "TKL": "Polynesia"}
PLAIN_NAMES = {"Mainland Tasmania": "Tasmania"}


def in_columns(names: dict) -> dict:
    """The same lists for the page, a column each: they compress to two thirds of the rows.

    Names are one string, the second field is an index into `notes`, coordinates are hundredths.
    """
    notes = sorted({row[1] for rows in names.values() for row in rows})
    index = {note: i for i, note in enumerate(notes)}
    columns = {
        key: ["\n".join(r[0] for r in rows), [index[r[1]] for r in rows], [round(r[2] * 100) for r in rows], [round(r[3] * 100) for r in rows], [r[4] for r in rows]]
        for key, rows in names.items()
    }
    return {"notes": notes, **columns}


def write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n")


def bake_names(raw: Path) -> None:
    """Settlements and landscapes by name. Nations are gone by 2427, so places carry a world region instead."""
    subregion = {f["properties"]["ADM0_A3"]: f["properties"]["SUBREGION"] for f in features(raw, "ne_50m_admin_0_countries")} | REGION_OF
    places = []
    for f in features(raw, "ne_10m_populated_places_simple"):
        p = f["properties"]
        places.append([p["name"], subregion[p["adm0_a3"]], round(p["latitude"], 2), round(p["longitude"], 2), two_digits(int(p["pop_max"]))])
    places.sort(key=lambda p: -p[4])
    landscapes = []
    for f in features(raw, "ne_10m_geography_regions_polys"):
        p = f["properties"]
        ring = max((part[0] for part in polygons(f)), key=len)
        lon, lat = ring.mean(0)
        name = p.get("NAME_EN") or p.get("NAME")
        if name:
            name = PLAIN_NAMES.get(name, name)
            landscapes.append([name[0].upper() + name[1:], p["FEATURECLA"], round(float(lat), 2), round(float(lon), 2), int(p.get("SCALERANK") or 9)])
    names = {"places": places, "landscapes": landscapes}
    write_json(OUT / "names.json", names)
    write_json(OUT / "names.web.json", in_columns(names))


def main() -> None:
    if len(sys.argv) != 3 or sys.argv[1] not in ("fetch", "bake"):
        sys.exit(__doc__)
    raw = Path(sys.argv[2])
    if sys.argv[1] == "fetch":
        fetch(raw)
        return
    OUT.mkdir(parents=True, exist_ok=True)
    bake_names(raw)
    aridity = bake_aridity(features(raw, "ne_10m_geography_regions_polys"))
    mosaic = load_elevation(raw)
    bake_globe(raw, mosaic, aridity)
    print(f"{bake_tiles(raw, mosaic, aridity)} terrain tiles")
    write_land_index()


if __name__ == "__main__":
    main()
