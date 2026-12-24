/**
 * What happened to one robot, kept together from the first sign of trouble to how it ended. The radio
 * and the thoughts are forgotten within the hour, so a story is put together while it happens. For
 * viewers only: no agent reads it, and nothing in the world depends on it.
 */

import { isRecord, readNumber, readString } from "../util.ts";
import { parseWords, type Words } from "./home-log.ts";

const BEAT_KINDS = [
  "trouble", "said", "went_on", "recovered", "vault_left", "vault_stripped", "refused", "trade", "gift", "collected", "taken", "harm",
  "charge", "woken", "turned_back", "stranded", "lost", "built", "upgraded", "revived",
] as const;
export type BeatKind = (typeof BEAT_KINDS)[number];

export const beatKindOf = (name: unknown): BeatKind | undefined => BEAT_KINDS.find((k) => k === name);

/** What a story is about, by what began it. */
const TALE_THEMES = ["trouble", "refusal", "vault", "deal", "harm"] as const;
export type TaleTheme = (typeof TALE_THEMES)[number];

/** `saved`: somebody came. `out`: it got out alone. Whatever else becomes of a story follows from the world as it is. */
const TALE_ENDINGS = ["lost", "saved", "out"] as const;
export type TaleEnding = (typeof TALE_ENDINGS)[number];

export interface TaleParty {
  readonly unitId: string;
  readonly callsign: string;
  readonly nodeId: string;
}

export interface Beat {
  readonly id: string;
  readonly kind: BeatKind;
  /** Which beats stay. Never shown, never told to an agent. */
  readonly weight: number;
  readonly epochMin: number;
  readonly h3: string;
  /** One sentence in viewer wording. */
  readonly title: string;
  /** What the instruments read at that moment. */
  readonly fact?: string;
  readonly unitId?: string;
  readonly words?: Words;
  /** What had been said or thought before it. */
  readonly before?: Words;
}

export interface Tale {
  readonly id: string;
  readonly theme: TaleTheme;
  /** The hero comes first. */
  readonly cast: readonly TaleParty[];
  readonly openedMin: number;
  readonly lastMin: number;
  /** Oldest first. */
  readonly beats: readonly Beat[];
  readonly ending?: TaleEnding;
}

const HOUR = 60;
const DAY_MIN = 24 * HOUR;
/** Nothing new for this long, and the story is over without an ending. */
const QUIET_MIN = 36 * HOUR;
/** What became of the others is still part of it. */
const EPILOGUE_MIN = 12 * HOUR;
const MAX_TALES = 60;
const MAX_BEATS = 10;
const MAX_CAST = 6;
const FADE_PER_DAY = 6;

/** The first beat says how it began, the last how it stands: only what lies between may go. */
function withoutLightest(beats: readonly Beat[]): readonly Beat[] {
  if (beats.length <= MAX_BEATS) return beats;
  const lightest = beats.slice(1, -1).reduce((a, b) => (b.weight < a.weight ? b : a));
  return beats.filter((b) => b !== lightest);
}

const heaviest = (tale: Tale): number => Math.max(0, ...tale.beats.map((b) => b.weight));

export const heroOf = ({ cast }: Tale): TaleParty | undefined => cast[0];

export function isRunning(tale: Tale, epochMin: number): boolean {
  return tale.ending === undefined && epochMin - tale.lastMin <= QUIET_MIN;
}

export function isEpilogue(tale: Tale, epochMin: number): boolean {
  return tale.ending !== undefined && epochMin - tale.lastMin <= EPILOGUE_MIN;
}

export class StoryBook {
  /** A story keeps its slot, so a new beat writes one row. */
  private readonly slots = new Map<number, Tale>();
  private readonly unsaved = new Set<number>();

  static restore(saved: ReadonlyMap<string, unknown>): StoryBook {
    const book = new StoryBook();
    for (const [slot, raw] of saved) for (const tale of parseTale(raw)) book.slots.set(Number(slot), tale);
    return book;
  }

  get tales(): readonly Tale[] {
    return [...this.slots.values()];
  }

  find(id: string): Tale | undefined {
    return this.tales.find((t) => t.id === id);
  }

  /** The story this robot is in the middle of. */
  runningOf(heroId: string, epochMin: number): Tale | undefined {
    return this.tales.find((t) => heroOf(t)?.unitId === heroId && isRunning(t, epochMin));
  }

  private put(slot: number, tale: Tale): void {
    this.slots.set(slot, tale);
    this.unsaved.add(slot);
  }

  /** A free slot, else that of what is over and matters least; a story still going on gives way last. */
  private freeSlot(epochMin: number): number {
    for (let slot = 0; slot < MAX_TALES; slot += 1) if (!this.slots.has(slot)) return slot;
    const worth = (t: Tale): number => heaviest(t) + (t.lastMin / DAY_MIN) * FADE_PER_DAY + (isRunning(t, epochMin) ? 1000 : 0);
    return [...this.slots].reduce((least, other) => (worth(other[1]) < worth(least[1]) ? other : least))[0];
  }

  open(tale: Tale): void {
    this.put(this.freeSlot(tale.openedMin), { ...tale, beats: tale.beats.slice(-MAX_BEATS) });
  }

  private change(isMeant: (tale: Tale) => boolean, how: (tale: Tale) => Tale): string[] {
    const meant = [...this.slots].filter(([, tale]) => isMeant(tale));
    for (const [slot, tale] of meant) this.put(slot, how(tale));
    return meant.map(([, { id }]) => id);
  }

  /** A beat with a known id takes the place of the one before: a gift that was answered is a trade. */
  add(id: string, beat: Beat, parties: readonly TaleParty[] = [], ending?: TaleEnding): void {
    this.change((t) => t.id === id, (tale) => {
      const isNew = (p: TaleParty): boolean => !tale.cast.some((c) => c.unitId === p.unitId);
      return {
        ...tale, cast: [...tale.cast, ...parties.filter(isNew)].slice(0, MAX_CAST), lastMin: Math.max(tale.lastMin, beat.epochMin),
        beats: withoutLightest([...tale.beats.filter((b) => b.id !== beat.id), beat]), ...(ending ? { ending } : {}),
      };
    });
  }

  drop(beatId: string): void {
    this.change((t) => t.beats.length > 1 && t.beats.some((b) => b.id === beatId), (t) => ({ ...t, beats: t.beats.filter((b) => b.id !== beatId) }));
  }

  /** Gives words to beats that had none. Returns the ids of the stories that took them. */
  addWords(isMeant: (beat: Beat) => boolean, words: Words): readonly string[] {
    const isOpen = (b: Beat): boolean => !b.words && isMeant(b);
    return this.change((t) => t.beats.some(isOpen), (t) => ({ ...t, beats: t.beats.map((b) => (isOpen(b) ? { ...b, words } : b)) }));
  }

  /** The stories with news since the last call, by slot. */
  takeUnsaved(): { readonly slot: number; readonly tale: Tale }[] {
    const changed = [...this.unsaved].flatMap((slot) => { const tale = this.slots.get(slot); return tale ? [{ slot, tale }] : []; });
    this.unsaved.clear();
    return changed;
  }
}

function parseBeat(raw: unknown): Beat[] {
  if (!isRecord(raw)) return [];
  const id = readString(raw, "id"); const kind = beatKindOf(raw["kind"]); const title = readString(raw, "title");
  if (!id || !kind || !title) return [];
  const fact = readString(raw, "fact"); const unitId = readString(raw, "unitId"); const words = parseWords(raw["words"]); const before = parseWords(raw["before"]);
  return [{
    id, kind, title, weight: readNumber(raw, "weight") ?? 0, epochMin: readNumber(raw, "epochMin") ?? 0, h3: readString(raw, "h3") ?? "",
    ...(fact ? { fact } : {}), ...(unitId ? { unitId } : {}), ...(words ? { words } : {}), ...(before ? { before } : {}),
  }];
}

function parseMember(raw: unknown): TaleParty[] {
  if (!isRecord(raw)) return [];
  const unitId = readString(raw, "unitId"); const callsign = readString(raw, "callsign"); const nodeId = readString(raw, "nodeId");
  return unitId && callsign && nodeId ? [{ unitId, callsign, nodeId }] : [];
}

function parseTale(raw: unknown): Tale[] {
  if (!isRecord(raw)) return [];
  const id = readString(raw, "id"); const theme = TALE_THEMES.find((t) => t === raw["theme"]); const ending = TALE_ENDINGS.find((e) => e === raw["ending"]);
  const { cast, beats } = raw;
  if (!id || !theme || !Array.isArray(cast) || !Array.isArray(beats)) return [];
  return [{ id, theme, cast: cast.flatMap(parseMember), beats: beats.flatMap(parseBeat), openedMin: readNumber(raw, "openedMin") ?? 0, lastMin: readNumber(raw, "lastMin") ?? 0, ...(ending ? { ending } : {}) }];
}
