import type { Canvas2DSink } from "./canvas-port.js";
import { LOADOUT_LABEL, formatLandmark, formatMaterial, formatPoi, formatStructure, formatTaskShort } from "./display-format.js";
import { type CameraState, type VisibleHex, elevationHeightPx, pickHexAtScreen, pickUnitAtScreen } from "./renderer-geometry.js";
import type { MapHexCell, SectorBootstrap, StructureView, UnitView } from "./types.js";

export type HoverTarget =
  | { readonly kind: "unit"; readonly unitId: string; readonly h3Index: string }
  | { readonly kind: "structure"; readonly structureId: string; readonly h3Index: string }
  | { readonly kind: "poi"; readonly h3Index: string }
  | { readonly kind: "hex"; readonly h3Index: string }
  | { readonly kind: "sector"; readonly sectorId: string };

export const STRUCT_SLOT_OFFSETS: readonly (readonly [number, number])[] = [[26, -10], [0, -20], [36, 4]];
export const POI_OFFSET: readonly [number, number] = [-24, -10];

const STRUCT_BLURB: Readonly<Record<StructureView["template"], string>> = {
  solar_pad: "Clean daytime power grid",
  slag_burner: "High power · downwind fallout",
  geothermal_tap: "Steady 24h vent power",
  wind_turbine: "24h wind-driven power",
  battery_bank: "Stores surplus sector power",
  radio_relay: "Extends fleet RF horizon",
  soil_neutralizer: "Raises acidic soil pH",
  seed_bed: "Cultivates bio-vault flora",
  shelter_repair_bay: "Storm cover & hull repair",
  storage_depot: "Protected bulk cargo cache",
  sensor_mast: "Long-range storm precursors",
  water_condenser: "Harvests clean water",
};

interface TooltipSpec {
  readonly title: string;
  readonly line2: string;
  readonly line3?: string;
  readonly accent: string;
  readonly anchorX: number;
  readonly anchorY: number;
}

function findVisibleCell(visible: readonly VisibleHex[], h3: string): VisibleHex | undefined {
  return visible.find((v) => v.cell.h3Index === h3);
}

export function pickHoverTarget(
  state: SectorBootstrap,
  visible: readonly VisibleHex[],
  camera: CameraState,
  width: number,
  height: number,
  sx: number,
  sy: number,
): HoverTarget | null {
  const unit = pickUnitAtScreen(state.units, camera, width, height, sx, sy);
  if (unit) return { kind: "unit", unitId: unit.unitId, h3Index: unit.h3Index };
  const z = camera.zoom;
  const structR2 = Math.max(22, 28 * z) ** 2;
  const poiR2 = Math.max(24, 30 * z) ** 2;
  for (let i = visible.length - 1; i >= 0; i -= 1) {
    const item = visible[i];
    if (!item || !item.cell.explored) continue;
    const topY = item.cy - elevationHeightPx(item.cell) * z;
    for (let s = 0; s < item.cell.structures.length; s += 1) {
      const st = item.cell.structures[s];
      const slot = STRUCT_SLOT_OFFSETS[s % STRUCT_SLOT_OFFSETS.length] ?? [26, -10];
      if (!st) continue;
      if ((sx - (item.cx + slot[0] * z)) ** 2 + (sy - (topY + slot[1] * z - 22 * z)) ** 2 <= structR2) {
        return { kind: "structure", structureId: st.id, h3Index: item.cell.h3Index };
      }
    }
    if (item.cell.poi) {
      const px = item.cx + POI_OFFSET[0] * z;
      const py = topY + POI_OFFSET[1] * z - 20 * z;
      if ((sx - px) ** 2 + (sy - py) ** 2 <= poiR2) return { kind: "poi", h3Index: item.cell.h3Index };
    }
  }
  const hex = pickHexAtScreen(visible, camera, sx, sy);
  return hex ? { kind: "hex", h3Index: hex.h3Index } : null;
}

function unitTooltip(unit: UnitView, visible: readonly VisibleHex[], z: number): TooltipSpec | null {
  const vh = findVisibleCell(visible, unit.h3Index);
  if (!vh) return null;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefPct = unit.belief?.score ?? 100;
  return {
    title: `${unit.callsign} · ${LOADOUT_LABEL[unit.loadout]}`,
    line2: unit.taskProgress?.detail ?? formatTaskShort(unit.activeTask),
    line3: `⚡ ${String(battPct)}% · 🛡 ${String(Math.round(unit.hullPct))}% · 🧠 ${String(beliefPct)}%`,
    accent: unit.belief?.status === "AWAKENED" ? "#f87171" : unit.accentColor,
    anchorX: vh.cx,
    anchorY: vh.cy - elevationHeightPx(vh.cell) * z - 56 * z,
  };
}

function structureTooltip(st: StructureView, vh: VisibleHex, z: number): TooltipSpec {
  const accent = st.status === "OPERATIONAL" ? "#4ade80" : st.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
  return {
    title: formatStructure(st.template),
    line2: `${st.status} · ${STRUCT_BLURB[st.template]}`,
    accent,
    anchorX: vh.cx + 22 * z,
    anchorY: vh.cy - elevationHeightPx(vh.cell) * z - 62 * z,
  };
}

function poiTooltip(cell: MapHexCell, vh: VisibleHex, z: number): TooltipSpec | null {
  const poi = cell.poi; if (!poi) return null;
  const deposits = cell.depositTags?.slice(0, 3).map(formatMaterial).join(", ");
  const line2 = poi.kind === "bio_vault"
    ? (poi.intactCryoCore !== false ? `Cryo-Core Intact · ${String(poi.bioSamplesRemaining ?? 3)}/3 viable seeds` : "Cryo-Core Stripped · Necrotic")
    : (deposits ? `Deposits: ${deposits}` : "Pre-Exodus Landmark");
  const accent = poi.kind === "bio_vault" ? "#2dd4bf" : poi.kind === "refinery_slag" ? "#fb923c" : "#fcd34d";
  return {
    title: formatPoi(poi.kind),
    line2,
    accent,
    anchorX: vh.cx + POI_OFFSET[0] * z,
    anchorY: vh.cy - elevationHeightPx(vh.cell) * z - 62 * z,
  };
}

function hexTooltip(vh: VisibleHex, z: number): TooltipSpec {
  const cell = vh.cell;
  if (!cell.explored) return { title: "Uncharted Sector", line2: "Send a surveyor to reveal terrain", accent: "#64748b", anchorX: vh.cx, anchorY: vh.cy - 26 * z };
  const deposits = cell.depositTags?.slice(0, 3).map(formatMaterial).join(", ");
  return {
    title: `${formatLandmark(cell)} · ${String(cell.elevationM)}m`,
    line2: deposits ? `Deposits: ${deposits}` : `Soil pH ${(3.0 + cell.soilHealth * 4.0).toFixed(1)}`,
    accent: "#fde047",
    anchorX: vh.cx,
    anchorY: vh.cy - elevationHeightPx(cell) * z - 36 * z,
  };
}

function buildTooltipSpec(target: HoverTarget, state: SectorBootstrap, visible: readonly VisibleHex[], z: number): TooltipSpec | null {
  if (target.kind === "unit") {
    const unit = state.units.find((u) => u.unitId === target.unitId);
    return unit ? unitTooltip(unit, visible, z) : null;
  }
  if (target.kind === "sector") return null;
  const vh = findVisibleCell(visible, target.h3Index);
  if (!vh) return null;
  if (target.kind === "structure") {
    const st = vh.cell.structures.find((s) => s.id === target.structureId);
    return st ? structureTooltip(st, vh, z) : null;
  }
  if (target.kind === "poi") return poiTooltip(vh.cell, vh, z);
  if (target.kind === "hex") return hexTooltip(vh, z);
  return null;
}

export function drawHoverTooltip(
  ctx: Canvas2DSink,
  target: HoverTarget | null,
  state: SectorBootstrap,
  visible: readonly VisibleHex[],
  camera: CameraState,
  width: number,
  height: number,
): void {
  if (!target) return;
  const spec = buildTooltipSpec(target, state, visible, camera.zoom);
  if (!spec) return;
  ctx.setFont("bold 10.5px ui-sans-serif, system-ui, sans-serif");
  const w1 = ctx.measureTextWidth(spec.title);
  ctx.setFont("600 9.5px ui-sans-serif, system-ui, sans-serif");
  const w2 = ctx.measureTextWidth(spec.line2);
  const w3 = spec.line3 ? ctx.measureTextWidth(spec.line3) : 0;
  const w = Math.max(132, Math.max(w1, w2, w3) + 18);
  const h = spec.line3 ? 48 : 34;
  const x = Math.max(12, Math.min(width - w - 12, spec.anchorX - w / 2));
  const y = Math.max(72, Math.min(height - h - 24, spec.anchorY - h));
  ctx.setFill("rgba(6, 10, 16, 0.96)");
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 7); ctx.fill();
  ctx.setStroke(spec.accent, 1.4); ctx.stroke();
  ctx.setFont("bold 10.5px ui-sans-serif, system-ui, sans-serif");
  ctx.setFill("#f8fafc"); ctx.fillText(spec.title, x + 9, y + 14);
  ctx.setFont("600 9.5px ui-sans-serif, system-ui, sans-serif");
  ctx.setFill(spec.accent); ctx.fillText(spec.line2, x + 9, y + 27);
  if (spec.line3) {
    ctx.setFill("#cbd5e1"); ctx.fillText(spec.line3, x + 9, y + 40);
  }
}
