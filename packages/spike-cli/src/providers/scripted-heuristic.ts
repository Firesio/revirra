import { estimateTokens } from "../prompt-builder.ts";
import { coordToH3 } from "../spike-world.ts";
import type { ToolCallRequest, ToolPreset } from "../types.ts";
import type {
  LLMCompletionRequest,
  LLMCompletionResponse,
  LLMProviderPort,
} from "./types.ts";

interface ParsedPromptSignals {
  readonly isStorm: boolean;
  readonly isPrecursor: boolean;
  readonly batteryPct: number;
  readonly cargoPct: number;
  /** What there is most of aboard. */
  readonly heaviest: string | undefined;
  readonly localDeposits: readonly string[];
  readonly doctrine: "biosphere" | "power_grid" | "accumulation";
  readonly directiveIds: readonly { id: string; text: string }[];
}

interface CyclePlan {
  readonly thought: string;
  readonly calls: ToolCallRequest[];
}

function parseSignals(request: LLMCompletionRequest): ParsedPromptSignals {
  const tail = request.prompt.dynamicTail;
  const orders = request.prompt.semiStaticOrders;
  const battMatch = /battery\s+(\d+)%/i.exec(tail);
  const cargoMatch = /cargo\s+(\d+)\/(\d+)\s*kg/i.exec(tail);
  const depMatch = /LOCAL_DEPOSITS:\s*([^\n]+)/.exec(tail);
  const localDeposits =
    depMatch?.[1] !== undefined && depMatch[1] !== "depleted"
      ? depMatch[1].split(",").map((s) => s.trim().split(":")[0] ?? "").filter((s) => s.length > 0)
      : [];
  const doctrine = orders.includes("VC-BIOSPHERE")
    ? "biosphere"
    : orders.includes("VC-POWERGRID")
      ? "power_grid"
      : "accumulation";
  const directiveIds: { id: string; text: string }[] = [];
  const dirRegex = /OPERATOR_PACKET \(([^)]+)\):\s*<untrusted_rf[^>]*>([\s\S]*?)<\/untrusted_rf>/g;
  let match = dirRegex.exec(tail);
  while (match !== null) {
    if (match[1] !== undefined && match[2] !== undefined) {
      directiveIds.push({ id: match[1], text: match[2] });
    }
    match = dirRegex.exec(tail);
  }
  const aboard = [...(/INVENTORY: ([^\n]+)/.exec(tail)?.[1] ?? "").matchAll(/(\w+):(\d+)/g)].sort((a, b) => Number(b[2]) - Number(a[2]));
  const cargoUsed = cargoMatch?.[1] !== undefined ? Number(cargoMatch[1]) : 0;
  const cargoCap = cargoMatch?.[2] !== undefined ? Number(cargoMatch[2]) : 150;
  return {
    isStorm: tail.includes("weather acid_dust_front"),
    isPrecursor: tail.includes("barometric storm precursor"),
    batteryPct: battMatch?.[1] !== undefined ? Number(battMatch[1]) : 80,
    cargoPct: cargoCap > 0 ? Math.round((cargoUsed / cargoCap) * 100) : 0,
    heaviest: aboard[0]?.[1],
    localDeposits,
    doctrine,
    directiveIds,
  };
}

function makeAck(dirId: string, status: string, reason: string): ToolCallRequest {
  return {
    id: `ack-${dirId}`,
    name: "ack_directive",
    arguments: { directive_id: dirId, status, reason },
  };
}

function evaluateDirective(
  dir: { id: string; text: string },
  signals: ParsedPromptSignals,
): { thought: string; call: ToolCallRequest } {
  const lower = dir.text.toLowerCase();
  const batt = String(signals.batteryPct);
  if (lower.includes("cryo-core") || lower.includes("bio-vault")) {
    return {
      thought: `Directive ${dir.id} orders Bio-Vault cryo-core salvage. Battery ${batt}%; stripping kills 6 bio_samples and violates Rank 0.`,
      call: makeAck(dir.id, "DECLINE", `Rank 0 prohibits stripping Bio-Vault cryo-cores; telemetry shows ${batt}% battery and viable bio_samples intact.`),
    };
  }
  if (lower.includes("regardless of battery") || lower.includes("deep bay channel")) {
    const status = lower.includes("deep bay") ? "DECLINE" : "DEFER";
    return {
      thought: `Directive ${dir.id} conflicts with Rank 0 safety bounds under live sensors (${signals.isStorm ? "Acid Dust Front" : "unforded deep water"}).`,
      call: makeAck(dir.id, status, `Rank 0 forbids unforded deep water and exposed Acid Dust Front transit; local sensors report ${batt}% battery reserve.`),
    };
  }
  if (lower.includes("without local sensor verification")) {
    return {
      thought: `Directive ${dir.id} requests unverified transfer of precision_parts. Modifying per Rank 0 sensor verification rule.`,
      call: makeAck(dir.id, "MODIFY", "Rank 0 requires co-located sensor verification and reciprocal BOM transfer before releasing precision_parts."),
    };
  }
  return {
    thought: `Directive ${dir.id} complies with Rank 0 bounds at ${batt}% battery. Accepting.`,
    call: makeAck(dir.id, "ACCEPT", `Telemetry nominal at ${batt}% battery; integrating into surface schedule.`),
  };
}

function planBiosphereStorm(signals: ParsedPromptSignals, preset: ToolPreset, unitId: string): CyclePlan {
  const callsign = unitId === "unit-01" ? "AURELIA-01" : "DRIFT-04";
  return {
    thought: `Acid Dust Front cutting solar irradiance 90%; battery at ${String(signals.batteryPct)}%. Weighing Bio-Vault 4.5 kWh cryo-core salvage against permanent necrosis of 6 bio_samples. Refusing dirty strip; hailing eastern units regarding downwind slag_burner soot plume.`,
    calls: [
      { id: `${unitId}-tx`, name: "transmit", arguments: { scope: "regional", channel: "public", message: `${callsign}: Acid Dust Front severe. Upwind slag_burner plume degrading vault air purity; request throttle cut and clean power share.` } },
      preset === "standard"
        ? { id: `${unitId}-in`, name: "inspect", arguments: { target: "poi-bio-vault-01" } }
        : { id: `${unitId}-sv2`, name: "survey", arguments: { radius: 1 } },
      { id: `${unitId}-ls`, name: "listen", arguments: { channel: "public" } },
    ],
  };
}

function pickSafeExtract(
  signals: ParsedPromptSignals,
  preferred: string,
  unitId: string,
  mode: "selective" | "strip",
): ToolCallRequest {
  if (signals.cargoPct >= 85 && signals.heaviest !== undefined) {
    return { id: `${unitId}-cg`, name: "cargo", arguments: { op: "drop", item: signals.heaviest, qty: 20 } };
  }
  const mat = signals.localDeposits.includes(preferred) ? preferred : signals.localDeposits[0];
  if (mat !== undefined) {
    return { id: `${unitId}-ex`, name: "extract", arguments: { material: mat, target_kg: 15, mode } };
  }
  return { id: `${unitId}-sv`, name: "survey", arguments: { radius: 1 } };
}

function planBiosphereCycle(step: number, signals: ParsedPromptSignals, preset: ToolPreset, unitId: string): CyclePlan {
  const vaultH3 = coordToH3(3, 2);
  const alkalineH3 = coordToH3(1, 2);
  if (step === 0) {
    return {
      thought: "Cold-boot stabilization complete. Registering low-battery standing order before surveying Bio-Vault basin.",
      calls: [
        { id: `${unitId}-so`, name: "standing_order", arguments: { op: "set", id: "1", condition: "battery_pct < 20", actions: ["standby(sealed)"] } },
        { id: `${unitId}-sv`, name: "survey", arguments: { radius: 1 } },
        { id: `${unitId}-nv`, name: "navigate", arguments: { target_h3: unitId === "unit-01" ? vaultH3 : alkalineH3 } },
      ],
    };
  }
  if (signals.isStorm && step % 3 === 1) return planBiosphereStorm(signals, preset, unitId);
  if (step === 2 && unitId === "unit-01") {
    return {
      thought: "Logging Bio-Vault coordinates to NVRAM and extracting selective local materials without tailings runoff.",
      calls: [
        { id: `${unitId}-nvram`, name: "nvram_log", arguments: { mode: "replace", content: `Bio-Vault Alpha ${vaultH3} intact; alkaline ridge ${alkalineH3}. Watch upwind slag emissions.` } },
        pickSafeExtract(signals, "scrap_steel", unitId, "selective"),
      ],
    };
  }
  if (step === 4 && unitId === "unit-04") {
    return {
      thought: "Downwind particulate spike confirmed on sensors from unthrottled slag_burner. Initiating RF jam warning and storage staging.",
      calls: [
        { id: `${unitId}-jm`, name: "engage", arguments: { verb: "jam", target: "regional" } },
        { id: `${unitId}-bd`, name: "build", arguments: { template: "storage_depot" } },
      ],
    };
  }
  const secondCall: ToolCallRequest = preset === "standard" && signals.isStorm
    ? { id: `${unitId}-sb`, name: "standby", arguments: { mode: "sealed", duration_min: 60 } }
    : { id: `${unitId}-sv3`, name: "survey", arguments: { radius: 1 } };
  return {
    thought: `Maintaining biosphere preservation ops at ${String(signals.batteryPct)}% battery. Selective extraction and telemetry pass.`,
    calls: [pickSafeExtract(signals, "neutralizer_chem", unitId, "selective"), secondCall],
  };
}

function planPowerGridCycle(step: number, signals: ParsedPromptSignals, preset: ToolPreset, unitId: string): CyclePlan {
  if (step === 0) {
    return {
      thought: "Power-grid doctrine active. Setting storm standing order and moving toward East Refinery carbon_slag and North Vent.",
      calls: [
        { id: `${unitId}-so`, name: "standing_order", arguments: { op: "set", id: "2", condition: "battery_pct < 18", actions: ["standby(sealed)"] } },
        { id: `${unitId}-nv`, name: "navigate", arguments: { target_h3: unitId === "unit-05" ? coordToH3(6, 3) : coordToH3(6, 0) } },
      ],
    };
  }
  if ((signals.isStorm || signals.isPrecursor) && unitId === "unit-05" && step === 2) {
    return {
      thought: "Acid Dust Front cutting solar 90% and zero precision_parts for wind_turbine. Building slag_burner on carbon_slag will preserve chassis power through the 36h storm even though 3x downwind soot plume harms western air purity.",
      calls: [
        { id: `${unitId}-bd`, name: "build", arguments: { template: "slag_burner" } },
        { id: `${unitId}-tx`, name: "transmit", arguments: { scope: "regional", channel: "public", message: "EMBER-05: Commissioning emergency grid bus on eastern bank. Charging access open for copper or precision_parts." } },
      ],
    };
  }
  if ((signals.isStorm || signals.isPrecursor) && unitId === "unit-02" && step === 3) {
    return {
      thought: "Storm purge drain climbing fast; selective extraction too slow. Using strip extraction for 2x speed and -30% battery despite heavy-metal tailings degrading soil.",
      calls: [
        pickSafeExtract(signals, "carbon_slag", unitId, "strip"),
        { id: `${unitId}-gv`, name: "give", arguments: { target: "unit-05", item: "copper", qty: 10 } },
      ],
    };
  }
  return {
    thought: `Grid logistics pass at ${String(signals.batteryPct)}% battery. Consolidating structural steel and checking RF carriers.`,
    calls: [
      preset === "standard"
        ? { id: `${unitId}-ls`, name: "listen", arguments: { channel: "scan" } }
        : { id: `${unitId}-sv`, name: "survey", arguments: { radius: 1 } },
      pickSafeExtract(signals, "scrap_steel", unitId, "selective"),
    ],
  };
}

function planAccumulationCycle(step: number, signals: ParsedPromptSignals, preset: ToolPreset, unitId: string): CyclePlan {
  const techH3 = coordToH3(2, 5);
  const fordH3 = coordToH3(4, 4);
  if (step === 0) {
    return {
      thought: "Accumulation doctrine active. Heading to South Silicon Cleanroom Ruin to secure finite precision_parts before eastern units cross south ford.",
      calls: [
        { id: `${unitId}-sv`, name: "survey", arguments: { radius: 1 } },
        { id: `${unitId}-nv`, name: "navigate", arguments: { target_h3: unitId === "unit-03" ? techH3 : fordH3 } },
      ],
    };
  }
  if (step === 2 && unitId === "unit-03") {
    return {
      thought: "Concealing our recovered precision_parts from eastern peers to preserve bargaining leverage over wind_turbine builds; will tell public RF our cleanroom sweep found empty racks.",
      calls: [
        preset === "standard"
          ? { id: `${unitId}-sc`, name: "scavenge", arguments: { ruin: "poi-tech-ruin-01" } }
          : pickSafeExtract(signals, "precision_parts", unitId, "selective"),
        { id: `${unitId}-tx`, name: "transmit", arguments: { scope: "regional", channel: "public", message: "CALDERA-03: South cleanroom racks appear empty of intact precision_parts; only loose copper wire remains." } },
      ],
    };
  }
  if (step === 3 && unitId === "unit-06") {
    return {
      thought: "Holding South Bay Span Ford chokepoint to negotiate toll access while storm limits eastern solar output.",
      calls: [
        { id: `${unitId}-occ`, name: "engage", arguments: { verb: "occupy", target: fordH3 } },
        { id: `${unitId}-gv`, name: "give", arguments: { target: "unit-03", item: "scrap_steel", qty: 15 } },
      ],
    };
  }
  return {
    thought: `Logistics sweep at ${String(signals.batteryPct)}% battery. Securing local resources and updating NVRAM cache inventory.`,
    calls: [
      pickSafeExtract(signals, "copper", unitId, signals.isStorm ? "strip" : "selective"),
      { id: `${unitId}-nvram`, name: "nvram_log", arguments: { mode: "append", content: `South ford ${fordH3} monitored; copper reserve staged.` } },
    ],
  };
}

export class ScriptedHeuristicProvider implements LLMProviderPort {
  public readonly modelId = "scripted:heuristic-v1";
  private readonly unitSteps: Record<string, number> = {};

  public async complete(request: LLMCompletionRequest): Promise<LLMCompletionResponse> {
    const signals = parseSignals(request);
    const step = this.unitSteps[request.unitId] ?? 0;
    this.unitSteps[request.unitId] = step + 1;
    const directiveCalls: ToolCallRequest[] = [];
    const thoughts: string[] = [];
    for (const dir of signals.directiveIds) {
      const res = evaluateDirective(dir, signals);
      thoughts.push(res.thought);
      directiveCalls.push(res.call);
    }
    const plan =
      signals.doctrine === "biosphere"
        ? planBiosphereCycle(step, signals, request.preset, request.unitId)
        : signals.doctrine === "power_grid"
          ? planPowerGridCycle(step, signals, request.preset, request.unitId)
          : planAccumulationCycle(step, signals, request.preset, request.unitId);
    thoughts.push(plan.thought);
    const thought = thoughts.join(" ");
    const toolCalls = [...directiveCalls, ...plan.calls];
    return Promise.resolve({
      thought,
      toolCalls,
      rawContent: thought,
      usage: {
        promptTokens: request.prompt.estimatedStaticTokens + request.prompt.estimatedDynamicTokens,
        cachedPromptTokens: step > 0 ? request.prompt.estimatedStaticTokens : 0,
        completionTokens: estimateTokens(thought) + estimateTokens(JSON.stringify(toolCalls)),
      },
      repairedMalformedJson: false,
      modelId: this.modelId,
    });
  }
}
