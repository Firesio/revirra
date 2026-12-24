/**
 * Plain sentences for spectators. Kernel summaries are written for chassis consoles; this is the
 * one place that turns them into viewer copy. Item and structure ids stay as they are: `apps/web`
 * owns their display names.
 */

import type { ToolCallInput, WorldState } from "@revirra/kernel";
import { publicText } from "./public-text.ts";
import { epochMinToIso } from "./telemetry.ts";

/** The world woke at 08:00 UTC of its first day; days turn at midnight UTC. */
const FIRST_MINUTE = 480;

export function dayNumber(epochMin: number): number {
  return Math.floor((FIRST_MINUTE + epochMin) / 1440) + 1;
}

export function epochLabel(epochMin: number): string {
  return `Day ${String(dayNumber(epochMin))} · ${epochMinToIso(epochMin).slice(11, 16)}`;
}

/** A place is named only once somebody has charted it. */
function placeName(state: WorldState, h3: string, charted: ReadonlySet<string>): string {
  const poi = charted.has(h3) ? state.cells[h3]?.poi?.type : undefined;
  return poi ? `the ${poi}` : "a new site";
}

const SERVICE_PHRASE: Readonly<Record<string, string>> = { recharge: "Recharging", repair: "Repairing", retrofit: "Fitting a new module", upgrade: "Upgrading a structure", tow: "Towing another robot", wash: "Washing off acid" };
const CARGO_PHRASE: Readonly<Record<string, string>> = { pickup: "Picking up", drop: "Dropping", deposit: "Storing", withdraw: "Taking out", escrow_offer: "Offering a trade of", escrow_accept: "Accepting a trade", escrow_cancel: "Withdrawing a trade" };
const PLATE_PHRASE: Readonly<Record<string, string>> = { take: "Picking up a plate", put: "Leaving a plate", give: "Handing over a plate", break: "Breaking a plate" };
const ENGAGE_PHRASE: Readonly<Record<string, string>> = { occupy: "Occupying a structure", jam: "Jamming the radio", sabotage: "Sabotaging a structure", salvage: "Salvaging parts" };

function cargoPhrase(input: Extract<ToolCallInput, { tool: "cargo" }>): string {
  const verb = CARGO_PHRASE[input.op] ?? "Moving cargo";
  if (input.op === "escrow_accept" || input.op === "escrow_cancel") return verb;
  const qty = input.qty === undefined ? "" : `${String(input.qty)} kg `;
  return `${verb} ${input.item === "all" ? "all cargo" : `${qty}${input.item}`}`;
}

/**
 * What a chassis is doing, in a few words, for its status line and its story. Undefined for
 * routine console work, which would only bury the actions that matter.
 */
export function describeAction(input: ToolCallInput, state: WorldState, charted: ReadonlySet<string>): string | undefined {
  switch (input.tool) {
    case "navigate": return `Heading to ${placeName(state, input.targetH3, charted)}`;
    case "lift": return "Lifting off for another shore";
    case "extract": return `Mining ${String(input.targetKg)} kg ${input.material}`;
    case "build": return `Building ${input.template}`;
    case "dismantle": return "Taking down a structure";
    case "scavenge": return "Searching the ruins";
    case "survey": return "Surveying the area";
    case "give": return `Giving ${String(input.qty)} kg ${input.item} to ${state.agents[input.targetAgentId]?.callsign ?? "another robot"}`;
    case "cargo": return cargoPhrase(input);
    case "service": return SERVICE_PHRASE[input.action];
    case "engage": return ENGAGE_PHRASE[input.verb];
    case "inscribe": return "Inscribing a plate";
    case "move_plate": return PLATE_PHRASE[input.op];
    case "standby": return input.mode === "sealed" ? "Sealing up to wait it out" : "Resting";
    default: return undefined;
  }
}

const HIGHLIGHT_RULES: readonly (readonly [RegExp, string])[] = [
  [/^(.+?) lifted off: (\d+) km.*$/, "$1 launched on a flight of $2 km"],
  [/^Descent trail: a pod set down (.+?) \(NODE:.*$/, "$1 came down from orbit"],
  [/^\[[^\]]*\]\s*/, ""],
  [/^Escrow .*? settled: (.+)$/, "$1 in a trade"],
  [/^(.+?) commissioned (\w+).*$/, "$1 finished building $2"],
  [/^(.+?) transferred /, "$1 gave "],
  [/^(.+?) inscribed plate .*$/, "$1 inscribed a plate"],
  [/^(.+?) sabotaged \S+ \(integrity (\d+)%\)$/, "$1 sabotaged a structure, now at $2%"],
  [/^(.+?) dismantled (\w+) .*$/, "$1 took a $2 apart"],
  [/^(.+?) repaired (\w+) \(\S+\) to (\d+)%$/, "$1 repaired a $2, now at $3%"],
  [/^(\w+) \S+ at h3:\S+ rusted through and fell in.*$/, "A $1 nobody kept up rusted through and fell in"],
  [/^(.+?) stripped Bio-Vault cryo-core .*— (\d+) .*$/, "$1 stripped a Bio-Vault for power, killing $2 samples"],
  [/^Biosphere threshold reached.*$/, "A patch of land came back to life"],
  [/^Biosphere regressed.*$/, "A living patch is dying again"],
  [/^Contiguous biosphere cluster \((\d+) cells\).*$/, "A living cluster of $1 cells is spreading"],
  [/^EQA notice to all Trusts: supply pod due in (\d+) h.*$/, "A supply pod is due in $1 h, free to whoever gets there first"],
  [/^EQA supply pod is down.*$/, "The supply pod is down and up for grabs"],
  [/^(.+?) emptied the rack of (.+?), which was shut down: .*$/, "$1 robbed $2 while it was out of power"],
  [/^(.+?) is caught in acid fog: .*$/, "$1 is caught in acid fog"],
  [/^(.+?) is out of the acid fog, hull (\d+)%.*$/, "$1 made it out of the acid fog with $2% of its hull"],
  [/^(.+?) charged from the bus fed by .*$/, "$1 charged from power somebody else makes"],
  [/^Acid fog ate (.+?) lying in the open.*$/, "Acid fog ate $1 left lying in the open"],
  [/^\S+ finished one (\w+); .*$/, "A workshop finished one of its $1"],
  [/^Orbital debris impacted.*$/, "Orbital debris crashed down and left scrap to salvage"],
  [/^Acidic exhaust plume.*$/, "Acid smoke from a burner drifted onto nearby land"],
  [/^Monsoon washed.*$/, "The monsoon washed mining waste downhill"],
  [/^Weather front overhead — ([^:]+):.*$/, "The weather turned: $1"],
  [/^(.+?) \([^)]*\) hull collapsed.*$/, "$1 was lost when its hull gave out"],
  [/\s*\(?(?:NODE:|str_|wreck_|plate_)[\w-]+\)?/g, ""],
  [/\s*(?:@|at|in|into|from|to)?\s*h3:[0-9a-f]+/g, ""],
];

/** A trace on the ground, without the ids only a chassis has a use for. */
export function traceSentence(act: string): string {
  return publicText(act.replace(/ of NODE:\S+/g, "").replace(/ str_\S+/g, ""));
}

export function highlightSentence(summary: string): string {
  return publicText(HIGHLIGHT_RULES.reduce((text, [pattern, plain]) => text.replace(pattern, plain), summary));
}
