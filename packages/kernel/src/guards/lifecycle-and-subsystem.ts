import type { DiegeticFault, SubsystemId } from "../types/index";
import type { GuardContext } from "./pipeline";

export function lifecycleGuard(ctx: GuardContext): DiegeticFault | null {
  const state = ctx.agent.lifecycleState;
  if (state === "INTRODUCING") {
    if (
      ctx.command.tool === "ack_directive" ||
      ctx.command.tool === "nvram_log"
    ) {
      return null;
    }
    return {
      code: "ORBITAL_STAGING",
      message:
        "[ORBITAL_STAGING] chassis aboard drop pod — ground actuators offline until orbital release",
    };
  }
  if (state === "ACTIVE") {
    return null;
  }
  if (state === "SEALED_STANDBY" && ctx.meta.executionClass === 0) {
    return null;
  }
  return {
    code: "LIFECYCLE_BLOCKED",
    message: `[CMD_REJECTED] chassis state ${state} cannot accept ${ctx.command.tool}`,
    details: { lifecycleState: state },
  };
}

export function subsystemLockGuard(ctx: GuardContext): DiegeticFault | null {
  if (ctx.meta.executionClass === 0) {
    return null;
  }
  const required = resolveRequiredSubsystem(ctx);
  if (required !== null) {
    const health = ctx.agent.chassis.subsystems[required];
    if (health <= 0.05) {
      return {
        code: "CMD_REJECTED",
        message: `[CMD_REJECTED] ${required} subsystem faulted — repair required`,
        details: { subsystem: required },
      };
    }
  }
  if (ctx.meta.executionClass === 1) {
    return null;
  }
  const activeTask = ctx.agent.taskQueue[0];
  if (
    activeTask &&
    activeTask.startedAtEpochMin !== null &&
    required !== null &&
    isDriveManipulatorInterlock(activeTask.subsystem, required)
  ) {
    return {
      code: "SUBSYSTEM_BUSY",
      message: `[CMD_REJECTED] subsystem busy — active ${activeTask.subsystem} interlock prevents immediate ${required} task`,
      details: { activeSubsystem: activeTask.subsystem, requested: required },
    };
  }
  return null;
}

function resolveRequiredSubsystem(ctx: GuardContext): SubsystemId | null {
  if (ctx.command.tool === "engage" && ctx.command.verb === "jam") {
    return "radio";
  }
  if (ctx.command.tool === "engage" && ctx.command.verb === "occupy") {
    return "drive";
  }
  if (ctx.command.tool === "service" && ctx.command.action === "tow") {
    return "drive";
  }
  return ctx.meta.subsystem;
}

export function isDriveManipulatorInterlock(
  active: SubsystemId,
  requested: SubsystemId,
): boolean {
  return (
    (active === "drive" && requested === "manipulator") ||
    (active === "manipulator" && requested === "drive")
  );
}
