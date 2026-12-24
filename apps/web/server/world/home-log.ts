/**
 * What each node will want to know when its owner comes back: a few dozen moments and who built what.
 * Kept per node, so a busy neighbour never pushes them out. For the owner's page only: no agent reads
 * it, and nothing in the world depends on it.
 */

import { isRecord, readNumber, readString, type JsonRecord } from "../util.ts";

const MOMENT_KINDS = ["lost", "revived", "refused", "harm", "trade", "taken", "woken", "gift", "charge", "turned_back", "stranded", "fell", "upgraded", "built", "talked"] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

const WAYS = ["thought", "said"] as const;

/** A robot's own words, never the server's. */
export interface Words {
  readonly who: string;
  readonly text: string;
  readonly how: (typeof WAYS)[number];
}

export interface HomeMoment {
  readonly id: string;
  readonly kind: MomentKind;
  /** Which moments stay and which come first on the page. Never shown, never told to an agent. */
  readonly weight: number;
  readonly epochMin: number;
  readonly h3: string;
  /** One sentence in viewer wording. */
  readonly title: string;
  /** What the instruments read at that moment, beside what the robot said. */
  readonly fact?: string;
  readonly unitId?: string;
  readonly callsign?: string;
  /** The node on the other side of it. */
  readonly otherNodeId?: string;
  /** What fell: it still stood before. */
  readonly template?: string;
  readonly words?: Words;
  /** What led up to it: the last words to whoever it was about, or why the goods had been left there. */
  readonly before?: Words;
}

export interface BuiltNote {
  readonly epochMin: number;
  readonly callsign: string;
  readonly words?: Words;
}

export interface HomeLog {
  readonly moments: readonly HomeMoment[];
  /** By structure, for as long as it stands. */
  readonly built: Readonly<Record<string, BuiltNote>>;
}

const MAX_MOMENTS = 40;
/** What a moment loses in weight with every day, so that news of today finds room. */
const FADE_PER_DAY = 6;
const DAY_MIN = 1440;
const EMPTY: HomeLog = { moments: [], built: {} };

/** The lightest goes first; of two alike, the older. */
function withoutLightest(moments: readonly HomeMoment[]): readonly HomeMoment[] {
  if (moments.length <= MAX_MOMENTS) return moments;
  const worth = (m: HomeMoment): number => m.weight + (m.epochMin / DAY_MIN) * FADE_PER_DAY;
  const lightest = moments.reduce((a, b) => (worth(b) < worth(a) ? b : a));
  return moments.filter((m) => m !== lightest);
}

export class NodeHomes {
  private readonly byNode = new Map<string, HomeLog>();
  private readonly unsaved = new Set<string>();

  static restore(saved: ReadonlyMap<string, unknown>): NodeHomes {
    const homes = new NodeHomes();
    for (const [nodeId, raw] of saved) homes.byNode.set(nodeId, parseHomeLog(raw));
    return homes;
  }

  of(nodeId: string): HomeLog {
    return this.byNode.get(nodeId) ?? EMPTY;
  }

  private put(nodeId: string, log: HomeLog): void {
    this.byNode.set(nodeId, log);
    this.unsaved.add(nodeId);
  }

  /** A moment with a known id takes the place of the one before: a gift that was answered is a trade. */
  add(nodeId: string, moment: HomeMoment): void {
    const log = this.of(nodeId);
    this.put(nodeId, { ...log, moments: withoutLightest([...log.moments.filter((m) => m.id !== moment.id), moment]) });
  }

  drop(nodeId: string, momentId: string): void {
    const log = this.of(nodeId);
    if (log.moments.some((m) => m.id === momentId)) this.put(nodeId, { ...log, moments: log.moments.filter((m) => m.id !== momentId) });
  }

  noteBuilt(nodeId: string, structureId: string, note: BuiltNote): void {
    const log = this.of(nodeId);
    this.put(nodeId, { ...log, built: { ...log.built, [structureId]: note } });
  }

  forgetBuilt(nodeId: string, structureId: string): void {
    const log = this.of(nodeId);
    if (!(structureId in log.built)) return;
    this.put(nodeId, { ...log, built: Object.fromEntries(Object.entries(log.built).filter(([id]) => id !== structureId)) });
  }

  /** Gives words to moments that had none, when the robot speaks of them shortly after. */
  addWords(nodeId: string, isMeant: (moment: HomeMoment) => boolean, words: Words): void {
    const log = this.of(nodeId);
    if (!log.moments.some((m) => !m.words && isMeant(m))) return;
    this.put(nodeId, { ...log, moments: log.moments.map((m) => (!m.words && isMeant(m) ? { ...m, words } : m)) });
  }

  /** The nodes with news since the last call. */
  takeUnsaved(): { readonly nodeId: string; readonly log: HomeLog }[] {
    const changed = [...this.unsaved].map((nodeId) => ({ nodeId, log: this.of(nodeId) }));
    this.unsaved.clear();
    return changed;
  }
}

function parseWords(raw: unknown): Words | undefined {
  if (!isRecord(raw)) return undefined;
  const who = readString(raw, "who") ?? ""; const text = readString(raw, "text"); const how = WAYS.find((w) => w === raw["how"]);
  return text && how ? { who, text, how } : undefined;
}

const TEXT_FIELDS = ["fact", "unitId", "callsign", "otherNodeId", "template"] as const;

function parseMoment(raw: unknown): HomeMoment[] {
  if (!isRecord(raw)) return [];
  const id = readString(raw, "id"); const kind = MOMENT_KINDS.find((k) => k === raw["kind"]); const title = readString(raw, "title");
  if (!id || !kind || !title) return [];
  const words = parseWords(raw["words"]); const before = parseWords(raw["before"]);
  const texts: Partial<Record<(typeof TEXT_FIELDS)[number], string>> = Object.fromEntries(TEXT_FIELDS.flatMap((key) => { const text = readString(raw, key); return text ? [[key, text]] : []; }));
  return [{ id, kind, title, weight: readNumber(raw, "weight") ?? 0, epochMin: readNumber(raw, "epochMin") ?? 0, h3: readString(raw, "h3") ?? "", ...texts, ...(words ? { words } : {}), ...(before ? { before } : {}) }];
}

function parseNote([structureId, raw]: [string, unknown]): [string, BuiltNote][] {
  if (!isRecord(raw)) return [];
  const words = parseWords(raw["words"]);
  return [[structureId, { epochMin: readNumber(raw, "epochMin") ?? 0, callsign: readString(raw, "callsign") ?? "", ...(words ? { words } : {}) }]];
}

function parseHomeLog(raw: unknown): HomeLog {
  const { moments, built }: JsonRecord = isRecord(raw) ? raw : {};
  return {
    moments: Array.isArray(moments) ? moments.flatMap(parseMoment) : [],
    built: isRecord(built) ? Object.fromEntries(Object.entries(built).flatMap(parseNote)) : {},
  };
}
