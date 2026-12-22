import { wrapCanvas2D } from "../canvas-port.js";
import { drawShareCardOnContext, type ShareCardPayload } from "../share-card.js";

const WIDTH = 1200;
const HEIGHT = 630;

export function exportShareCardPng(payload: Omit<ShareCardPayload, "host">): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawShareCardOnContext(wrapCanvas2D(ctx), { ...payload, host: window.location.host }, WIDTH, HEIGHT);
  return canvas.toDataURL("image/png");
}
