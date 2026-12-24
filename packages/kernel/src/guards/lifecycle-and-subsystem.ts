import type { AgentUnit, DiegeticFault, SubsystemId, WorldState } from "../types/index";
import type { GuardContext } from "./pipeline";

export function lifecycleGuard(ctx: GuardContext): DiegeticFault | null {
  const state = ctx.agent.lifecycleState;
  const isConsoleWork = ctx.meta.executionClass === 0;
  if (state === "ACTIVE" || (isConsoleWork && (state === "SEALED_STANDBY" || state === "IN_TRANSIT"))) {
    return null;
  }
  return {
    code: "LIFECYCLE_BLOCKED",
    message: `[CMD_REJECTED] ${describeState(ctx.state, ctx.agent)}`,
    details: { lifecycleState: state },
  };
}

/** Why the chassis takes no orders, and what changes that. */
function describeState(state: WorldState, agent: AgentUnit): string {
  const now = state.clock.epochMin;
  switch (agent.lifecycleState) {
    case "SEALED_STANDBY": {
      const left = agent.standbyUntilEpochMin === null ? "" : ` for another ${String(Math.max(1, Math.ceil(agent.standbyUntilEpochMin - now)))} min`;
      return `chassis is sealed${left}: abort('all') opens it at once`;
    }
    case "SHUTDOWN":
      return "chassis is shut down with an empty battery and lies where it stopped: its core starts again once another chassis or a shelter brings it to 0.5 kWh";
    case "IN_TRANSIT":
      return `chassis is in flight, touchdown in ${String(Math.max(1, Math.ceil((agent.transit?.landsAtEpochMin ?? now) - now)))} min`;
    default:
      return "this chassis is lost for good. Its node may send down a new one with deploy_chassis once the orbital foundry has made it";
  }
}

export function subsystemLockGuard(ctx: GuardContext): DiegeticFault | null {
  const required = ctx.meta.executionClass === 0 ? null : resolveRequiredSubsystem(ctx);
  if (required === null || ctx.agent.chassis.subsystems[required] > 0.05) {
    return null;
  }
  return {
    code: "CMD_REJECTED",
    message: `[CMD_REJECTED] ${required} subsystem worn out: service(self, repair) first`,
    details: { subsystem: required },
  };
}

function resolveRequiredSubsystem(ctx: GuardContext): SubsystemId | null {
  const { command } = ctx;
  if (command.tool === "engage" && command.verb === "jam") {
    return "radio";
  }
  if (command.tool === "engage" && command.verb === "occupy") {
    return "drive";
  }
  if (command.tool === "service") {
    return command.action === "tow" ? "drive" : null;
  }
  return ctx.meta.subsystem;
}
