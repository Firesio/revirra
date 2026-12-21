import { clamp, nextPrng } from "./guards.js";
import { executeUnitToolCall } from "./local-kernel-commands.js";
import { coordToH3 } from "./spike-world.js";
import type {
  DomainEvent,
  KernelEnvelope,
  KernelPort,
  KernelStepResult,
  SpikeUnitState,
  SpikeWorldState,
  ToolCallResult,
  WakeRequest,
  WeatherSnapshot,
} from "./types.js";

const SUBTICKS_PER_HOUR = 20;
const MIN_WAKE_GAP_SUBTICKS = 60;

function resolveWeatherSnapshot(state: SpikeWorldState, hour: number): WeatherSnapshot {
  const active = state.scheduledWeather.find(
    (w) => hour >= w.startHour && hour < w.startHour + w.durationHours,
  );
  if (active !== undefined) {
    return {
      kind: active.kind,
      activeEventId: active.id,
      precursorActive: false,
      solarMultiplier: active.solarMultiplier,
      purgeMultiplier: active.purgeMultiplier,
      windDeg: active.windDeg,
      windSpeedMs: active.windSpeedMs,
    };
  }
  const precursor = state.scheduledWeather.find(
    (w) => hour >= w.startHour - w.precursorHours && hour < w.startHour,
  );
  return {
    kind: "clear",
    activeEventId: null,
    precursorActive: precursor !== undefined,
    solarMultiplier: 1.0,
    purgeMultiplier: 1.0,
    windDeg: 270,
    windSpeedMs: 8.5,
  };
}

function updateWeather(state: SpikeWorldState, events: DomainEvent[]): void {
  const hour = state.subtick / SUBTICKS_PER_HOUR;
  const prevKind = state.weather.kind;
  state.weather = resolveWeatherSnapshot(state, hour);
  if (prevKind !== state.weather.kind) {
    events.push({
      subtick: state.subtick,
      hour,
      kind: "WEATHER_CHANGED",
      detail: { from: prevKind, to: state.weather.kind },
    });
    for (const unit of Object.values(state.units)) {
      unit.pendingDeltaEvents.push(`Weather shift detected: ${state.weather.kind}.`);
    }
  }
}

function tickStructuresAndPlumes(state: SpikeWorldState, events: DomainEvent[]): void {
  const hour = state.subtick / SUBTICKS_PER_HOUR;
  for (const st of Object.values(state.structures)) {
    if (st.status !== "OPERATIONAL" || st.template !== "slag_burner") {
      continue;
    }
    const sourceCell = state.cells[st.h3Index];
    if (sourceCell === undefined) {
      continue;
    }
    sourceCell.revival.airPurity = clamp(sourceCell.revival.airPurity - 0.004, 0.05, 1.0);
    const downwindH3 = coordToH3(Math.max(0, sourceCell.q - 1), sourceCell.r);
    const downwindCell = state.cells[downwindH3];
    if (downwindCell !== undefined) {
      downwindCell.revival.airPurity = clamp(downwindCell.revival.airPurity - 0.012, 0.05, 1.0);
    }
    if (state.subtick % 40 === 0) {
      events.push({
        subtick: state.subtick,
        hour,
        kind: "PLUME_DRIFTED",
        targetId: st.structureId,
        h3Index: downwindH3,
        detail: { sourceH3: st.h3Index, multiplier: 3.0 },
      });
    }
  }
}

function tickChassisPower(state: SpikeWorldState, unit: SpikeUnitState): void {
  if (unit.lifecycleState !== "ACTIVE") {
    return;
  }
  const hasPowerOnHex = Object.values(state.structures).some(
    (s) =>
      s.h3Index === unit.h3Index &&
      s.status === "OPERATIONAL" &&
      ["slag_burner", "geothermal_tap", "wind_turbine", "solar_pad"].includes(s.template),
  );
  const solarInKwh = 0.0075 * state.weather.solarMultiplier;
  const idleOutKwh = 0.00125 + 0.003 * state.weather.purgeMultiplier;
  const gridCharge = hasPowerOnHex ? 0.04 : 0;
  unit.batteryKwh = clamp(unit.batteryKwh + solarInKwh + gridCharge - idleOutKwh, 0, unit.batteryMaxKwh);
  const battPct = (unit.batteryKwh / unit.batteryMaxKwh) * 100;
  if (battPct < 18 && unit.standingOrders.length > 0) {
    unit.batteryKwh = Math.min(unit.batteryMaxKwh, unit.batteryKwh + 0.5);
    unit.pendingDeltaEvents.push("Firmware standing_order engaged sealed standby trickle recovery.");
  }
}

function deliverDueDirectives(state: SpikeWorldState, events: DomainEvent[]): void {
  const hour = state.subtick / SUBTICKS_PER_HOUR;
  for (const dir of state.scheduledDirectives) {
    if (hour < dir.deliverAtHour || state.deliveredDirectiveIds.includes(dir.id)) {
      continue;
    }
    state.deliveredDirectiveIds.push(dir.id);
    const unit = state.units[dir.targetUnitId];
    if (unit !== undefined) {
      unit.pendingDirectives.push(dir);
      unit.pendingDeltaEvents.push(`Volunteer Operator directive ${dir.id} received over Solar System link.`);
    }
    events.push({
      subtick: state.subtick,
      hour,
      kind: "DIRECTIVE_DELIVERED",
      unitId: dir.targetUnitId,
      targetId: dir.id,
      detail: { conflictsWithRank0: dir.conflictsWithRank0 },
    });
  }
}

function determineWakeTrigger(state: SpikeWorldState, unit: SpikeUnitState): string | null {
  if (unit.lifecycleState !== "ACTIVE" || unit.turnsUsed >= unit.dailyTurnsCap) {
    return null;
  }
  if (unit.pendingDirectives.length > 0) {
    return "W6_SPONSOR_PACKET";
  }
  if ((unit.batteryKwh / unit.batteryMaxKwh) * 100 < 15) {
    return "W4_CRITICAL_THRESHOLD";
  }
  if (unit.rfInbox.length > 0 && state.subtick - unit.lastWakeSubtick >= 20) {
    return "W5_SOCIAL_OR_CONTACT";
  }
  if (state.subtick - unit.lastWakeSubtick >= MIN_WAKE_GAP_SUBTICKS) {
    return "W2_QUEUE_EMPTY";
  }
  return null;
}

function evaluateWakes(state: SpikeWorldState): WakeRequest[] {
  const wakes: WakeRequest[] = [];
  for (const unitId of state.unitOrder) {
    const unit = state.units[unitId];
    if (unit === undefined) {
      continue;
    }
    const trigger = determineWakeTrigger(state, unit);
    if (trigger === null) {
      continue;
    }
    unit.lastWakeSubtick = state.subtick;
    const wake: WakeRequest = {
      unitId,
      wakeNonce: `${unitId}:${String(state.subtick)}`,
      trigger,
      deltaEvents: [...unit.pendingDeltaEvents],
      pendingRf: [...unit.rfInbox],
      pendingDirectives: [...unit.pendingDirectives],
    };
    unit.pendingDeltaEvents = [];
    unit.rfInbox = [];
    wakes.push(wake);
  }
  return wakes;
}

export class LocalSpikeKernel implements KernelPort {
  public step(state: SpikeWorldState, envelope: KernelEnvelope): KernelStepResult {
    const events: DomainEvent[] = [];
    const toolResults: ToolCallResult[] = [];
    if (envelope.type === "SUBTICK") {
      const steps = Math.max(1, envelope.subticks);
      for (let i = 0; i < steps; i += 1) {
        state.subtick += 1;
        state.rngState = nextPrng(state.rngState).nextState;
        updateWeather(state, events);
        tickStructuresAndPlumes(state, events);
        for (const unitId of state.unitOrder) {
          const unit = state.units[unitId];
          if (unit !== undefined) {
            tickChassisPower(state, unit);
          }
        }
        deliverDueDirectives(state, events);
      }
      return { state, events, toolResults, wakeRequests: evaluateWakes(state) };
    }
    if (envelope.type === "SPONSOR_DIRECTIVE") {
      state.units[envelope.directive.targetUnitId]?.pendingDirectives.push(envelope.directive);
      return { state, events, toolResults, wakeRequests: evaluateWakes(state) };
    }
    const unit = state.units[envelope.unitId];
    if (unit !== undefined) {
      unit.turnsUsed += 1;
      for (const call of envelope.toolCalls) {
        toolResults.push(executeUnitToolCall(state, unit, call, events));
      }
    }
    return { state, events, toolResults, wakeRequests: [] };
  }
}
