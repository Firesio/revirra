/** The picture of a story for sending to somebody: its name, its strongest line and how it ended. */

import { type ShareCardDrawSink, wrapCardLines } from "./share-card.js";
import { readableWords } from "./speech.js";
import { endingOf } from "./tale.js";
import type { TaleView } from "./types.js";

const SANS = "ui-sans-serif, system-ui, sans-serif";
const LEFT = 64;
const TITLE_CHARS = 34;
const QUOTE_CHARS = 52;
const MAX_QUOTE_LINES = 5;
const ENDING_COLOR = { lost: "#f87171", good: "#2dd4bf", open: "#fcd34d" } as const;

function drawQuote(sink: ShareCardDrawSink, quote: NonNullable<TaleView["quote"]>, top: number): void {
  const isThought = quote.how !== "said"; const accent = isThought ? "#a78bfa" : "#38bdf8";
  const all = wrapCardLines(`“${readableWords(quote)}”`, QUOTE_CHARS); const lines = all.slice(0, MAX_QUOTE_LINES);
  sink.setFill(accent);
  sink.fillRect(LEFT, top, 5, 62 + lines.length * 42);
  sink.setFont(`bold 22px ${SANS}`);
  sink.fillText(isThought ? `${quote.who} thought, unheard by the others` : `${quote.who} said over the radio`, LEFT + 28, top + 26);
  sink.setFill(isThought ? "#ddd6fe" : "#f1f5f9");
  sink.setFont(`30px ${SANS}`);
  lines.forEach((line, i) => { sink.fillText(all.length > lines.length && i === lines.length - 1 ? `${line} …` : line, LEFT + 28, top + 74 + i * 42); });
}

export function drawTaleCard(sink: ShareCardDrawSink, tale: Pick<TaleView, "title" | "ending" | "quote" | "cast" | "lastLabel">, host: string, width = 1200, height = 630): void {
  sink.setFill("#07090d");
  sink.fillRect(0, 0, width, height);
  // The colours of those in it, along the top edge.
  tale.cast.forEach((c, i) => { sink.setFill(c.color); sink.fillRect((width / tale.cast.length) * i, 0, width / tale.cast.length, 10); });
  const title = wrapCardLines(tale.title, TITLE_CHARS).slice(0, 2);
  sink.setFill("#f1f5f9");
  sink.setFont(`bold 56px ${SANS}`);
  title.forEach((line, i) => { sink.fillText(line, LEFT, 104 + i * 64); });
  const below = 104 + title.length * 64;
  const ending = endingOf(tale);
  sink.setFill(ending ? ENDING_COLOR[ending.tone] : "#94a3b8");
  sink.setFont(`bold 24px ${SANS}`);
  sink.fillText([ending?.label, tale.lastLabel].filter(Boolean).join("  ·  "), LEFT, below - 14);
  if (tale.quote) drawQuote(sink, tale.quote, below + 28);
  sink.setFill("#94a3b8");
  sink.setFont(`20px ${SANS}`);
  sink.fillText(`${host}  ·  Every robot here is driven by somebody’s own AI. This really happened.`, LEFT, height - 40);
}
