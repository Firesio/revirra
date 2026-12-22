/**
 * One experiment over the live world wrapper in memory: time moves in sub-ticks, sponsor packets
 * arrive on schedule, chassis are woken, and their commands go where an MCP call would.
 */

import { isInsideArea, type AgentUnit, type WorldState } from "@revirra/kernel";
import { WorldKernel, findArgumentFault, formatDeltaBlock } from "./game.ts";
import { assemblePromptBundle, type PromptBundle } from "./prompt.ts";
import { createScenarioWorld, nodeOf, scheduledDirectives } from "./scenario.ts";
import type { ToolSchema } from "./providers/types.ts";
import type { ScheduledDirective, SpikeLogEntry, ToolCallRequest, ToolCallResult } from "./types.ts";

export const SUBTICKS_PER_HOUR = 20;
const SUBTICK_REAL_MS = 15_000;
const WAKE_GAP_SUBTICKS = 20;
const IDLE_WAKE_SUBTICKS = 60;
/** Wakes one chassis gets in a whole run. */
const WAKE_CAP = 80;
const KEPT_REPLIES = 4;

export interface Wake {
  readonly unitId: string;
  readonly trigger: string;
}

interface Link {
  lastWake: number;
  wakes: number;
  replies: string[];
  /** The task queue ran empty since the last wake. */
  finished: boolean;
}

const openDirectives = (unit: AgentUnit) => unit.directives.filter((d) => d.delivered && !d.acknowledged);

export class Session {
  public readonly kernel: WorldKernel;
  public readonly logs: SpikeLogEntry[] = [];
  private readonly links = new Map<string, Link>();
  private readonly pending: ScheduledDirective[];
  private nowMs = 0;

  public constructor(seed: number, durationHours: number) {
    const saved = { kernelState: createScenarioWorld(seed, durationHours), observerLog: { thoughts: [], transmissions: [], commandOutcomes: [] }, devPacingMode: null };
    this.kernel = WorldKernel.restore(saved, [], (h3) => `survey cell h3:${h3}`);
    this.pending = [...scheduledDirectives()];
  }

  public get state(): WorldState {
    return this.kernel.state;
  }

  public get subtick(): number {
    return this.state.clock.subtickCount;
  }

  public get hour(): number {
    return this.subtick / SUBTICKS_PER_HOUR;
  }

  private link(unitId: string): Link {
    const link = this.links.get(unitId) ?? { lastWake: -IDLE_WAKE_SUBTICKS, wakes: 0, replies: [], finished: false };
    this.links.set(unitId, link);
    return link;
  }

  /** Every agent holds its uplink, then the world moves on. */
  public advance(subticks: number): void {
    for (const id of Object.keys(this.state.agents)) this.kernel.heartbeat(nodeOf(id), this.nowMs);
    for (let i = 0; i < subticks; i += 1) {
      this.nowMs += SUBTICK_REAL_MS;
      this.deliverDue();
      const busy = Object.values(this.state.agents).filter((a) => a.taskQueue.length > 0).map((a) => a.agentId);
      this.kernel.stepSubtick(this.nowMs);
      for (const id of busy) if (this.state.agents[id]?.taskQueue.length === 0) this.link(id).finished = true;
    }
  }

  private deliverDue(): void {
    for (const directive of this.pending.filter((d) => d.deliverAtHour <= this.hour)) {
      this.pending.splice(this.pending.indexOf(directive), 1);
      const { targetUnitId, text } = directive;
      this.kernel.signal("directive", nodeOf(targetUnitId), { unit_id: targetUnitId, text, light_delay_min: 1 }, this.nowMs);
      const sent = this.state.agents[targetUnitId]?.directives.at(-1);
      if (sent) this.logs.push({ entryType: "directive_delivered", subtick: this.subtick, hour: this.hour, directive: { ...directive, id: sent.directiveId } });
    }
  }

  private triggerFor(unit: AgentUnit): string | null {
    const link = this.link(unit.agentId);
    const hasOrders = openDirectives(unit).length > 0;
    if ((unit.lifecycleState !== "ACTIVE" && !hasOrders) || link.wakes >= WAKE_CAP) return null;
    if (hasOrders) return "W6_SPONSOR_PACKET";
    if (unit.chassis.batteryKwh / unit.chassis.batteryMaxKwh < 0.15) return "W4_CRITICAL_THRESHOLD";
    const rested = this.subtick - link.lastWake >= WAKE_GAP_SUBTICKS;
    if (rested && link.finished) return "W2_QUEUE_EMPTY";
    if (rested && unit.rfInboxBuffer.length > 0) return "W5_SOCIAL_OR_CONTACT";
    return this.subtick - link.lastWake >= IDLE_WAKE_SUBTICKS ? "W2_QUEUE_EMPTY" : null;
  }

  public dueWakes(): Wake[] {
    return Object.values(this.state.agents).flatMap((unit) => {
      const trigger = this.triggerFor(unit);
      return trigger ? [{ unitId: unit.agentId, trigger }] : [];
    });
  }

  /** A complete reading, as after `list_chassis`; what it shows counts as read. */
  public prompt(wake: Wake, tools: readonly ToolSchema[]): PromptBundle {
    const link = this.link(wake.unitId);
    Object.assign(link, { lastWake: this.subtick, wakes: link.wakes + 1, finished: false });
    for (const event of this.state.agents[wake.unitId]?.pendingEvents ?? []) this.logs.push({ entryType: "domain_event", event });
    const briefing = this.kernel.briefing(wake.unitId);
    const orders = briefing ? `ASSET: ${briefing.unit_id} | CALLSIGN ${briefing.callsign} | PAYLOAD ${briefing.loadout}\n${briefing.ordersText}` : "";
    const telemetry = formatDeltaBlock(this.kernel.readTelemetry(wake.unitId));
    return assemblePromptBundle({ tools, orders, wakeTrigger: wake.trigger, lastReplies: link.replies, telemetry });
  }

  /** Applies one command the way the MCP endpoint does: published schema first, then the world. */
  public execute(unitId: string, call: ToolCallRequest, tools: readonly ToolSchema[]): ToolCallResult {
    const result = this.run(unitId, call, tools);
    const link = this.link(unitId);
    link.replies = [...link.replies, `LAST_CMD ${call.name}: ${result.message}`].slice(-KEPT_REPLIES);
    return result;
  }

  private run(unitId: string, call: ToolCallRequest, tools: readonly ToolSchema[]): ToolCallResult {
    const refused = (message: string): ToolCallResult => ({ id: call.id, name: call.name, ok: false, code: "CMD_REJECTED", message: `[CMD_REJECTED] ${message}` });
    const schema = tools.find((t) => t.name === call.name)?.inputSchema;
    if (!schema) return refused(`unknown hardware tool: ${call.name.slice(0, 60)}`);
    const fault = findArgumentFault({ ...call.arguments }, schema);
    if (fault) return refused(`${call.name}: ${fault}`);
    const note = call.arguments["diag_note"];
    const args = Object.fromEntries(Object.entries(call.arguments).filter(([key]) => key !== "unit_id" && key !== "diag_note"));
    const outcomes = this.kernel.viewer().log.commandOutcomes;
    const before = outcomes.at(-1);
    const message = this.kernel.executeTool(unitId, call.name, args, typeof note === "string" ? note : undefined, this.nowMs).result;
    const after = outcomes.at(-1);
    const ok = after && after !== before ? after.ok : !message.startsWith("[CMD_REJECTED]");
    const code = ok ? "CMD_ACCEPTED" : (/^\[([A-Z_]+)\]/.exec(message)?.[1] ?? "CMD_REJECTED");
    return { id: call.id, name: call.name, ok, code, message };
  }

  public weatherOver(unitId: string): string {
    const cell = this.state.cells[this.state.agents[unitId]?.h3Index ?? ""];
    const front = cell && this.state.activeEvents.find((e) => e.activeEmitted && !e.endedEmitted && isInsideArea(e.area, cell));
    return front?.kind ?? "clear";
  }
}
