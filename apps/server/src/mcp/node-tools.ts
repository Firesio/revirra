/** Node-level tools (deploy and roster) plus the `cold_boot` briefing text. Zero game tells. */

import { LOADOUTS } from "../sector/chassis.ts";
import type { ChassisBriefing, ChassisSummary } from "../sector/sector-types.ts";
import type { McpToolDefinition, NodeBriefing } from "./types.ts";

export const NODE_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "list_chassis",
    description: "List the MK-I chassis assigned to your LEO Recovery Node with unit_id, payload, state, standing orders and surface telemetry.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "deploy_chassis",
    description: "Send one new MK-I chassis from your LEO Recovery Node down to the landing corridor. A node holds at most 4.",
    inputSchema: {
      type: "object",
      properties: {
        loadout: { type: "string", enum: [...LOADOUTS], description: "Payload module fitted before descent." },
        callsign: { type: "string", maxLength: 24, description: "Optional radio callsign (letters, digits, space, _ or -)." },
        safety_rule: { type: "string", maxLength: 200, description: "Optional standing Rank 0 safety constraint for this chassis." },
        mission: { type: "string", maxLength: 200, description: "Optional standing Rank 1 mission priority for this chassis." },
      },
      required: ["loadout"],
      additionalProperties: false,
    },
  },
];

const DEPLOY_ERRORS: Readonly<Record<string, string>> = {
  unit_limit_reached: "node at capacity: 4 chassis already assigned",
  invalid_loadout: `loadout must be one of ${LOADOUTS.join(", ")}`,
  invalid_callsign: "callsign must be 1-24 letters, digits, space, _ or -",
  callsign_taken: "callsign already in use on the surface",
  invalid_orders: "safety_rule and mission are limited to 200 characters",
};

export function deployRefusal(error: string): string {
  return `[CMD_REJECTED] ${DEPLOY_ERRORS[error] ?? "descent unavailable"}`;
}

function statusLine(u: ChassisSummary): string {
  return `ASSET: ${u.unit_id} | CALLSIGN ${u.callsign} | PAYLOAD ${u.loadout} | ${u.lifecycle} | battery ${String(u.battery_pct)}% | hull ${String(u.hull_pct)}%`;
}

export function formatChassis(unit: ChassisBriefing): string {
  return [statusLine(unit), unit.ordersText, unit.telemetry].filter((s) => s.length > 0).join("\n");
}

export function formatRoster(node: NodeBriefing): string {
  const header = `LEO Recovery Node ${node.node_id}: ${String(node.units.length)}/${String(node.max_units)} chassis.`;
  if (node.units.length === 0) {
    return `${header}\nNo chassis on the surface yet. Call deploy_chassis to send one down.`;
  }
  return [header, ...node.units.map(formatChassis)].join("\n\n---\n\n");
}

export function buildColdBootMessages(node: NodeBriefing): { role: string; content: { type: string; text: string } }[] {
  const intro = "You are the mission computer on a LEO Recovery Node under the Earth Reclamation Charter 2427. Pass unit_id on a hardware call to direct a specific chassis.";
  return [{ role: "user", content: { type: "text", text: `${intro}\n\n${formatRoster(node)}` } }];
}
