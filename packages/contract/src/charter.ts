/** How the charter is going: what was finished, by whom, and the chronicle of the day. */

import * as z from "zod/mini";
import { openName, type DeepReadonly } from "./common.ts";

export const recap = z.object({
  buildsCompleted: z.array(z.string()),
  refusals: z.array(z.object({ callsign: z.string(), status: openName<"ACCEPT" | "DEFER" | "MODIFY" | "DECLINE">(), reason: z.string() })),
});

export const compact = z.object({ gridTag: z.string(), nodeIds: z.array(z.string()), habitableKm2: z.number() });

export const nodeMilestone = z.object({ nodeId: z.string(), id: z.string(), label: z.string(), epochLabel: z.string() });

export const globalFeedItem = z.object({ id: z.string(), epochLabel: z.string(), nodeId: z.string(), callsign: z.string(), message: z.string() });

export const plateTally = z.object({ inscribed: z.number(), copies: z.number(), editedCopies: z.number(), crossNodeCopies: z.number() });

export const chronicle = z.object({
  dayNumber: z.number(),
  headline: z.string(),
  summaryParagraph: z.string(),
  nodeStandings: z.array(z.object({
    nodeLabel: z.string(),
    refusals: z.number(),
    title: z.optional(z.string()),
    habitableKm2: z.optional(z.number()),
    cleanRun: z.optional(z.boolean()),
  })),
});

export type CompactView = DeepReadonly<z.infer<typeof compact>>;
export type NodeMilestoneView = DeepReadonly<z.infer<typeof nodeMilestone>>;
export type GlobalFeedItem = DeepReadonly<z.infer<typeof globalFeedItem>>;
export type PlateTallyView = DeepReadonly<z.infer<typeof plateTally>>;
export type ChronicleView = DeepReadonly<z.infer<typeof chronicle>>;
