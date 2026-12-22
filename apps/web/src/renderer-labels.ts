import type { Canvas2DSink } from "./canvas-port.js";

export interface FloatingLabelItem {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly accent: string;
  readonly bg: string;
  readonly textColor: string;
  readonly priority: number;
  readonly progressPct?: number;
  readonly fontSize?: number;
}

interface PlacedBox {
  readonly item: FloatingLabelItem;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function overlaps(a: PlacedBox, b: PlacedBox): boolean {
  return a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
}

function resolveBoxY(
  baseX: number,
  baseY: number,
  w: number,
  h: number,
  placed: readonly PlacedBox[],
  maxHeight: number,
  item: FloatingLabelItem,
): PlacedBox {
  const offsets = [0, -(h + 4), h + 4, -(h * 2 + 8), h * 2 + 8, -(h * 3 + 12)];
  for (const dy of offsets) {
    const clampedY = Math.max(66, Math.min(maxHeight - h - 76, baseY + dy));
    const candidate: PlacedBox = { item, x: baseX, y: clampedY, w, h };
    if (!placed.some((p) => overlaps(candidate, p))) return candidate;
  }
  return { item, x: baseX, y: Math.max(66, Math.min(maxHeight - h - 76, baseY)), w, h };
}

function drawSingleLabel(ctx: Canvas2DSink, box: PlacedBox): void {
  const { item, x, y, w, h } = box;
  const fs = item.fontSize ?? 9.5;
  ctx.setFont(`bold ${String(fs)}px ui-sans-serif, system-ui, sans-serif`);
  ctx.setFill(item.bg);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.setStroke(item.accent, 0.9);
  ctx.stroke();
  if (item.progressPct !== undefined) {
    const pct = Math.max(0.03, Math.min(1, item.progressPct));
    ctx.setFill("rgba(45, 212, 191, 0.25)");
    ctx.fillRect(x + 2, y + h - 3.5, w - 4, 2.5);
    ctx.setFill(item.accent);
    ctx.fillRect(x + 2, y + h - 3.5, (w - 4) * pct, 2.5);
  }
  ctx.setFill(item.textColor);
  ctx.fillText(item.text, x + 6, y + fs + (item.progressPct !== undefined ? 2.5 : 3.2));
}

export function drawResolvedLabels(
  ctx: Canvas2DSink,
  items: readonly FloatingLabelItem[],
  width: number,
  height: number,
): void {
  if (items.length === 0) return;
  const sorted = [...items].sort((a, b) => b.priority - a.priority);
  const placed: PlacedBox[] = [];
  for (const item of sorted) {
    const fs = item.fontSize ?? 9.5;
    ctx.setFont(`bold ${String(fs)}px ui-sans-serif, system-ui, sans-serif`);
    const tw = ctx.measureTextWidth(item.text);
    const w = Math.min(220, tw + 12);
    const h = item.progressPct !== undefined ? fs + 9.5 : fs + 6.5;
    const baseX = Math.max(8, Math.min(width - w - 8, item.x - w / 2));
    const baseY = item.y - h / 2;
    placed.push(resolveBoxY(baseX, baseY, w, h, placed, height, item));
  }
  for (let i = placed.length - 1; i >= 0; i -= 1) {
    const box = placed[i];
    if (box) drawSingleLabel(ctx, box);
  }
}
