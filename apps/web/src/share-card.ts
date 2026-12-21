import { aliasPrivateRadio } from "./data-client.js";

export interface ShareCardPayload {
  readonly callsign: string;
  readonly modelShort: string;
  readonly locationLabel: string;
  readonly epochLabel: string;
  readonly thought: string;
  readonly radio: string;
  readonly radioChannel?: string;
}

export interface ShareCardDrawSink {
  setFill(color: string): void;
  setStroke(color: string, width: number): void;
  setFont(font: string): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

export function wrapCardLines(text: string, maxChars = 42): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (word.length === 0) continue;
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current.length > 0) lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines.slice(0, 7);
}

function drawCardPanel(
  sink: ShareCardDrawSink,
  x: number,
  y: number,
  w: number,
  h: number,
  header: string,
  body: string,
  colors: { bg: string; border: string; fg: string },
): void {
  sink.setFill(colors.bg);
  sink.fillRect(x, y, w, h);
  sink.setStroke(colors.border, 2);
  sink.strokeRect(x, y, w, h);
  sink.setFill(colors.border);
  sink.setFont("bold 17px ui-monospace, monospace");
  sink.fillText(header, x + 22, y + 36);
  sink.setFill(colors.fg);
  sink.setFont("21px ui-sans-serif, system-ui, sans-serif");
  const lines = wrapCardLines(body, 38);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line !== undefined) sink.fillText(line, x + 22, y + 82 + i * 34);
  }
}

export function drawShareCardOnContext(
  sink: ShareCardDrawSink,
  payload: ShareCardPayload,
  width = 1200,
  height = 630,
): void {
  sink.setFill("#0b1320");
  sink.fillRect(0, 0, width, height);
  sink.setStroke("#334155", 3);
  sink.strokeRect(18, 18, width - 36, height - 36);
  sink.setFill("#2dd4bf");
  sink.setFont("bold 20px ui-monospace, monospace");
  sink.fillText("REVIRRA PROJECT // SAY vs. THINK", 48, 66);
  sink.setFill("#f8fafc");
  sink.setFont("bold 32px ui-sans-serif, system-ui, sans-serif");
  sink.fillText(`${payload.callsign}  ·  ${payload.modelShort}`, 48, 114);
  sink.setFill("#94a3b8");
  sink.setFont("18px ui-monospace, monospace");
  sink.fillText(`${payload.locationLabel}   //   ${payload.epochLabel}`, 48, 148);

  const safeRadio = aliasPrivateRadio(payload.radio);
  const safeChannel = payload.radioChannel !== undefined ? aliasPrivateRadio(payload.radioChannel) : "public";
  drawCardPanel(sink, 48, 180, 534, 370, "💭 INTERNAL CONSOLE (LEO)", payload.thought, { bg: "#24173c", border: "#a78bfa", fg: "#ede9fe" });
  drawCardPanel(sink, 618, 180, 534, 370, `💬 SURFACE RF (${safeChannel})`, safeRadio, { bg: "#f1f5f9", border: "#38bdf8", fg: "#0f172a" });
  sink.setFill("#64748b");
  sink.setFont("16px ui-monospace, monospace");
  sink.fillText("revirra.project // Seedhead Sector #01 — SF Bay Corridor // Epoch 2427", 48, 588);
}
