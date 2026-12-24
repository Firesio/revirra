import { drawShareCardOnContext, type ShareCardDrawSink, type ShareCardPayload } from "../share-card.js";
import { drawTaleCard } from "../tale-card.js";
import type { TaleView } from "../types.js";
import { canvasSink } from "./canvas-sink.js";

const WIDTH = 1200;
const HEIGHT = 630;

function exportPng(draw: (sink: ShareCardDrawSink) => void): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(canvasSink(ctx));
  return canvas.toDataURL("image/png");
}

export function exportShareCardPng(payload: Omit<ShareCardPayload, "host">): string | null {
  return exportPng((sink) => { drawShareCardOnContext(sink, { ...payload, host: window.location.host }, WIDTH, HEIGHT); });
}

export function exportTaleCardPng(tale: TaleView): string | null {
  return exportPng((sink) => { drawTaleCard(sink, tale, window.location.host, WIDTH, HEIGHT); });
}
