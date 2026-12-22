import { type Canvas2DSink, wrapCanvas2D } from "../canvas-port.js";

const PATHS = new Map<string, Path2D>();

function pathOf(d: string): Path2D {
  const known = PATHS.get(d);
  if (known) return known;
  const path = new Path2D(d);
  PATHS.set(d, path);
  return path;
}

/** The browser's canvas behind the port that all map drawing uses. */
export function canvasSink(ctx: CanvasRenderingContext2D): Canvas2DSink {
  return wrapCanvas2D(ctx, (d) => {
    ctx.save();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.stroke(pathOf(d));
    ctx.restore();
  });
}
