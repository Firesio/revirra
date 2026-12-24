/** The moment two Trusts deal with each other: who gave what, on a card between the two. */

import { drawIcon } from "../icons.js";
import { getMaterialSprite } from "../sprite-atlas.js";
import { dealWords } from "../talk.js";
import type { DealView } from "../types.js";
import type { Point } from "./actions.js";
import { boxesOverlap, type Frame, mapFont, MAP_FONT_PX, type ScreenBox } from "./marks.js";

const GOLD = "#fde047";
const PAD = 9;
/** Room at the top of the screen that belongs to the heading, which takes one more line on a phone. */
const headPx = (width: number): number => (width < 700 ? 104 : 76);

export interface DealCard {
  readonly deal: DealView;
  /** The highest point between the two. */
  readonly at: Point;
}

interface Row {
  readonly text: string;
  readonly material: string | undefined;
  readonly isPower: boolean;
}

function rowsOf(deal: DealView): readonly Row[] {
  const { gave, got } = dealWords(deal);
  const rows = [{ text: gave, material: deal.material, isPower: deal.kind === "charge" }];
  return got ? [...rows, { text: got, material: deal.returnedMaterial, isPower: false }] : rows;
}

function drawRow({ ctx }: Frame, row: Row, x: number, midY: number, fs: number): void {
  const size = fs * 1.5;
  const picture = row.material ? getMaterialSprite(row.material) : null;
  if (picture) ctx.drawCanvasImage(picture, x, midY - size / 2, size, size);
  else if (row.isPower || row.material) drawIcon(ctx, row.isPower ? "bolt" : "box", x + size / 2, midY, fs * 1.15, GOLD);
  ctx.setFill("#fefce8");
  ctx.fillText(row.text, x + size + 5, midY + fs * 0.35);
}

/** Above the arc, or beside it where something stands already. It is the news of the moment: only another card can push it out. */
function placeCard(frame: Frame, drawn: readonly ScreenBox[], at: Point, w: number, h: number): ScreenBox | null {
  const x = Math.max(8, Math.min(frame.width - w - 8, at.x - w / 2));
  const spots = [at.y - h - 10, at.y - h * 1.7 - 10, at.y + 12, at.y - h * 2.6 - 10]
    .map((y) => ({ x, y, w, h }))
    .filter((box) => box.y >= headPx(frame.width) && box.y + h < frame.height && !drawn.some((t) => boxesOverlap(box, t)));
  return spots.find((box) => !frame.taken.some((t) => boxesOverlap(box, t))) ?? spots[0] ?? null;
}

export function drawDealCards(frame: Frame, cards: readonly DealCard[]): void {
  const { ctx, taken } = frame;
  const fs = MAP_FONT_PX * frame.textScale;
  const drawn: ScreenBox[] = [];
  for (const { deal, at } of cards) {
    const rows = rowsOf(deal); const line = fs * 1.6;
    ctx.setFont(mapFont(fs));
    const w = Math.max(...rows.map((r) => ctx.measureTextWidth(r.text))) + fs * 1.5 + 5 + PAD * 2; const h = rows.length * line + PAD * 1.3;
    const box = placeCard(frame, drawn, at, w, h);
    if (!box) continue;
    ctx.setFill("rgba(28, 24, 8, 0.95)");
    ctx.beginPath(); ctx.roundRect(box.x, box.y, w, h, 8); ctx.fill();
    ctx.setStroke(GOLD, 1.8); ctx.stroke();
    rows.forEach((row, i) => { drawRow(frame, row, box.x + PAD, box.y + PAD * 0.65 + line * (i + 0.5), fs); });
    drawn.push(box);
    taken.push(box);
  }
}
