/** Picks what is worth watching right now, and says it in one sentence. */

import { humanizeAgentText } from "./display-format.js";
import type { Camera } from "./camera.js";
import { alongPath, clamp, distanceKm, type LatLon } from "./geo.js";
import type { IconName } from "./icons.js";
import { isSpeaking } from "./overlay/bubbles.js";
import type { HighlightItem, UnitView, WorldView } from "./types.js";
import { resolveUnitStatus } from "./unit-status-badge.js";

export interface Story extends LatLon {
  readonly key: string;
  /** Happening now, or something that already passed. */
  readonly live: boolean;
  readonly label: string;
  readonly icon: IconName;
  readonly headline: string;
  readonly says?: string;
  readonly channel?: string;
  readonly thinks?: string;
  readonly place: string;
  readonly unitId?: string;
  readonly callsign?: string;
  readonly epochLabel?: string;
  /** How far away to watch it from. */
  readonly distKm: number;
}

const DOING: Readonly<Record<string, string>> = {
  navigate: "is on the move", extract: "is mining", scavenge: "is searching the ruins", build: "is building", service: "is making repairs",
  dismantle: "is taking something apart", survey: "is surveying the ground", inscribe: "is cutting a message into steel", move_plate: "is moving an inscribed plate",
  cargo: "is loading cargo", give: "is handing over supplies", lift: "is getting ready to launch",
};

const TASK_TENSION: Readonly<Record<string, number>> = { build: 38, lift: 58, give: 45, inscribe: 44, service: 32, dismantle: 34, scavenge: 30, extract: 24, survey: 26, navigate: 22 };

interface Moment {
  readonly tension: number;
  readonly text: string;
}

function inStormOnLowPower(unit: UnitView): boolean {
  return unit.weather !== "clear" && unit.batteryKwh / Math.max(1, unit.batteryMaxKwh) < 0.3;
}

/** The most telling thing about a robot at this minute. */
export function momentOf(unit: UnitView, epochMin: number): Moment {
  const { transit, taskProgress: task } = unit;
  // A lasting state. The moment it happened is a story of its own, with its own weight.
  if (unit.belief.status === "AWAKENED") return { tension: 66, text: "no longer believes in its world" };
  if (transit) return transit.landsAtEpochMin - epochMin < 9 ? { tension: 88, text: "is about to land" } : { tension: 62, text: "is in flight" };
  if (inStormOnLowPower(unit)) return { tension: 84, text: "is caught in a storm with little power left" };
  if (unit.visor === "blackout") return { tension: 60, text: "has gone dark" };
  if (unit.belief.status === "DRIFTING") return { tension: 72, text: "is starting to doubt what it sees" };
  const speaking = isSpeaking(unit, epochMin) ? 36 : 0;
  if (task) return { tension: (TASK_TENSION[task.tool] ?? 20) + speaking, text: DOING[task.tool] ?? "is at work" };
  return { tension: 8 + speaking, text: speaking > 0 ? "is on the radio" : "is standing by" };
}

const ROBOT_KM = 26;

/** Where to stand to see a robot, or the whole arc of one in flight. */
export function cameraFor(unit: UnitView): Camera {
  if (!unit.transit) return { lat: unit.lat, lon: unit.lon, distKm: ROBOT_KM };
  const { from, to } = unit.transit;
  return { ...alongPath(from, to, 0.5), distKm: clamp(distanceKm(from, to) * 1.7, 400, 19_000) };
}

function unitStory(unit: UnitView, epochMin: number): Story {
  return {
    key: unit.unitId, live: true, label: "Live", icon: resolveUnitStatus(unit).icon, place: unit.transit ? "" : unit.place,
    headline: `${unit.callsign} ${momentOf(unit, epochMin).text}`, unitId: unit.unitId, callsign: unit.callsign, ...cameraFor(unit),
    ...(isSpeaking(unit, epochMin) && unit.latestRadio ? { says: unit.latestRadio, ...(unit.latestRadioChannel ? { channel: unit.latestRadioChannel } : {}) } : {}),
    ...(unit.latestThought ? { thinks: unit.latestThought } : {}),
  };
}

const CATEGORY_ICON: Readonly<Record<HighlightItem["category"], IconName>> = {
  ecological_dilemma: "flask", biosphere_milestone: "leaf", chassis_loss: "close", conflict: "alert", world_event: "wind",
  infrastructure: "hammer", cooperation: "box", defiance: "question", betrayal: "thought",
};

export function highlightIcon(category: HighlightItem["category"]): IconName {
  return CATEGORY_ICON[category];
}

/** World minutes during which something counts as just happened. */
const RECENT_MIN = 45;

/** Close to what happened, or far enough to see all of a storm. */
export function highlightDistKm(item: HighlightItem): number {
  return item.radiusKm ? item.radiusKm * 4 : 32;
}

export function highlightStory(item: HighlightItem, epochMin: number, place: string): Story | null {
  if (item.lat === undefined || item.lon === undefined) return null;
  const live = epochMin - item.epochMin <= RECENT_MIN;
  return {
    key: item.id, live, label: live ? "Just now" : `Earlier · ${item.epochLabel}`, icon: highlightIcon(item.category), lat: item.lat, lon: item.lon, place, distKm: highlightDistKm(item),
    headline: humanizeAgentText(item.title), epochLabel: item.epochLabel,
    ...(item.radio ? { says: item.radio, ...(item.radioChannel ? { channel: item.radioChannel } : {}) } : {}), ...(item.thought ? { thinks: item.thought } : {}),
    ...(item.unitId ? { unitId: item.unitId } : {}), ...(item.callsign ? { callsign: item.callsign } : {}),
  };
}

function highlightTension(item: HighlightItem, epochMin: number): number {
  const age = Math.max(0, epochMin - item.epochMin);
  return item.score * (age <= RECENT_MIN ? 0.95 : 0.45 * Math.exp(-age / 4320));
}

interface Candidate {
  readonly tension: number;
  readonly story: Story;
}

function placeOf(world: WorldView, item: HighlightItem): string {
  const { lat, lon } = item;
  if (lat === undefined || lon === undefined) return "";
  return world.units.find((u) => u.unitId === item.unitId && !u.transit && distanceKm(u, { lat, lon }) < 40)?.place ?? "";
}

/** Everything there is to watch, tensest first. */
function candidates(world: WorldView, ownedIds: readonly string[]): readonly Candidate[] {
  const { epochMin } = world;
  const units = world.units.map((u) => ({ tension: momentOf(u, epochMin).tension + (ownedIds.includes(u.unitId) ? 12 : 0), story: unitStory(u, epochMin) }));
  const flying = new Set(world.units.filter((u) => u.transit).map((u) => u.unitId));
  const past = world.highlights.filter((h) => !flying.has(h.unitId ?? "")).flatMap((h) => {
    const story = highlightStory(h, epochMin, placeOf(world, h));
    return story ? [{ tension: highlightTension(h, epochMin), story }] : [];
  });
  return [...units, ...past].sort((a, b) => b.tension - a.tension);
}

/** The tensest thing not shown lately. `seen` lists story keys, newest last. */
export function pickStory(world: WorldView, seen: readonly string[], ownedIds: readonly string[]): Story | null {
  const ranked = candidates(world, ownedIds);
  const fresh = ranked.find((r) => !seen.includes(r.story.key));
  if (fresh) return fresh.story;
  // Everything was shown: start over with whatever was seen longest ago.
  const oldest = seen.find((key) => ranked.some((r) => r.story.key === key));
  return ranked.find((r) => r.story.key === oldest)?.story ?? null;
}

/** The same story as the world tells it now. */
export function storyByKey(world: WorldView, key: string): Story | null {
  return candidates(world, []).find((c) => c.story.key === key)?.story ?? null;
}
