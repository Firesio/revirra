/** What a chassis hears back: its telemetry, its operator's requests, then outside radio fenced as untrusted. */

import { wrapOperatorPacket, wrapUntrustedRf } from "@revirra/kernel";
import type { McpTelemetryDelta } from "./types.ts";

export function formatDeltaBlock(delta: McpTelemetryDelta): string {
  const orders = (delta.operator_packets ?? []).map((p) => wrapOperatorPacket(p.id, p.from, p.body));
  const fencedRf = delta.rf_messages.map((m) => wrapUntrustedRf(m.src, m.body));
  return [delta.telemetry, ...orders, ...fencedRf].filter((s) => s.length > 0).join("\n");
}
