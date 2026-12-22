import type { WorldState } from "../types/index";

/** True on the one step that crosses a multiple of `intervalMin`; lets slow physics run in coarse steps. */
export function crossedInterval(state: WorldState, stepMin: number, intervalMin: number): boolean {
  const now = Math.floor(state.clock.epochMin / intervalMin);
  return now !== Math.floor((state.clock.epochMin - stepMin) / intervalMin);
}
