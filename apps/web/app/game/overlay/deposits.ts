/**
 * What lies in charted ground. It is there all the time and seldom the point, so it is a faint speck;
 * a sign with how much is left stands only where somebody digs or a viewer looks.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import type { MapScene } from "../scene.js";
import { getMaterialSprite } from "../sprite-atlas.js";
import type { DepositView, GroundView } from "../types.js";
import { groundAt } from "../world-state.js";
import type { Frame } from "./marks.js";
import type { Site } from "./sites.js";
import type { MapHit } from "./units.js";

const PIPS: Readonly<Record<DepositView["level"], number>> = { plenty: 3, some: 2, nearly_gone: 1 };
const PIP_COLOR: Readonly<Record<DepositView["level"], string>> = { plenty: "#4ade80", some: "#fbbf24", nearly_gone: "#f87171" };
const MAX_SIGNS = 3;
/** In front of everything in the cell: buildings and robots stand behind. */
const SIGNS_PLACE_Y = 0.4;
const SPECK = "rgba(232, 220, 196, 0.5)";

/** Every ruin holds steel, so steel gets a sign only where somebody digs it; the Place panel lists it all the same. */
export function signsFor(cell: GroundView): readonly DepositView[] {
  return (cell.deposits ?? []).filter((d) => d.material !== "scrap_steel" || d.diggerColor !== undefined).sort((a, b) => PIPS[b.level] - PIPS[a.level]).slice(0, MAX_SIGNS);
}

/** The edge has the colour of whoever dug here last; it glows while somebody digs. */
function drawSign(ctx: Canvas2DSink, deposit: DepositView, x: number, y: number, size: number, pulse: number): void {
  const h = size * 1.42;
  ctx.setFill("rgba(28, 34, 42, 0.86)");
  ctx.beginPath(); ctx.roundRect(x - size / 2, y - h / 2, size, h, size * 0.22); ctx.fill();
  ctx.setStroke(deposit.diggerColor ?? "rgba(203, 213, 225, 0.35)", 1 + pulse * 1.2); ctx.stroke();
  const picture = getMaterialSprite(deposit.material);
  const inner = size * 0.82;
  if (picture) ctx.drawCanvasImage(picture, x - inner / 2, y - h / 2 + size * 0.08, inner, inner);
  else { ctx.setFill("#cbd5e1"); ctx.beginPath(); ctx.arc(x, y - h * 0.14, size * 0.24, 0, Math.PI * 2); ctx.fill(); }
  for (let i = 0; i < 3; i += 1) {
    ctx.setFill(i < PIPS[deposit.level] ? PIP_COLOR[deposit.level] : "rgba(6, 8, 11, 0.55)");
    ctx.beginPath(); ctx.arc(x + (i - 1) * size * 0.27, y + h / 2 - size * 0.2, size * 0.09, 0, Math.PI * 2); ctx.fill();
  }
}

function cellsBeingDug({ world }: MapScene): ReadonlySet<string> {
  return new Set(world.units.flatMap((u) => (u.taskProgress?.tool === "extract" ? [u.h3Index] : [])));
}

/** The cell a viewer has opened, by itself or with a robot on it, and the one under the pointer. */
export function cellsLookedAt({ world, ground, selection }: MapScene, hovered: MapHit | null): ReadonlySet<string> {
  const opened = selection.kind === "ground" || selection.kind === "structure" ? groundAt(ground, selection.at)?.h3Index : selection.kind === "unit" ? world.units.find((u) => u.unitId === selection.unitId)?.h3Index : undefined;
  const pointed = hovered && "h3Index" in hovered ? hovered.h3Index : undefined;
  return new Set([opened, pointed].flatMap((h3) => (h3 === undefined ? [] : [h3])));
}

export function drawDeposits(frame: Frame, scene: MapScene, sites: readonly Site[], hovered: MapHit | null): void {
  const digging = cellsBeingDug(scene); const lookedAt = cellsLookedAt(scene, hovered);
  for (const { cell, x, y, scale } of sites) {
    const signs = signsFor(cell);
    if (signs.length === 0) continue;
    const top = y + scale.widthPx * SIGNS_PLACE_Y;
    if (!scene.showDeposits && !digging.has(cell.h3Index) && !lookedAt.has(cell.h3Index)) {
      frame.ctx.setFill(SPECK); frame.ctx.beginPath(); frame.ctx.arc(x, top, 1.8, 0, Math.PI * 2); frame.ctx.fill();
      continue;
    }
    const size = Math.max(15, Math.min(26, scale.widthPx * 0.085));
    const pulse = digging.has(cell.h3Index) ? (frame.still ? 1 : 0.5 + 0.5 * Math.sin(frame.timeMs / 260)) : 0;
    signs.forEach((deposit, i) => {
      const at = x + (i - (signs.length - 1) / 2) * size * 1.15;
      drawSign(frame.ctx, deposit, at, top, size, pulse);
      frame.taken.push({ x: at - size / 2, y: top - size * 0.71, w: size, h: size * 1.42 });
    });
  }
}
