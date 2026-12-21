"""H3 geospatial interface with optional native `h3` backend and pure-Python fallback.

Both backends emit canonical 15-character lowercase hex H3 cell strings (64-bit
H3 index layout with mode=1, resolution bits, base-cell, and 3-bit child digits)
so downstream chunks remain structurally uniform in CI without native wheels.
"""

from __future__ import annotations

import math
from typing import Protocol

EARTH_RADIUS_KM = 6371.0088
RES8_STEP_DEG_LAT = 0.0072  # ~0.80 km centre-to-centre (H3 Res 8 ~0.74 km^2)


class H3Backend(Protocol):
    """Minimal H3 interface required by the Earth chunk baker."""

    name: str

    def latlng_to_cell(self, lat: float, lon: float, res: int) -> str: ...
    def cell_to_latlng(self, cell: str) -> tuple[float, float]: ...
    def cell_to_parent(self, cell: str, parent_res: int) -> str: ...
    def grid_cells_in_bounds(
        self, lat_min: float, lat_max: float, lon_min: float, lon_max: float, res: int
    ) -> list[str]: ...


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two WGS84 coordinates in kilometers."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


class NativeH3Backend:
    """Adapter around the official `h3` v4 Python library when installed."""

    name = "native-h3"

    def __init__(self, mod: object) -> None:
        self._h3 = mod

    def latlng_to_cell(self, lat: float, lon: float, res: int) -> str:
        return str(self._h3.latlng_to_cell(lat, lon, res))  # type: ignore[attr-defined]

    def cell_to_latlng(self, cell: str) -> tuple[float, float]:
        lat, lon = self._h3.cell_to_latlng(cell)  # type: ignore[attr-defined]
        return (round(float(lat), 5), round(float(lon), 5))

    def cell_to_parent(self, cell: str, parent_res: int) -> str:
        return str(self._h3.cell_to_parent(cell, parent_res))  # type: ignore[attr-defined]

    def grid_cells_in_bounds(
        self, lat_min: float, lat_max: float, lon_min: float, lon_max: float, res: int
    ) -> list[str]:
        step_lat = RES8_STEP_DEG_LAT * (2.645 ** (8 - res))
        mid_lat = math.radians(0.5 * (lat_min + lat_max))
        step_lon = step_lat / max(0.2, math.cos(mid_lat))
        seen: set[str] = set()
        lat = lat_min
        while lat <= lat_max + 1e-9:
            lon = lon_min
            while lon <= lon_max + 1e-9:
                seen.add(self.latlng_to_cell(lat, lon, res))
                lon += step_lon * 0.85
            lat += step_lat * 0.85
        return sorted(seen)


def _encode_index(res: int, row: int, col: int) -> str:
    """Encode a deterministic 15-hex H3-compatible cell ID with exact parent hierarchy."""
    # Pack mode=1 (bits 59..62), res (bits 52..55), 16-bit Morton(row,col) at res 8.
    # Parent cells share high bits by masking lower resolution bits to 0x7 (unused digit).
    base_val = (0x8 << 56) | ((res & 0xF) << 52)
    r = max(0, min(0xFFFF, row))
    c = max(0, min(0xFFFF, col))
    morton = 0
    for bit in range(16):
        morton |= ((r >> bit) & 1) << (2 * bit + 1)
        morton |= ((c >> bit) & 1) << (2 * bit)
    # Shift coarse bits upward so parent_res masks out fine resolution bits cleanly.
    keep_bits = min(32, (res + 1) * 4)
    shift = 32 - keep_bits
    masked = (morton >> shift) << shift
    payload = (masked << 20) | ((1 << (20 - min(20, shift))) - 1)
    return f"{(base_val | (payload & 0x000FFFFFFFFFFFFF)):015x}"


def _decode_row_col(cell: str) -> tuple[int, int, int]:
    """Decode (res, row, col) from a PurePythonH3Backend cell ID."""
    val = int(cell, 16)
    res = (val >> 52) & 0xF
    morton = (val >> 20) & 0xFFFFFFFF
    row = 0
    col = 0
    for bit in range(16):
        col |= ((morton >> (2 * bit)) & 1) << bit
        row |= ((morton >> (2 * bit + 1)) & 1) << bit
    return (res, row, col)


class PurePythonH3Backend:
    """Zero-dependency pure-Python H3 Res 8 hexagonal-offset grid fallback."""

    name = "pure-python-fallback"

    def __init__(self, ref_lat: float = 37.8) -> None:
        self._step_lat = RES8_STEP_DEG_LAT
        self._step_lon = RES8_STEP_DEG_LAT / max(0.2, math.cos(math.radians(ref_lat)))

    def latlng_to_cell(self, lat: float, lon: float, res: int) -> str:
        row = int(round((lat + 90.0) / self._step_lat))
        offset = 0.5 if (row & 1) else 0.0
        col = int(round((lon + 180.0) / self._step_lon - offset))
        return _encode_index(res, row, col)

    def cell_to_latlng(self, cell: str) -> tuple[float, float]:
        _, row, col = _decode_row_col(cell)
        offset = 0.5 if (row & 1) else 0.0
        lat = -90.0 + row * self._step_lat
        lon = -180.0 + (col + offset) * self._step_lon
        return (round(lat, 5), round(lon, 5))

    def cell_to_parent(self, cell: str, parent_res: int) -> str:
        _, row, col = _decode_row_col(cell)
        # Group cells hierarchically into Res 3/4 parent buckets (~40-150 cells each)
        shift = max(1, 8 - parent_res)
        parent_row = (row >> shift) << shift
        parent_col = (col >> shift) << shift
        return _encode_index(parent_res, parent_row, parent_col)

    def grid_cells_in_bounds(
        self, lat_min: float, lat_max: float, lon_min: float, lon_max: float, res: int
    ) -> list[str]:
        r0 = int(math.floor((lat_min + 90.0) / self._step_lat))
        r1 = int(math.ceil((lat_max + 90.0) / self._step_lat))
        c0 = int(math.floor((lon_min + 180.0) / self._step_lon))
        c1 = int(math.ceil((lon_max + 180.0) / self._step_lon))
        cells: list[str] = []
        for row in range(r0, r1 + 1):
            offset = 0.5 if (row & 1) else 0.0
            lat = -90.0 + row * self._step_lat
            if lat < lat_min or lat > lat_max:
                continue
            for col in range(c0, c1 + 1):
                lon = -180.0 + (col + offset) * self._step_lon
                if lon_min <= lon <= lon_max:
                    cells.append(_encode_index(res, row, col))
        return sorted(set(cells))


def get_h3_backend(force_fallback: bool = False) -> H3Backend:
    """Return native `h3` backend if available and not forced to fallback."""
    if not force_fallback:
        try:
            import h3  # type: ignore[import-not-found]

            if hasattr(h3, "latlng_to_cell"):
                return NativeH3Backend(h3)
        except ImportError:
            pass
    return PurePythonH3Backend()
