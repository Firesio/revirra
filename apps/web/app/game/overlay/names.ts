/** Place names printed on the land itself: quiet, and never over a robot. */

import { project, type View } from "../camera.js";
import { distanceKm, EARTH_KM } from "../geo.js";
import type { NameMark } from "../place-names.js";
import { boxesOverlap, type Frame, mapFont } from "./marks.js";

/** Seen so flat at the edge of the globe that its name would hang in the sky. */
function isNearRim(view: View, at: NameMark): boolean {
  const horizon = Math.acos(EARTH_KM / (EARTH_KM + view.camera.distKm)) * EARTH_KM;
  return view.camera.distKm > 1500 && distanceKm(view.camera, at) > horizon * 0.86;
}

export function drawNames(frame: Frame, view: View, marks: readonly NameMark[]): void {
  const { ctx, width, height, taken } = frame;
  let room = width < 700 ? 9 : 20;
  for (const mark of marks) {
    if (room <= 0) break;
    const p = project(view, mark);
    if (!p.visible || isNearRim(view, mark) || p.x < 10 || p.x > width - 10 || p.y < 60 || p.y > height - 60) continue;
    const isLand = mark.kind === "landscape";
    const fs = (isLand ? 11.5 + mark.weight * 5 : 11 + mark.weight * 3) * frame.textScale;
    ctx.setFont(mapFont(fs, isLand ? "italic 500" : "600"));
    const w = ctx.measureTextWidth(mark.text);
    const box = isLand ? { x: p.x - w / 2, y: p.y - fs / 2, w, h: fs } : { x: p.x + 7, y: p.y - fs / 2, w, h: fs };
    if (taken.some((t) => boxesOverlap(box, t))) continue;
    taken.push(box); room -= 1;
    if (!isLand) {
      ctx.setFill("rgba(8, 9, 10, 0.8)"); ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
      ctx.setStroke("rgba(226, 214, 196, 0.85)", 1.2); ctx.strokeRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    ctx.save();
    ctx.setShadow("rgba(0, 0, 0, 0.95)", 5, 0, 0);
    ctx.setFill(isLand ? "rgba(222, 206, 180, 0.78)" : "rgba(240, 232, 218, 0.92)");
    // Twice, so the shadow is dark enough on pale ground.
    ctx.fillText(mark.text, box.x, box.y + fs * 0.85); ctx.fillText(mark.text, box.x, box.y + fs * 0.85);
    ctx.restore();
  }
}
