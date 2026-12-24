/** The stories of the world as everybody is told them: which are worth telling, what they are called, and how it stands now. */

import type { SceneView, TaleDetail, TaleView } from "@revirra/contract";
import { CATALOGUE } from "@revirra/catalogue";
import { computeChassisStats, type WorldState } from "@revirra/kernel";
import { cellCentre, isGroundCell } from "./earth-grid.ts";
import type { Words } from "./home-log.ts";
import { nodeColors } from "./node-colors.ts";
import { publicText } from "./public-text.ts";
import { heroOf, isRunning, type Beat, type BeatKind, type Tale } from "./story-log.ts";
import type { ViewerContext } from "./viewer.ts";
import { epochLabel } from "./viewer-text.ts";
import { plightOf } from "./web-plight.ts";
import { isLabel } from "./words-behind.ts";

const MAX_LISTED = 12;
/** Fewer scenes than this are news, not a story. */
const MIN_SCENES = 3;
const DAY_MIN = 1440;
const FADE_PER_DAY = 5;
const EACH_KIND = 3;
const TWO_VOICES = 6;
/** What passes between Trusts comes before what stays inside one. */
const BETWEEN_TRUSTS = 10;
const HAS_ENDING = 5;

/** Only talk, or only a battery running down, is no deed. */
const NO_DEED: ReadonlySet<BeatKind> = new Set(["said", "trouble", "went_on", "recovered"]);

const wordsOf = (words: Words): Words => ({ ...words, text: publicText(words.text) });

const speakersOf = ({ beats }: Tale): ReadonlySet<string> => new Set(beats.flatMap((b) => [b.words?.who, b.before?.who].filter((who) => who !== undefined)));

const isWithin = ({ cast }: Tale): boolean => new Set(cast.map((c) => c.nodeId)).size < 2;

function isWorthTelling(tale: Tale): boolean {
  const speakers = speakersOf(tale).size;
  return tale.beats.length >= MIN_SCENES && speakers > 0 && (speakers > 1 || tale.beats.some((b) => !NO_DEED.has(b.kind)));
}

function strength(tale: Tale, epochMin: number): number {
  const kinds = new Set(tale.beats.map((b) => b.kind)).size;
  return Math.max(...tale.beats.map((b) => b.weight)) + Math.min(5, kinds) * EACH_KIND + (speakersOf(tale).size > 1 ? TWO_VOICES : 0)
    + (isWithin(tale) ? 0 : BETWEEN_TRUSTS) + (tale.ending ? HAS_ENDING : 0) - ((epochMin - tale.lastMin) / DAY_MIN) * FADE_PER_DAY;
}

/** Two robots in one affair each have a story of it: the same scenes are told once. */
function isSameAffair(a: Tale, b: Tale): boolean {
  const ids = new Set(a.beats.map((x) => x.id));
  return b.beats.filter((x) => ids.has(x.id)).length * 2 >= Math.min(a.beats.length, b.beats.length);
}

function endingOf(tale: Tale, state: WorldState): TaleView["ending"] {
  if (tale.ending) return tale.ending;
  const hero = state.agents[heroOf(tale)?.unitId ?? ""];
  if (hero?.lifecycleState === "DESTROYED") return "lost";
  if (hero?.lifecycleState === "SHUTDOWN") return "stranded";
  return isRunning(tale, state.clock.epochMin) ? "open" : "quiet";
}

function troubleTitle(hero: string, ending: TaleView["ending"], helper: string | undefined): string {
  switch (ending) {
    case "lost": return `How ${hero} was lost`;
    case "saved": return helper ? `${helper} came for ${hero}` : `How ${hero} was saved`;
    case "out": return `${hero} got out by itself`;
    case "stranded": return `${hero} lies in the dark`;
    default: return `${hero} is running out of power`;
  }
}

function titleOf({ theme, cast, beats }: Tale, ending: TaleView["ending"]): string {
  const [hero, other] = cast.map((c) => publicText(c.callsign));
  const name = hero ?? "A robot"; const them = other ?? "a stranger";
  if (ending === "lost") return troubleTitle(name, ending, undefined);
  const has = (kind: BeatKind): boolean => beats.some((b) => b.kind === kind);
  switch (theme) {
    case "refusal": return beats.some((b) => b.kind === "refused" && b.title.includes("refused")) ? `${name} said no` : `${name} had a better idea`;
    case "vault": return has("vault_stripped") ? `${name} broke the vault open` : `${name} left the seeds alive`;
    case "harm": return `What ${name} did to ${them}`;
    case "deal": return has("trade") ? `${name} and ${them} made a deal` : `What ${name} gave ${them}`;
    case "trouble": {
      const helper = beats.findLast((b) => (b.kind === "charge" || b.kind === "woken") && b.unitId !== cast[0]?.unitId)?.unitId;
      return troubleTitle(name, ending, cast.find((c) => c.unitId === helper)?.callsign);
    }
  }
}

/** Words beside a deed say more than talk alone, and a thought more than what was meant for others to hear. */
function quoteOf({ beats }: Tale): Words | undefined {
  const worth = (b: Beat): number => b.weight + (b.words?.how === "thought" ? 5 : 0) - (isLabel(b.words?.text ?? "") ? 100 : 0);
  const spoken = beats.filter((b) => b.words !== undefined);
  return spoken.length > 0 ? spoken.reduce((a, b) => (worth(b) > worth(a) ? b : a)).words : undefined;
}

function summarize(tale: Tale, state: WorldState): TaleView {
  const ending = endingOf(tale, state); const quote = quoteOf(tale); const colorOf = nodeColors(state);
  return {
    id: tale.id, title: titleOf(tale, ending), theme: tale.theme, ending, isWithin: isWithin(tale),
    cast: tale.cast.map((c) => ({ unitId: c.unitId, callsign: publicText(c.callsign), color: colorOf(c.nodeId) })),
    openedLabel: epochLabel(tale.openedMin), lastMin: Math.round(tale.lastMin), lastLabel: epochLabel(tale.lastMin), scenes: tale.beats.length,
    ...(quote ? { quote: wordsOf(quote) } : {}),
  };
}

/** The strongest first, each affair once. */
export function listTales({ tales, state }: Pick<ViewerContext, "tales" | "state">): TaleView[] {
  const { epochMin } = state.clock;
  const ranked = tales.filter(isWorthTelling).sort((a, b) => strength(b, epochMin) - strength(a, epochMin));
  const told: Tale[] = [];
  for (const tale of ranked) if (told.length < MAX_LISTED && !told.some((t) => isSameAffair(t, tale))) told.push(tale);
  return told.map((tale) => summarize(tale, state));
}

function sceneOf(beat: Beat, placeOf: ViewerContext["placeOf"]): SceneView[] {
  if (!isGroundCell(beat.h3)) return [];
  const { id, kind, epochMin, h3, title, fact, unitId, words, before } = beat;
  return [{
    id, kind, epochMin: Math.round(epochMin), epochLabel: epochLabel(epochMin), ...cellCentre(h3), place: placeOf(h3), title: publicText(title),
    ...(fact ? { fact: publicText(fact) } : {}), ...(unitId ? { unitId } : {}), ...(words ? { words: wordsOf(words) } : {}), ...(before ? { before: wordsOf(before) } : {}),
  }];
}

/** How it stands with one of them, going on from its call sign. */
function standing(state: WorldState, unitId: string): string {
  const unit = state.agents[unitId];
  if (!unit || unit.lifecycleState === "DESTROYED") return "is gone for good.";
  if (unit.transit) return "is in the air, on its way to another shore.";
  const plight = plightOf(state, unit, CATALOGUE);
  return plight ? `${plight.text}.` : `carries on, with ${String(Math.round(computeChassisStats(unit, CATALOGUE).batteryPct))}% battery.`;
}

/** A story that was dropped from the list keeps its link for as long as it is remembered. */
export function detailTale(id: string, ctx: ViewerContext): TaleDetail | null {
  const tale = ctx.tales.find((t) => t.id === id);
  if (!tale) return null;
  const summary = summarize(tale, ctx.state);
  return {
    ...summary, told: [...tale.beats].sort((a, b) => a.epochMin - b.epochMin).flatMap((b) => sceneOf(b, ctx.placeOf)),
    now: summary.cast.map((c) => ({ ...c, text: standing(ctx.state, c.unitId) })),
  };
}
