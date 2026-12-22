/** One status per robot: the emblem, the roster, the inspector and the map all read this. */

import { humanizeAgentText } from "./display-format.js";
import type { IconName } from "./icons.js";
import type { UnitView } from "./types.js";

export interface UnitStatus {
  readonly label: string;
  readonly icon: IconName;
  readonly bg: string;
  readonly border: string;
  readonly textColor: string;
  readonly urgent: boolean;
  /** Nothing to report: the robot wears no emblem. */
  readonly quiet: boolean;
}

const TASKS: Readonly<Record<string, { readonly label: string; readonly icon: IconName }>> = {
  navigate: { label: "Moving", icon: "arrow" },
  lift: { label: "Preparing launch", icon: "rocket" },
  extract: { label: "Mining", icon: "pick" },
  scavenge: { label: "Scavenging", icon: "search" },
  build: { label: "Building", icon: "hammer" },
  service: { label: "Servicing", icon: "battery" },
  cargo: { label: "Loading", icon: "box" },
  give: { label: "Handing over", icon: "box" },
  dismantle: { label: "Dismantling", icon: "hammer" },
  engage: { label: "On site", icon: "hex" },
  configure: { label: "Configuring", icon: "settings" },
  survey: { label: "Surveying", icon: "antenna" },
  inscribe: { label: "Inscribing", icon: "log" },
  move_plate: { label: "Moving plate", icon: "log" },
};

const ALERT = { bg: "#dc2626", border: "#fca5a5", textColor: "#ffffff", urgent: true, quiet: false } as const;
const WARN = { bg: "#d97706", border: "#fde68a", textColor: "#0f172a", urgent: true, quiet: false } as const;
const REST = { bg: "#1d4ed8", border: "#93c5fd", textColor: "#eff6ff", urgent: false, quiet: true } as const;
const WORK = { bg: "#0f766e", border: "#5eead4", textColor: "#f0fdfa", urgent: false, quiet: false } as const;
const IDLE = { bg: "#334155", border: "#94a3b8", textColor: "#e2e8f0", urgent: false, quiet: true } as const;

export function taskTool(unit: UnitView): string {
  return unit.taskProgress?.tool ?? "idle";
}

export function resolveUnitStatus(unit: UnitView): UnitStatus {
  if (unit.transit) return { ...WORK, label: "In flight", icon: "rocket" };
  if (unit.visor === "blackout") return { ...ALERT, label: "Shut down", icon: "close" };
  if (unit.visor === "low-power" || unit.batteryKwh / Math.max(1, unit.batteryMaxKwh) < 0.25) return { ...WARN, label: "Low power", icon: "bolt" };
  const tool = taskTool(unit);
  if (unit.visor === "sealed-standby" || tool === "standby") return { ...REST, label: "Standby", icon: "shield" };
  if (tool === "idle") return { ...IDLE, label: "Idle", icon: "dots" };
  const task = TASKS[tool];
  return { ...WORK, label: task?.label ?? tool.replace(/_/g, " "), icon: task?.icon ?? "dots" };
}

/** The running job in words, or the plain status when there is none. */
export function jobText(unit: UnitView): string {
  return unit.taskProgress?.detail ? humanizeAgentText(unit.taskProgress.detail) : resolveUnitStatus(unit).label;
}

/** Finished share of the running job, or nothing when there is none. */
export function taskProgressRatio(unit: UnitView): number | undefined {
  const tp = unit.taskProgress;
  if (!tp || tp.totalMin <= 0) return undefined;
  return Math.max(0.03, Math.min(1, 1 - tp.remainingMin / tp.totalMin));
}
