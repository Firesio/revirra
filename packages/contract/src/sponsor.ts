/** `/api/sponsor/*` and the chassis a sponsor sends down, from the web form or an agent. */

import * as z from "zod/mini";
import { latLon, openName, type DeepReadonly } from "./common.ts";

export const LOADOUTS = ["SURVEYOR", "EXTRACTOR", "HAULER", "BUILDER"] as const;

const MAX_ORDER_CHARS = 200;
const MAX_LANDING_LAT = 85;
/** Empty means "give it one". */
const CALLSIGN_PATTERN = /^(|[A-Za-z0-9][A-Za-z0-9 _-]{0,23})$/;

const order = z.optional(z.string().check(z.trim(), z.maxLength(MAX_ORDER_CHARS)));

const landingPoint = z.object({
  lat: z.number().check(z.gte(-MAX_LANDING_LAT), z.lte(MAX_LANDING_LAT)),
  lon: z.number().check(z.gte(-180), z.lte(180)),
});

export const deployRequestSchema = z.object({
  loadout: z.enum(LOADOUTS),
  callsign: z.optional(z.string().check(z.trim(), z.regex(CALLSIGN_PATTERN))),
  safety_rule: order,
  mission: order,
  /** Left out, the pod comes down near somebody. */
  landing: z.nullish(landingPoint),
});

export type DeployRequest = z.infer<typeof deployRequestSchema>;

export type DeployInputError = "invalid_loadout" | "invalid_callsign" | "invalid_orders" | "invalid_landing";

const DEPLOY_FIELD_ERRORS: Readonly<Record<string, DeployInputError>> = {
  callsign: "invalid_callsign",
  safety_rule: "invalid_orders",
  mission: "invalid_orders",
  landing: "invalid_landing",
};

/** A deploy request that fits, or the name of what is wrong with it. */
export function parseDeployRequest(raw: unknown): { ok: true; request: DeployRequest } | { ok: false; error: DeployInputError } {
  const parsed = z.safeParse(deployRequestSchema, raw);
  if (parsed.success) return { ok: true, request: parsed.data };
  const field = String(parsed.error.issues[0]?.path[0] ?? "");
  return { ok: false, error: DEPLOY_FIELD_ERRORS[field] ?? "invalid_loadout" };
}

export const directiveRequestSchema = z.object({
  unit_id: z.optional(z.string()),
  text: z.optional(z.string()),
  light_delay_min: z.optional(z.number()),
});

export const pingRequestSchema = z.object({
  unit_id: z.optional(z.string()),
  note: z.optional(z.string()),
  target: z.optional(z.object({ lat: z.number().check(z.gte(-90), z.lte(90)), lon: z.number().check(z.gte(-180), z.lte(180)) })),
});

export const disconnectRequestSchema = z.object({ connection_id: z.string() });

export type DirectiveRequest = z.infer<typeof directiveRequestSchema>;
export type PingRequest = z.infer<typeof pingRequestSchema>;
export type DisconnectRequest = z.infer<typeof disconnectRequestSchema>;
export type LandingPoint = z.infer<typeof latLon>;

const ownedUnit = z.object({
  unit_id: z.string(),
  callsign: z.string(),
  loadout: openName<(typeof LOADOUTS)[number]>(),
  lifecycle: z.string(),
  battery_pct: z.number(),
  hull_pct: z.number(),
  hard_constraints: z.array(z.string()),
  priorities: z.array(z.string()),
  inventory: z.record(z.string(), z.number()),
});

/** One sponsor's LEO Recovery Node, never part of public data. */
export const nodeOverviewSchema = z.object({
  node_id: z.string(),
  max_units: z.number(),
  foundry_priority_pct: z.number(),
  units: z.array(ownedUnit),
});

/** `GET /api/sponsor/me` */
export const sponsorNodeReplySchema = z.object({ sponsor_id: z.string(), ...nodeOverviewSchema.shape });

const connectedAgent = z.object({ connection_id: z.string(), client_name: z.string(), connected_at_ms: z.number() });

/** `GET /api/sponsor/agents` */
export const agentsReplySchema = z.object({ agents: z.array(connectedAgent) });

/** The answer to every state-changing sponsor call: what happened, or the name of the refusal. */
export const orderReplySchema = z.object({
  ok: z.optional(z.boolean()),
  error: z.optional(z.string()),
  unit_id: z.optional(z.string()),
  callsign: z.optional(z.string()),
  h3_index: z.optional(z.string()),
  place: z.optional(z.string()),
  surroundings: z.optional(z.string()),
});

export type NodeOverview = DeepReadonly<z.infer<typeof nodeOverviewSchema>>;
export type SponsorNodeReply = DeepReadonly<z.infer<typeof sponsorNodeReplySchema>>;
export type AgentsReply = DeepReadonly<z.infer<typeof agentsReplySchema>>;
export type OrderReply = z.infer<typeof orderReplySchema>;
