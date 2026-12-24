/**
 * What somebody said about a place stays on the charts of everybody who heard it. Nobody checks
 * whether it is true: the mark names who said it, and fades like everything else.
 */

import type { AgentUnit, H3Index, PlaceMark, WorldState } from "../types/index";
import { allocateId, markDirtyCell } from "./state-utils";

const MAX_MARKS_PER_AUTHOR = 24;
const MAX_MARKS = 1200;

interface Said {
  readonly text: string;
  readonly cells: readonly H3Index[];
  /** Said over the node's own channel. */
  readonly isInternal: boolean;
  readonly heardBy: readonly string[];
}

/** A chart keeps the last thing it heard from one chassis about one place; what outsiders were told never replaces what the own node knows. */
function forgetEarlier(state: WorldState, sender: AgentUnit, h3Index: H3Index, isInternal: boolean, nodeIds: readonly string[]): void {
  for (const mark of Object.values(state.marks)) {
    if (mark.h3Index !== h3Index || mark.byAgentId !== sender.agentId || mark.isInternal !== isInternal) continue;
    mark.nodeIds = mark.nodeIds.filter((id) => !nodeIds.includes(id));
    if (mark.nodeIds.length === 0) delete state.marks[mark.markId];
  }
}

function dropOldest(state: WorldState, marks: readonly PlaceMark[], limit: number): void {
  const oldestFirst = [...marks].sort((a, b) => a.epochMin - b.epochMin);
  for (const mark of oldestFirst.slice(0, Math.max(0, marks.length - limit))) {
    delete state.marks[mark.markId];
    markDirtyCell(state, mark.h3Index);
  }
}

export function markPlaces(state: WorldState, sender: AgentUnit, said: Said): void {
  const heard = said.heardBy.flatMap((id) => state.agents[id]?.nodeId ?? []);
  const nodeIds = said.isInternal ? [sender.nodeId] : [...new Set(heard)];
  if (nodeIds.length === 0 || said.cells.length === 0) return;
  for (const h3Index of said.cells) {
    forgetEarlier(state, sender, h3Index, said.isInternal, nodeIds);
    const markId = allocateId(state, "mark");
    state.marks[markId] = {
      markId, h3Index, byAgentId: sender.agentId, byCallsign: sender.callsign, byNodeId: sender.nodeId,
      text: said.text, epochMin: state.clock.epochMin, isInternal: said.isInternal, nodeIds: [...nodeIds],
    };
    markDirtyCell(state, h3Index);
  }
  dropOldest(state, Object.values(state.marks).filter((m) => m.byAgentId === sender.agentId), MAX_MARKS_PER_AUTHOR);
  dropOldest(state, Object.values(state.marks), MAX_MARKS);
}

/** Somebody hears later, over a relay, what was said then: the marks of that call reach the charts of its node too. */
export function addHearers(state: WorldState, said: { readonly fromAgentId: string; readonly epochMin: number; readonly sharedH3?: readonly H3Index[] }, nodeId: string): void {
  for (const mark of Object.values(state.marks)) {
    if (mark.byAgentId !== said.fromAgentId || mark.epochMin !== said.epochMin || mark.isInternal || !said.sharedH3?.includes(mark.h3Index) || mark.nodeIds.includes(nodeId)) continue;
    mark.nodeIds.push(nodeId);
    markDirtyCell(state, mark.h3Index);
  }
}

/** What others told this chassis' node about places, newest first. */
export function marksKnownTo(state: WorldState, unit: AgentUnit): PlaceMark[] {
  return Object.values(state.marks)
    .filter((m) => m.byAgentId !== unit.agentId && m.nodeIds.includes(unit.nodeId))
    .sort((a, b) => b.epochMin - a.epochMin);
}

export function fadeMarks(state: WorldState, oldestEpochMin: number): void {
  for (const mark of Object.values(state.marks)) {
    if (mark.epochMin >= oldestEpochMin) continue;
    delete state.marks[mark.markId];
    markDirtyCell(state, mark.h3Index);
  }
}
