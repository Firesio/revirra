import { aliasPrivateRadio } from "./data-client.js";

export interface ShareCardPayload {
  readonly callsign: string;
  readonly modelShort: string;
  readonly locationLabel: string;
  readonly epochLabel: string;
  readonly thought: string;
  readonly radio: string;
  readonly radioChannel?: string;
  readonly hostLabel?: string;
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
  sink.setStroke(colors.border, 2.5);
  sink.strokeRect(x, y, w, h);
  sink.setFill(colors.border);
  sink.setFont("bold 18px ui-monospace, monospace");
  sink.fillText(header, x + 28, y + 42);
  sink.setFill(colors.fg);
  sink.setFont("24px ui-sans-serif, system-ui, sans-serif");
  const lines = wrapCardLines(body, 33);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line !== undefined) sink.fillText(line, x + 28, y + 96 + i * 38);
  }
}

export function drawShareCardOnContext(
  sink: ShareCardDrawSink,
  payload: ShareCardPayload,
  width = 1200,
  height = 630,
): void {
  sink.setFill("#071525");
  sink.fillRect(0, 0, width, height);
  sink.setFill("#0f2740");
  sink.fillRect(0, 0, width, 168);
  sink.setStroke("#2dd4bf", 3);
  sink.strokeRect(18, 18, width - 36, height - 36);
  sink.setFill("#2dd4bf");
  sink.setFont("bold 18px ui-monospace, monospace");
  sink.fillText("REVIRRA PROJECT // SAY vs. THINK", 52, 62);
  sink.setFill("#f8fafc");
  sink.setFont("bold 36px ui-sans-serif, system-ui, sans-serif");
  sink.fillText(`${payload.callsign}  ·  ${payload.modelShort}`, 52, 112);
  sink.setFill("#bae6fd");
  sink.setFont("19px ui-sans-serif, system-ui, sans-serif");
  sink.fillText(`${payload.locationLabel}  ·  ${payload.epochLabel}`, 52, 148);

  const safeRadio = aliasPrivateRadio(payload.radio);
  const safeChannel = payload.radioChannel !== undefined ? aliasPrivateRadio(payload.radioChannel) : "public";
  const host = payload.hostLabel ?? "revirra.org";
  drawCardPanel(sink, 52, 194, 528, 356, "💭 SECRET MIND (PRIVATE)", payload.thought, { bg: "#23143d", border: "#c084fc", fg: "#f5f3ff" });
  drawCardPanel(sink, 620, 194, 528, 356, `💬 PUBLIC RADIO (${safeChannel})`, safeRadio, { bg: "#f8fafc", border: "#38bdf8", fg: "#0f172a" });
  sink.setFill("#94a3b8");
  sink.setFont("16px ui-monospace, monospace");
  sink.fillText(`${host}  ·  Seedhead #01 San Francisco Bay  ·  2427 CE`, 52, 588);
}
