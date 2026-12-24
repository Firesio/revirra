/** What is open on `/play`, as it stands in the address, so that a link shows the same thing. */

import type { LatLon } from "./geo.js";
import type { UnitView } from "./types.js";

export type JoinTab = "agent" | "deploy";
export type ChronicleTab = "stories" | "radio" | "robots" | "trusts" | "charter";

const JOIN_TABS: readonly JoinTab[] = ["agent", "deploy"];
const CHRONICLE_TABS: readonly ChronicleTab[] = ["stories", "radio", "robots", "trusts", "charter"];
/** Public ids of robots and buildings only: nothing about a node or a sponsor ever goes into the address. */
const PUBLIC_ID = /^[A-Za-z0-9_-]{1,40}$/;

export interface LinkState {
  /** `?robot=` */
  readonly robot: string | null;
  /** `?cell=lat,lon`: the ground somebody opened. A robot wins over it. */
  readonly cell: LatLon | null;
  /** `?building=`: one building in that cell. */
  readonly building: string | null;
  /** `?chronicle=`: it may stay open under a robot or a cell. */
  readonly chronicle: ChronicleTab | null;
  /** `?home=1`: the viewer's own node, as they find it on coming back. It never says whose. */
  readonly home: boolean;
  /** `?join=`: the dialog on top. */
  readonly join: JoinTab | null;
}

export const NOTHING_OPEN: LinkState = { robot: null, cell: null, building: null, chronicle: null, home: false, join: null };

function parseCell(raw: string | null): LatLon | null {
  const match = /^(-?\d{1,2}(?:\.\d{1,6})?),(-?\d{1,3}(?:\.\d{1,6})?)$/.exec(raw ?? "");
  if (!match) return null;
  const lat = Number(match[1]); const lon = Number(match[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

const parseId = (raw: string | null): string | null => (raw !== null && PUBLIC_ID.test(raw) ? raw : null);

/** Anything that does not read well is left out, never an error. */
export function parseLink(params: URLSearchParams): LinkState {
  const robot = parseId(params.get("robot"));
  const cell = robot ? null : parseCell(params.get("cell"));
  return {
    robot, cell,
    building: cell ? parseId(params.get("building")) : null,
    chronicle: CHRONICLE_TABS.find((t) => t === params.get("chronicle")) ?? null,
    home: params.get("home") === "1",
    join: JOIN_TABS.find((t) => t === params.get("join")) ?? null,
  };
}

export function cellKey(at: LatLon): string {
  return `${at.lat.toFixed(4)},${at.lon.toFixed(4)}`;
}

export function formatLink(link: LinkState): URLSearchParams {
  const params = new URLSearchParams();
  if (link.robot) params.set("robot", link.robot);
  else if (link.cell) {
    params.set("cell", cellKey(link.cell));
    if (link.building) params.set("building", link.building);
  }
  if (link.chronicle) params.set("chronicle", link.chronicle);
  if (link.home) params.set("home", "1");
  if (link.join) params.set("join", link.join);
  return params;
}

/** The address somebody can send to a friend. */
export function linkUrl(origin: string, robot: string | null): string {
  const query = formatLink({ ...NOTHING_OPEN, robot }).toString();
  return `${origin}/play${query ? `?${query}` : ""}`;
}

/** Only a change of tab: it replaces the history entry instead of adding one. */
export function isSameView(a: LinkState, b: LinkState): boolean {
  return a.robot === b.robot && a.building === b.building && (a.cell && cellKey(a.cell)) === (b.cell && cellKey(b.cell))
    && a.home === b.home && (a.chronicle === null) === (b.chronicle === null) && (a.join === null) === (b.join === null);
}

export type LinkedRobot =
  | { readonly kind: "found"; readonly unit: UnitView }
  | { readonly kind: "waiting" | "gone" };

/** A link can name a robot that was lost since, or one that never was. */
export function linkedRobot(units: readonly UnitView[], unitId: string, hasWorld: boolean): LinkedRobot {
  const unit = units.find((u) => u.unitId === unitId);
  if (unit) return { kind: "found", unit };
  return { kind: hasWorld ? "gone" : "waiting" };
}
