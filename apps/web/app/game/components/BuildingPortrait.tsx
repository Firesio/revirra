/** The opened building, large and at work: drawn by the same hand as on the map. */

import { useEffect, useRef, type ReactElement } from "react";
import { spaceUnderHud, type Frame } from "../overlay/marks.js";
import { drawBuilding } from "../overlay/buildings.js";
import type { StructureView } from "../types.js";
import { canvasSink } from "./canvas-sink.js";

const HEIGHT_PX = 184;
const FRAME_MS = 32;

export function BuildingPortrait(props: { readonly st: StructureView; readonly epochMin: number; readonly isStill: boolean }): ReactElement {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const latest = useRef(props); latest.current = props;
  useEffect(() => {
    const el = canvas.current; const ctx = el?.getContext("2d");
    if (!el || !ctx) return undefined;
    const sink = canvasSink(ctx);
    let id = 0; let last = -FRAME_MS;
    const draw = (timeMs: number): void => {
      id = window.requestAnimationFrame(draw);
      if (timeMs - last < FRAME_MS) return;
      last = timeMs;
      const width = el.clientWidth; const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(width * dpr); const h = Math.round(HEIGHT_PX * dpr);
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { st, epochMin, isStill } = latest.current;
      const frame: Frame = { ctx: sink, width, height: HEIGHT_PX, timeMs, still: isStill, textScale: 1, taken: spaceUnderHud(width) };
      sink.clearRect(0, 0, width, HEIGHT_PX);
      drawBuilding(frame, st, { x: width / 2, y: HEIGHT_PX * 0.76, size: 145, alpha: 1, isHovered: false, isSelected: false, isWorkedOn: false, epochMin });
    };
    id = window.requestAnimationFrame(draw);
    return () => { window.cancelAnimationFrame(id); };
  }, []);
  return <canvas ref={canvas} aria-hidden="true" className="mb-[9px] block w-full rounded-[9px] border border-edge bg-linear-to-b from-[#1b2230] to-[#2b2620]" style={{ height: HEIGHT_PX }} />;
}
