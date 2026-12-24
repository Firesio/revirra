/** Makes the picture and the link somebody sends on. */

import type { DirectiveRecord, TaleView, UnitView } from "../types.js";
import { linkUrl, storyUrl } from "../url-state.js";
import { exportShareCardPng, exportTaleCardPng } from "./share-card-export.js";
import type { ShareCard } from "./use-ui.js";

export interface Said {
  readonly callsign?: string | undefined;
  readonly place: string;
  readonly epochLabel?: string | undefined;
  readonly thought: string;
  readonly radio: string;
  readonly radioChannel?: string | undefined;
}

type Show = (card: ShareCard) => void;

/** `robot` is who the link beside the card leads to, if it is still on the ground. */
export function shareSaid(show: Show, units: readonly UnitView[], robot: string | undefined, said: Said): void {
  const { callsign = "A robot", epochLabel = "", radioChannel, ...rest } = said;
  const image = exportShareCardPng({ ...rest, callsign, epochLabel, isPrivate: radioChannel !== undefined && /private|node/i.test(radioChannel) });
  if (!image) return;
  const isThere = units.some((u) => u.unitId === robot);
  show({
    image, title: "Said and thought", alt: "What the robot said beside what it thought", fileName: "revirra-say-vs-think.png",
    linkLabel: isThere ? "Link to this robot" : "Link to Revirra", link: linkUrl(window.location.origin, isThere ? robot ?? null : null),
  });
}

/** An order beside the answer to it. */
export function shareAnswer(show: Show, { unitId, callsign, place }: UnitView, order: DirectiveRecord): void {
  const image = exportShareCardPng({ callsign, place, epochLabel: order.sentAt, thought: order.text, radio: order.reason, headings: { top: "REVIRRA // ASKED AND ANSWERED", left: "WHAT IT WAS TOLD", right: "WHAT IT ANSWERED" } });
  if (image) show({ image, title: "Asked and answered", alt: "What the robot was told beside what it answered", fileName: "revirra-answer.png", linkLabel: "Link to this robot", link: linkUrl(window.location.origin, unitId) });
}

export function shareTale(show: Show, tale: TaleView): void {
  const image = exportTaleCardPng(tale);
  if (image) show({ image, title: "Share this story", alt: tale.title, fileName: `revirra-${tale.id}.png`, linkLabel: "Link to this story", link: storyUrl(window.location.origin, tale.id) });
}
