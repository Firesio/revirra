/** What a chassis hears back: its telemetry, then outside radio traffic fenced as untrusted. */

import { wrapUntrustedRf } from "@revirra/kernel";
import type { McpTelemetryDelta } from "./types.ts";

export function formatDeltaBlock(delta: McpTelemetryDelta): string {
  const fencedRf = delta.rf_messages.map((m) => wrapUntrustedRf(m.src, m.body));
  return [delta.telemetry, ...fencedRf].filter((s) => s.length > 0).join("\n");
}
