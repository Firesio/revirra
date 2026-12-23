/** The public snapshot of the whole Earth and the small updates sent to viewers. */

import { frontKindName, type WorldDiff, type WorldView } from "@revirra/contract";
import * as z from "zod/mini";
import { computeHabitableStats, type AgentUnit, type StructureInstance, type WorldState } from "@revirra/kernel";
import { holdsSlot } from "./chassis.ts";
import { cellCentre, regionOf } from "./earth-grid.ts";
import { publicText } from "./public-text.ts";
import type { ViewerContext } from "./viewer.ts";
import { epochLabel } from "./viewer-text.ts";
import { buildCharterFields } from "./web-charter.ts";
import { projectGround } from "./web-ground.ts";
import { buildChronicle, buildHighlights, buildRefusals } from "./web-highlights.ts";
import { projectWrecks, summarizeUnit } from "./web-units.ts";

const MAX_TICKER = 8;
/** Changed ground is repeated this long: a viewer may have loaded it from the cache a moment earlier. */
const GROUND_REPEAT_MS = 60_000;

function buildTicker({ log }: ViewerContext): WorldView["ticker"] {
  // A chassis may speak several times within one sub-tick: each message needs an id of its own.
  const spoken = new Map<string, number>();
  const numbered = log.transmissions.map((t) => {
    const moment = `tx-${String(t.subtick)}-${t.fromUnitId}`;
    const nth = (spoken.get(moment) ?? 0) + 1;
    spoken.set(moment, nth);
    return { t, id: `${moment}-${String(nth)}` };
  });
  return numbered.slice(-MAX_TICKER).reverse().map(({ t, id }) => ({
    id,
    epochLabel: epochLabel(t.epochMin),
    text: `${t.fromCallsign}: ${publicText(t.message)}`,
    unitId: t.fromUnitId,
    severity: /alert|storm|warn/i.test(t.message) ? "warn" : "info",
  }));
}

function projectFronts(state: WorldState): WorldView["fronts"] {
  return state.activeEvents
    .filter((e) => (e.activeEmitted || e.precursorEmitted) && !e.endedEmitted)
    .map((e) => ({ id: e.eventId, kind: z.parse(frontKindName, e.kind), ...e.area, isActive: e.activeEmitted }));
}

/** `null` once the pod is picked up or while none is announced. */
function projectSupplyDrop({ state, placeOf }: ViewerContext): WorldView["supplyDrop"] {
  if (!state.supplyDrop) return null;
  const { h3Index, landsAtEpochMin } = state.supplyDrop;
  return { ...cellCentre(h3Index), landsAtEpochMin, place: placeOf(h3Index) };
}

/** Where on Earth something is going on, for the globe and for loading charted ground. */
function projectRegions({ state, charted, placeOf }: ViewerContext): WorldView["regions"] {
  const regions = new Map<string, { chartedCells: number; units: number; structures: number; living: number; at: string }>();
  const entry = (h3: string) => {
    const id = regionOf(h3);
    const found = regions.get(id) ?? { chartedCells: 0, units: 0, structures: 0, living: 0, at: h3 };
    regions.set(id, found);
    return found;
  };
  for (const h3 of charted) entry(h3).chartedCells += 1;
  for (const cell of Object.values(state.cells)) if (cell.isGreenHex) entry(cell.h3Index).living += 1;
  for (const s of Object.values(state.structures)) entry(s.h3Index).structures += 1;
  for (const unit of shownChassis(state)) Object.assign(entry(unit.h3Index), { units: entry(unit.h3Index).units + 1, at: unit.h3Index });
  return [...regions].map(([id, { at, ...counts }]) => ({ id, ...cellCentre(at), place: placeOf(at), ...counts }));
}

const shownChassis = (state: WorldState): AgentUnit[] => Object.values(state.agents).filter((a) => holdsSlot(state, a));

function countByTemplate(structures: readonly StructureInstance[]): string[] {
  const totals = new Map<string, number>();
  for (const s of structures) if (s.status === "OPERATIONAL") totals.set(s.template, (totals.get(s.template) ?? 0) + 1);
  return [...totals].map(([template, n]) => (n > 1 ? `${template} ×${String(n)}` : template));
}

function buildClock(state: WorldState): Pick<WorldView, "epochMin" | "subtick"> {
  return { epochMin: state.clock.epochMin, subtick: state.clock.subtickCount };
}

export function buildWorldSnapshot(ctx: ViewerContext): WorldView {
  const { state, log } = ctx;
  const stats = computeHabitableStats(state);
  return {
    ...buildClock(state),
    ...buildCharterFields(state, log, stats),
    livingCells: Object.values(state.cells).filter((c) => c.isGreenHex).length,
    plateTally: state.plateTally,
    units: shownChassis(state).map((a) => summarizeUnit(a, ctx)),
    wrecks: projectWrecks(state),
    fronts: projectFronts(state),
    regions: projectRegions(ctx),
    supplyDrop: projectSupplyDrop(ctx),
    ticker: buildTicker(ctx),
    highlights: buildHighlights(state, log),
    chronicle: buildChronicle(state, log, stats),
    recap: { buildsCompleted: countByTemplate(Object.values(state.structures)), refusals: buildRefusals(state) },
  };
}

type LiveLists = Pick<WorldDiff, "unitIds" | "wrecks" | "fronts" | "supplyDrop" | "ticker" | "highlights">;

/** Short lists, sent again as a whole when anything in them changed. */
function liveLists(ctx: ViewerContext): LiveLists {
  return {
    unitIds: shownChassis(ctx.state).map((a) => a.agentId),
    wrecks: projectWrecks(ctx.state),
    fronts: projectFronts(ctx.state),
    supplyDrop: projectSupplyDrop(ctx),
    ticker: buildTicker(ctx),
    highlights: buildHighlights(ctx.state, ctx.log).slice(0, 6),
  };
}

/**
 * The live stream carries only what changed. A viewer starts from the cached snapshot and says
 * how old it is, so the full picture never has to go through the socket.
 */
export class WorldDiffFeed {
  private readonly units = new Map<string, { json: string; changedAt: number }>();
  private readonly lists = new Map<string, string>();
  private readonly ground = new Map<string, number>();

  /** Marks ground whose public view may differ from what viewers have. */
  touchGround(cells: Iterable<string>, nowMs: number): void {
    for (const h3 of cells) this.ground.set(h3, nowMs);
  }

  /** Chassis that differ from what was sent after sub-tick `since`. */
  private changedUnits(ctx: ViewerContext, since: number): WorldView["units"] {
    const { subtickCount } = ctx.state.clock;
    return shownChassis(ctx.state).flatMap((a) => {
      const unit = summarizeUnit(a, ctx);
      const json = JSON.stringify(unit);
      const known = this.units.get(a.agentId);
      if (known?.json !== json) this.units.set(a.agentId, { json, changedAt: subtickCount });
      return known?.json !== json || known.changedAt > since ? [unit] : [];
    });
  }

  private changedGround(ctx: ViewerContext, nowMs: number): NonNullable<WorldDiff["ground"]> {
    for (const [h3, changedAtMs] of this.ground) if (nowMs - changedAtMs >= GROUND_REPEAT_MS) this.ground.delete(h3);
    return projectGround(ctx.state, [...this.ground.keys()].flatMap((h3) => {
      const cell = ctx.charted.has(h3) ? ctx.state.cells[h3] : undefined;
      return cell ? [cell] : [];
    }));
  }

  /** For everybody watching, after a step. */
  build(ctx: ViewerContext, nowMs: number): WorldDiff {
    const units = this.changedUnits(ctx, Number.POSITIVE_INFINITY);
    const ground = this.changedGround(ctx, nowMs);
    const lists = Object.entries(liveLists(ctx)).filter(([name, value]) => {
      const json = JSON.stringify(value);
      const isNew = this.lists.get(name) !== json;
      this.lists.set(name, json);
      return isNew;
    });
    return { type: "WORLD_DIFF", ...buildClock(ctx.state), ...(units.length > 0 ? { units } : {}), ...(ground.length > 0 ? { ground } : {}), ...Object.fromEntries(lists) };
  }

  /** For one viewer who holds the snapshot of sub-tick `since`. */
  catchUp(ctx: ViewerContext, since: number, nowMs: number): WorldDiff {
    return { type: "WORLD_DIFF", ...buildClock(ctx.state), units: this.changedUnits(ctx, since), ground: this.changedGround(ctx, nowMs), ...liveLists(ctx) };
  }
}
