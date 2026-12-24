/** What robots did, thought and said, as people are told it: single moments, and whole stories. */

import * as z from "zod/mini";
import { latLon, openName, type DeepReadonly } from "./common.ts";

/** A robot's own words, as they were. */
export const words = z.object({ who: z.string(), text: z.string(), how: openName<"thought" | "said">() });

export const moment = z.object({
  ...latLon.shape,
  id: z.string(),
  kind: openName<"lost" | "revived" | "refused" | "harm" | "trade" | "collected" | "taken" | "woken" | "gift" | "charge" | "turned_back" | "stranded" | "fell" | "upgraded" | "built" | "talked">(),
  epochMin: z.number(),
  epochLabel: z.string(),
  title: z.string(),
  /** What the instruments read then. */
  fact: z.optional(z.string()),
  unitId: z.optional(z.string()),
  callsign: z.optional(z.string()),
  words: z.optional(words),
  /** What led up to it. */
  before: z.optional(words),
});

/** Something a robot set out to do after it had answered an order. */
export const deed = z.object({ text: z.string(), epochLabel: z.string() });

/** Where a robot stands now, as somebody would say it: the sentence goes on from its call sign. */
export const plight = z.object({
  kind: openName<"no_power" | "in_fog" | "cannot_reach" | "fog_ahead" | "low_power" | "worn_hull">(),
  text: z.string(),
  /** World minute at which it comes true or runs out, where that is known. */
  untilMin: z.optional(z.number()),
});

const member = z.object({ unitId: z.string(), callsign: z.string(), color: z.string() });

/** One story in a list. */
export const tale = z.object({
  id: z.string(),
  title: z.string(),
  theme: openName<"trouble" | "refusal" | "vault" | "deal" | "harm">(),
  /** `open` goes on, `stranded` waits for somebody, `quiet` simply ended. */
  ending: openName<"lost" | "saved" | "out" | "stranded" | "open" | "quiet">(),
  /** Whom it is about comes first. */
  cast: z.array(member),
  /** Everybody in it belongs to one node. */
  isWithin: z.boolean(),
  openedLabel: z.string(),
  lastMin: z.number(),
  lastLabel: z.string(),
  /** The line that says most about it. */
  quote: z.optional(words),
  scenes: z.number(),
});

const scene = z.object({
  ...latLon.shape,
  id: z.string(),
  kind: openName<
    | "trouble" | "said" | "went_on" | "recovered" | "vault_left" | "vault_stripped" | "refused" | "trade" | "gift" | "collected" | "taken" | "harm"
    | "charge" | "woken" | "turned_back" | "stranded" | "lost" | "built" | "upgraded" | "revived"
  >(),
  epochMin: z.number(),
  epochLabel: z.string(),
  place: z.string(),
  title: z.string(),
  fact: z.optional(z.string()),
  unitId: z.optional(z.string()),
  words: z.optional(words),
  before: z.optional(words),
});

/** `/cdn/stories/<id>.json`: a whole story, scene by scene. */
export const taleDetailSchema = z.object({
  ...tale.shape,
  told: z.array(scene),
  /** What has become of everybody in it. */
  now: z.array(z.object({ ...member.shape, text: z.string() })),
});

export type WordsView = DeepReadonly<z.infer<typeof words>>;
export type MomentView = DeepReadonly<z.infer<typeof moment>>;
export type DeedView = DeepReadonly<z.infer<typeof deed>>;
export type PlightView = DeepReadonly<z.infer<typeof plight>>;
export type TaleView = DeepReadonly<z.infer<typeof tale>>;
export type TaleDetail = DeepReadonly<z.infer<typeof taleDetailSchema>>;
export type SceneView = TaleDetail["told"][number];
