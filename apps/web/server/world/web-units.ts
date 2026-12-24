/**
 * Public view of the chassis. The summary goes to every viewer whenever it changes; the detail
 * (story, contacts, directives) is fetched only for the chassis somebody opened. Cargo and
 * mission orders are left to the owner's own console.
 */

import { CATALOGUE } from "@revirra/catalogue";
import type { UnitDetail, UnitView } from "@revirra/contract";
import { computeMaterialMassKg, hasActiveWeather, minutesToFinish, platesHeldBy, type AgentUnit, type HexCell, type WorldState } from "@revirra/kernel";
import { cellCentre } from "./earth-grid.ts";
import { nodeColors } from "./node-colors.ts";
import { publicChannel, publicText } from "./public-text.ts";
import type { ViewerContext } from "./viewer.ts";
import { describeAction, epochLabel } from "./viewer-text.ts";
import { projectPlates } from "./web-ground.ts";
import { deedsAfter, publicMoments } from "./web-home.ts";
import { plightOf } from "./web-plight.ts";
import { buildUnitStory } from "./web-story.ts";

const WEATHER_KINDS = ["acid_fog", "acid_monsoon", "acid_dust_front", "thermal_inversion"] as const;

function weatherAt(state: WorldState, cell: Pick<HexCell, "lat" | "lon" | "reliefM"> | undefined): UnitView["weather"] {
  return WEATHER_KINDS.find((kind) => hasActiveWeather(state, kind, cell)) ?? "clear";
}

function unitVisor(a: AgentUnit): UnitView["visor"] {
  if (a.lifecycleState === "SEALED_STANDBY") return "sealed-standby";
  if (a.lifecycleState === "SHUTDOWN" || a.lifecycleState === "DESTROYED") return "blackout";
  if (a.chassis.batteryKwh / a.chassis.batteryMaxKwh < 0.25) return "low-power";
  return a.taskQueue.length > 0 ? "analyzing" : "active";
}

function projectTask(a: AgentUnit, ctx: ViewerContext): Pick<UnitView, "taskProgress"> {
  const task = a.taskQueue[0];
  if (!task) return {};
  const detail = describeAction(task.input, ctx.state, ctx.charted);
  const isCharging = task.input.tool === "service" && task.input.action === "recharge";
  // Charging runs in short cycles until the battery is full: viewers see the whole of it.
  const leftMin = isCharging ? minutesToFinish(ctx.state, a, CATALOGUE) ?? 0 : task.remainingMin;
  const totalMin = isCharging ? leftMin + ctx.state.clock.epochMin - (task.startedAtEpochMin ?? ctx.state.clock.epochMin) : task.totalMin;
  return {
    taskProgress: {
      tool: task.input.tool,
      remainingMin: Number(leftMin.toFixed(1)),
      totalMin: Number(Math.max(1, totalMin).toFixed(1)),
      ...(task.input.tool === "navigate" ? { target: cellCentre(task.input.targetH3) } : {}),
      ...(task.legH3 ? { leg: cellCentre(task.legH3) } : {}),
      ...(detail ? { detail } : {}),
    },
  };
}

/** Whoever rides a pod is drawn on its arc, not on the ground it left. */
function projectTransit({ transit }: AgentUnit): Pick<UnitView, "transit"> {
  if (!transit) return {};
  const { fromH3, toH3, launchedAtEpochMin, landsAtEpochMin } = transit;
  return { transit: { from: cellCentre(fromH3), to: cellCentre(toH3), launchedAtEpochMin, landsAtEpochMin } };
}

function projectLatestWords(a: AgentUnit, ctx: ViewerContext): Pick<UnitView, "latestThought" | "latestRadio" | "latestRadioChannel" | "latestRadioAtMin" | "latestRadioTo"> {
  const thought = ctx.log.thoughts.findLast((t) => t.unitId === a.agentId)?.diagNote;
  const radio = ctx.log.transmissions.findLast((t) => t.fromUnitId === a.agentId);
  return {
    ...(thought ? { latestThought: publicText(thought) } : {}),
    ...(radio ? { latestRadio: publicText(radio.message), latestRadioChannel: publicChannel(radio.channel), latestRadioAtMin: radio.epochMin, ...(radio.to?.length ? { latestRadioTo: radio.to } : {}) } : {}),
  };
}

export function summarizeUnit(a: AgentUnit, ctx: ViewerContext): UnitView {
  const at = cellCentre(a.h3Index);
  const cargoKg = computeMaterialMassKg(a.inventory, CATALOGUE);
  const plight = plightOf(ctx.state, a, CATALOGUE);
  return {
    unitId: a.agentId, nodeId: a.nodeId, color: nodeColors(ctx.state)(a.nodeId), ...(a.gridTag ? { gridTag: publicText(a.gridTag) } : {}),
    callsign: a.callsign, sponsorTag: a.sponsorOperatorTag, loadout: a.loadout,
    h3Index: a.h3Index, ...at, place: ctx.placeOf(a.h3Index),
    weather: weatherAt(ctx.state, ctx.state.cells[a.h3Index]), ...projectTransit(a),
    batteryKwh: Number(a.chassis.batteryKwh.toFixed(1)), batteryMaxKwh: a.chassis.batteryMaxKwh, hullPct: Math.round(a.chassis.hullPct),
    cargoKg: Math.round(cargoKg), cargoCapKg: a.chassis.cargoCapacityKg,
    visor: unitVisor(a), auxRetrofits: a.auxRetrofits,
    ...projectTask(a, ctx), ...projectLatestWords(a, ctx), ...(plight ? { plight } : {}),
  };
}

export function detailUnit(a: AgentUnit, ctx: ViewerContext): UnitDetail {
  const home = ctx.homes.of(a.nodeId);
  return {
    unitId: a.agentId,
    plates: projectPlates(ctx.state, platesHeldBy(ctx.state, { kind: "unit", unitId: a.agentId })),
    contacts: Object.values(a.contactsLedger).map((c) => ({
      callsign: c.peerCallsign, lastSeen: epochLabel(c.lastSeenEpochMin), place: ctx.placeOf(c.lastSeenH3),
    })),
    timeline: buildUnitStory(a, ctx.log),
    directives: a.directives.map((d) => ({
      id: d.directiveId, sentAt: epochLabel(d.sentAtEpochMin), text: publicText(d.text),
      status: d.acknowledged?.status ?? "PENDING", reason: publicText(d.acknowledged?.reason ?? ""), ...deedsAfter(home, d.directiveId),
    })),
    moments: publicMoments(home, a.agentId), ...(a.lifecycleState === "DESTROYED" ? { isLost: true } : {}),
  };
}

export function projectWrecks(state: WorldState): { lat: number; lon: number }[] {
  return Object.values(state.wrecks).map((w) => ({ ...cellCentre(w.h3Index) }));
}
