import type { RfPacket, WorldState } from "../types/index";

export const MAX_SHARED_H3 = 6;

/** Keeps only unique H3 keys present in the world, capped at MAX_SHARED_H3. */
export function resolveSharedH3(
  state: WorldState,
  raw: readonly string[] | undefined,
): string[] {
  const out: string[] = [];
  for (const key of raw ?? []) {
    if (out.length >= MAX_SHARED_H3) {
      break;
    }
    if (typeof key === "string" && state.cells[key] !== undefined && !out.includes(key)) {
      out.push(key);
    }
  }
  return out;
}

export function sharedH3Field(sharedH3: readonly string[]): Pick<RfPacket, "sharedH3"> {
  return sharedH3.length > 0 ? { sharedH3 } : {};
}

export interface RfEventDataInput {
  readonly scope: RfPacket["scope"];
  readonly channel: string;
  readonly message: string;
  readonly recipientIds: readonly string[];
  readonly sharedH3: readonly string[];
}

export function buildRfEventData(
  input: RfEventDataInput,
): Record<string, string | number | boolean | readonly string[]> {
  return {
    scope: input.scope,
    channel: input.channel,
    message: input.message,
    recipients: input.recipientIds.length,
    recipientIds: [...input.recipientIds],
    ...(input.sharedH3.length > 0 ? { sharedH3: [...input.sharedH3] } : {}),
  };
}
