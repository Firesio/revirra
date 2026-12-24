/** `/api/sponsor/home`: what an owner finds on coming back to their own node. */

import * as z from "zod/mini";
import { latLon, openName, type DeepReadonly } from "./common.ts";
import { deed, moment, words, type MomentView, type WordsView } from "./told.ts";
import { structureTemplateName } from "./world.ts";

const building = z.object({
  ...latLon.shape,
  structureId: z.string(),
  template: structureTemplateName,
  status: openName<"IN_PROGRESS" | "OPERATIONAL" | "FAULTED">(),
  /** Not there yet when the owner left. */
  isNew: z.boolean(),
  /** Stood there then, and does no longer. */
  isGone: z.optional(z.boolean()),
  builtBy: z.optional(z.string()),
  builtAt: z.optional(z.string()),
  words: z.optional(words),
});

/** Something that is not settled yet. */
const open = z.object({
  ...latLon.shape,
  id: z.string(),
  kind: openName<"no_power" | "supply_pod" | "broken" | "building" | "offer">(),
  title: z.string(),
  detail: z.optional(z.string()),
  /** World minute at which it is decided, where that is known. */
  dueMin: z.optional(z.number()),
});

/** What the owner told them: the mission each came down with, and orders since. */
const told = z.object({
  id: z.string(),
  text: z.string(),
  /** Everybody the same words went to. */
  to: z.array(z.object({
    callsign: z.string(),
    /** Only orders have one. `ON_ITS_WAY` has not reached the robot yet. */
    status: z.optional(openName<"ON_ITS_WAY" | "PENDING" | "ACCEPT" | "DEFER" | "MODIFY" | "DECLINE">()),
    reason: z.optional(z.string()),
    /** What it did after that answer, oldest first. */
    then: z.optional(z.array(deed)),
  })),
});

export const homeSchema = z.object({
  epochMin: z.number(),
  /** World minute the owner was last here; missing on a first visit. */
  sinceMin: z.optional(z.number()),
  moments: z.array(moment),
  /** How many more there were. */
  moreMoments: z.number(),
  /** What stands on top: always one of the owner's own robots speaking. */
  headline: z.optional(z.object({ ...words.shape, epochLabel: z.string() })),
  buildings: z.array(building),
  open: z.array(open),
  told: z.array(told),
});

export type HomeView = DeepReadonly<z.infer<typeof homeSchema>>;
export type HomeMomentView = MomentView;
export type HomeBuildingView = HomeView["buildings"][number];
export type HomeOpenView = HomeView["open"][number];
export type HomeToldView = HomeView["told"][number];
export type HomeListenerView = HomeToldView["to"][number];
export type HomeWordsView = WordsView;
