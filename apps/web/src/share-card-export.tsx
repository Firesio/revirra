import { wrapCanvas2D } from "./canvas-port.js";
import { drawShareCardOnContext, type ShareCardPayload } from "./share-card.js";

export function exportShareCardPng(payload: ShareCardPayload): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    return null;
  }
  drawShareCardOnContext(wrapCanvas2D(ctx), payload, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}
