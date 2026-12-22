/** One status per robot: the emblem, the roster, the inspector and the map all read this. */

import type { Canvas2DSink } from "./canvas-port.js";
import { humanizeAgentText } from "./display-format.js";
import { type IconName, drawIcon } from "./icons.js";
import type { UnitView } from "./types.js";

export interface UnitStatus {
  readonly label: string;
  readonly icon: IconName;
  readonly bg: string;
  readonly border: string;
  readonly textColor: string;
  readonly pulse: boolean;
  /** Nothing to report: the robot wears no emblem. */
  readonly quiet: boolean;
  /** Its hold on the world is slipping: always named on the map. */
  readonly alert: boolean;
}

const TASKS: Readonly<Record<string, { readonly label: string; readonly icon: IconName }>> = {
  navigate: { label: "Moving", icon: "arrow" },
  lift: { label: "Preparing launch", icon: "arrow" },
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

const ALERT = { bg: "#dc2626", border: "#fca5a5", textColor: "#ffffff", pulse: true, quiet: false, alert: false } as const;
const WARN = { bg: "#d97706", border: "#fde68a", textColor: "#0f172a", pulse: true, quiet: false, alert: false } as const;
const REST = { bg: "#1d4ed8", border: "#93c5fd", textColor: "#eff6ff", pulse: false, quiet: true, alert: false } as const;
const WORK = { bg: "#0f766e", border: "#5eead4", textColor: "#f0fdfa", pulse: false, quiet: false, alert: false } as const;
const IDLE = { bg: "#334155", border: "#94a3b8", textColor: "#e2e8f0", pulse: false, quiet: true, alert: false } as const;

export function taskTool(unit: UnitView): string {
  return unit.taskProgress?.tool ?? "idle";
}

export function resolveUnitStatus(unit: UnitView): UnitStatus {
  if (unit.belief.status === "AWAKENED") return { ...ALERT, label: "No longer believes", icon: "alert", alert: true };
  if (unit.belief.status === "DRIFTING") return { ...WARN, label: "Has doubts", icon: "question", alert: true };
  if (unit.transit) return { ...WORK, label: "In flight", icon: "arrow" };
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

export function drawOverheadStatusEmblem(
  ctx: Canvas2DSink, status: UnitStatus, x: number, y: number, radius: number,
  timeMs: number, reducedMotion: boolean, progress?: number,
): void {
  if (status.pulse && !reducedMotion) {
    ctx.setStroke(status.border, 1.4);
    ctx.beginPath(); ctx.arc(x, y, radius + 2 + ((timeMs / 55) % 8), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill("rgba(2, 6, 12, 0.85)");
  ctx.beginPath(); ctx.arc(x, y, radius + 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.setFill(status.bg);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(progress === undefined ? status.border : "rgba(148, 163, 184, 0.45)", 1.8); ctx.stroke();
  if (progress !== undefined) {
    ctx.setStroke(status.border, 2.6);
    ctx.beginPath(); ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress); ctx.stroke();
  }
  drawIcon(ctx, status.icon, x, y, radius * 1.35, status.textColor);
}
