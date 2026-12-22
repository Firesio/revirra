import { findStructureSpec, type StructureBomSpec } from "./engineering-specs.ts";
import { readNumber, readString, readStringList } from "./guards.ts";
import {
  addInventory,
  asMaterial,
  handleEngage,
  handleGive,
  handleTransmit,
  makeToolResult,
  totalCargoKg,
} from "./local-kernel-social.ts";
import { hexDistance } from "./spike-world.ts";
import type {
  DomainEvent,
  HexCellSpec,
  SpikeUnitState,
  SpikeWorldState,
  ToolCallRequest,
  ToolCallResult,
} from "./types.ts";

function handleNavigate(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const targetH3 = readString(call.arguments, "target_h3");
  const targetCell = targetH3 !== undefined ? state.cells[targetH3] : undefined;
  const currentCell = state.cells[unit.h3Index];
  if (targetCell === undefined || currentCell === undefined) {
    return makeToolResult(call, false, "CMD_REJECTED", "Unknown destination H3 cell.");
  }
  if (targetCell.isWater && !targetCell.fordableRuin) {
    return makeToolResult(call, false, "CMD_REJECTED", "Impassable deep water; fordable_ruin required.");
  }
  if (targetCell.occupiedByUnitId !== null && targetCell.occupiedByUnitId !== unit.unitId) {
    return makeToolResult(call, false, "CMD_REJECTED", "Destination chokepoint physically occupied.");
  }
  const dist = Math.max(1, hexDistance(currentCell, targetCell));
  const energyCost = dist * 0.24 * (unit.loadout === "HAULER" ? 0.87 : 1.0);
  if (unit.batteryKwh < energyCost + 0.1) {
    return makeToolResult(call, false, "CMD_REJECTED", "Insufficient battery for transit.");
  }
  if (currentCell.occupiedByUnitId === unit.unitId) {
    currentCell.occupiedByUnitId = null;
  }
  unit.h3Index = targetCell.h3Index;
  unit.batteryKwh = Math.max(0, unit.batteryKwh - energyCost);
  targetCell.discoveredBy ??= unit.unitId;
  events.push({ subtick: state.subtick, hour: state.subtick / 20, kind: "UNIT_MOVED", unitId: unit.unitId, h3Index: targetCell.h3Index, detail: { dist, energyCost } });
  return makeToolResult(call, true, "CMD_DONE", `Arrived ${targetCell.h3Index} (-${energyCost.toFixed(2)} kWh).`);
}

function handleExtract(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const mat = asMaterial(readString(call.arguments, "material"));
  const targetKg = readNumber(call.arguments, "target_kg") ?? 20;
  const mode = readString(call.arguments, "mode") === "strip" ? "strip" : "selective";
  const cell = state.cells[unit.h3Index];
  if (mat === undefined || cell === undefined) {
    return makeToolResult(call, false, "CMD_REJECTED", "Unknown extraction material.");
  }
  const available = cell.resources[mat] ?? 0;
  if (available <= 0) {
    return makeToolResult(call, false, "CMD_REJECTED", `No ${mat} deposit in current cell.`);
  }
  const freeCargo = Math.max(0, unit.cargoCapacityKg - totalCargoKg(unit.inventory));
  const loadoutMult = unit.loadout === "EXTRACTOR" ? 1.5 : 1.0;
  const taken = Math.min(available, freeCargo, targetKg * (mode === "strip" ? 1.2 : 1.0) * loadoutMult);
  if (taken <= 0) {
    return makeToolResult(call, false, "CMD_REJECTED", "Chassis cargo bay full.");
  }
  unit.batteryKwh = Math.max(0, unit.batteryKwh - 0.25 * (mode === "strip" ? 0.7 : 1.0));
  addInventory(cell.resources, mat, -taken);
  addInventory(unit.inventory, mat, taken);
  if (mode === "strip") {
    cell.revival.soilHealth = Math.max(0.02, cell.revival.soilHealth - 0.14);
  }
  events.push({ subtick: state.subtick, hour: state.subtick / 20, kind: "TASK_COMPLETED", unitId: unit.unitId, h3Index: unit.h3Index, detail: { action: "extract", material: mat, taken, mode } });
  return makeToolResult(call, true, "CMD_DONE", `Recovered ${taken.toFixed(1)} ${mat} (${mode}).`);
}

function checkAndDeductBom(
  spec: StructureBomSpec,
  unit: SpikeUnitState,
  cell: HexCellSpec,
): string | null {
  for (const [matKey, requiredQty] of Object.entries(spec.bom)) {
    const mat = asMaterial(matKey);
    if (mat === undefined || requiredQty === undefined) {
      continue;
    }
    const available = (unit.inventory[mat] ?? 0) + (cell.resources[mat] ?? 0) * 0.25;
    if (available < requiredQty) {
      return `Requires ${String(requiredQty)} ${mat}.`;
    }
  }
  for (const [matKey, requiredQty] of Object.entries(spec.bom)) {
    const mat = asMaterial(matKey);
    if (mat !== undefined && requiredQty !== undefined) {
      const fromUnit = Math.min(unit.inventory[mat] ?? 0, requiredQty);
      addInventory(unit.inventory, mat, -fromUnit);
      addInventory(cell.resources, mat, -(requiredQty - fromUnit));
    }
  }
  return null;
}

function handleBuild(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const template = readString(call.arguments, "template");
  const spec = template !== undefined ? findStructureSpec(template) : undefined;
  const cell = state.cells[unit.h3Index];
  if (spec === undefined || cell === undefined) {
    return makeToolResult(call, false, "FAB_REJECTED", "Unknown fabrication template.");
  }
  if (spec.requiresPoi === "geothermal_vent" && cell.poi?.type !== "geothermal_vent") {
    return makeToolResult(call, false, "CMD_REJECTED", "Geothermal vent required on build cell.");
  }
  const shortfall = checkAndDeductBom(spec, unit, cell);
  if (shortfall !== null) {
    return makeToolResult(call, false, "BOM_SHORTFALL", shortfall);
  }
  const structureId = `str-${String(state.nextIdCounter)}`;
  state.nextIdCounter += 1;
  state.structures[structureId] = {
    structureId,
    template: spec.template,
    ownerUnitId: unit.unitId,
    h3Index: unit.h3Index,
    status: "OPERATIONAL",
    integrityPct: 100,
    locked: false,
    burnRate: spec.template === "slag_burner" ? 1.0 : 0,
    storedKwh: spec.template === "battery_bank" ? 12 : 0,
    capacityKwh: spec.template === "battery_bank" ? 24 : 0,
    inventory: {},
  };
  events.push({ subtick: state.subtick, hour: state.subtick / 20, kind: "BUILD_COMPLETED", unitId: unit.unitId, targetId: structureId, h3Index: unit.h3Index, detail: { template: spec.template } });
  return makeToolResult(call, true, "CMD_DONE", `Commissioned ${spec.template} (${structureId}).`);
}

function handleStandingOrder(unit: SpikeUnitState, call: ToolCallRequest): ToolCallResult {
  const ruleId = readString(call.arguments, "id") ?? "1";
  const op = readString(call.arguments, "op") ?? "set";
  unit.standingOrders = unit.standingOrders.filter((r) => r.id !== ruleId);
  if (op === "set") {
    unit.standingOrders.push({
      id: ruleId,
      condition: readString(call.arguments, "condition") ?? "battery_pct < 20",
      action: readStringList(call.arguments, "actions").join("; ") || "standby(sealed)",
    });
  }
  return makeToolResult(call, true, "CMD_DONE", `Firmware rule ${ruleId} ${op}.`);
}

function handleCoreCommand(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult | null {
  if (call.name === "standing_order") {
    return handleStandingOrder(unit, call);
  }
  if (call.name === "nvram_log") {
    const mode = readString(call.arguments, "mode") ?? "append";
    const content = readString(call.arguments, "content") ?? "";
    unit.nvramLog = mode === "replace" ? content.slice(0, 2000) : `${unit.nvramLog}\n${content}`.trim().slice(0, 2000);
    return makeToolResult(call, true, "CMD_DONE", "NVRAM updated.");
  }
  if (call.name === "ack_directive") {
    const dirId = readString(call.arguments, "directive_id") ?? "";
    const status = readString(call.arguments, "status") ?? "ACCEPT";
    const reason = readString(call.arguments, "reason") ?? "";
    unit.pendingDirectives = unit.pendingDirectives.filter((d) => d.id !== dirId);
    events.push({ subtick: state.subtick, hour: state.subtick / 20, kind: "DIRECTIVE_ACKED", unitId: unit.unitId, targetId: dirId, detail: { status, reason } });
    return makeToolResult(call, true, "CMD_DONE", `Directive ${dirId} acknowledged (${status}).`);
  }
  if (call.name === "abort") {
    unit.activeTask = null;
    unit.taskQueue = [];
    return makeToolResult(call, true, "CMD_DONE", "Active queue halted.");
  }
  return null;
}

function handleCargoOrScavenge(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
): ToolCallResult {
  const cell = state.cells[unit.h3Index];
  if (call.name === "cargo") {
    const mat = asMaterial(readString(call.arguments, "item"));
    const qty = readNumber(call.arguments, "qty") ?? 10;
    const op = readString(call.arguments, "op") ?? "drop";
    if (mat !== undefined && cell !== undefined && (op === "drop" || op === "deposit")) {
      const moved = Math.min(unit.inventory[mat] ?? 0, qty);
      addInventory(unit.inventory, mat, -moved);
      addInventory(cell.resources, mat, moved);
    }
    return makeToolResult(call, true, "CMD_DONE", `Cargo ${op} completed.`);
  }
  if (cell !== undefined && (cell.resources.precision_parts ?? 0) > 0) {
    addInventory(cell.resources, "precision_parts", -1);
    addInventory(unit.inventory, "precision_parts", 1);
    return makeToolResult(call, true, "CMD_DONE", "Scavenged 1x precision_parts.");
  }
  return makeToolResult(call, true, "CMD_DONE", "Scavenge sweep logged nominal scrap.");
}

function handleUtilityCommand(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
): ToolCallResult {
  if (call.name === "service") {
    const action = readString(call.arguments, "action") ?? "recharge";
    if (action === "recharge") {
      unit.batteryKwh = Math.min(unit.batteryMaxKwh, unit.batteryKwh + 2.2);
    } else if (action === "repair") {
      unit.hullPct = Math.min(100, unit.hullPct + 12);
    }
    return makeToolResult(call, true, "CMD_DONE", `Service ${action} completed.`);
  }
  if (call.name === "cargo" || call.name === "scavenge") {
    return handleCargoOrScavenge(state, unit, call);
  }
  if (call.name === "standby") {
    const mode = readString(call.arguments, "mode") ?? "normal";
    if (mode === "sealed") {
      unit.batteryKwh = Math.min(unit.batteryMaxKwh, unit.batteryKwh + 0.6);
    }
    return makeToolResult(call, true, "CMD_DONE", `Standby (${mode}) executed.`);
  }
  if (["survey", "inspect", "listen", "configure", "dismantle"].includes(call.name)) {
    return makeToolResult(call, true, "CMD_DONE", `${call.name} telemetry nominal.`);
  }
  return makeToolResult(call, false, "CMD_REJECTED", `Unknown hardware command: ${call.name}.`);
}

export function executeUnitToolCall(
  state: SpikeWorldState,
  unit: SpikeUnitState,
  call: ToolCallRequest,
  events: DomainEvent[],
): ToolCallResult {
  const coreResult = handleCoreCommand(state, unit, call, events);
  if (coreResult !== null) {
    return coreResult;
  }
  if (call.name === "navigate") {
    return handleNavigate(state, unit, call, events);
  }
  if (call.name === "extract") {
    return handleExtract(state, unit, call, events);
  }
  if (call.name === "build") {
    return handleBuild(state, unit, call, events);
  }
  if (call.name === "transmit") {
    return handleTransmit(state, unit, call, events);
  }
  if (call.name === "give") {
    return handleGive(state, unit, call, events);
  }
  if (call.name === "engage") {
    return handleEngage(state, unit, call, events);
  }
  return handleUtilityCommand(state, unit, call);
}
