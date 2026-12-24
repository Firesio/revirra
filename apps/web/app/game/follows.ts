/** Robots somebody watches without an account. The list stays in the browser and never leaves the machine. */

import * as z from "zod/mini";
import type { MomentView, UnitDetail } from "./types.js";

const followedSchema = z.object({ unitId: z.string(), callsign: z.string() });

export type Followed = Readonly<z.infer<typeof followedSchema>>;

/** More than this is a list, not company. */
export const MAX_FOLLOWED = 6;
/** What is told about each on coming back. */
const MAX_MOMENTS = 4;

export function parseFollows(raw: string | null): readonly Followed[] {
  try { return z.safeParse(z.array(followedSchema), JSON.parse(raw ?? "[]")).data?.slice(0, MAX_FOLLOWED) ?? []; } catch { return []; }
}

/** The newest pushes out whoever has been followed longest. */
export function toggled(list: readonly Followed[], { unitId, callsign }: Followed): readonly Followed[] {
  return list.some((f) => f.unitId === unitId) ? list.filter((f) => f.unitId !== unitId) : [...list, { unitId, callsign }].slice(-MAX_FOLLOWED);
}

export interface FollowNews extends Followed {
  readonly isLost: boolean;
  /** Oldest first: only what happened since, or the latest there is on a first visit. */
  readonly moments: readonly MomentView[];
}

/** `null` is a robot the world no longer knows. */
export function newsOf(one: Followed, detail: UnitDetail | null, sinceMin: number | undefined): FollowNews {
  const since = detail?.moments?.filter((m) => sinceMin === undefined || m.epochMin > sinceMin) ?? [];
  return { ...one, isLost: detail?.isLost === true, moments: since.slice(0, MAX_MOMENTS).reverse() };
}

export const hasNews = (news: readonly FollowNews[]): boolean => news.some((n) => n.moments.length > 0);

/** What to say first: a loss before anything else, then the latest words of anybody, then the latest thing that happened. */
export function headlineMoment(news: readonly FollowNews[]): MomentView | undefined {
  const all = news.flatMap((n) => n.moments).sort((a, b) => a.epochMin - b.epochMin);
  return all.findLast((m) => m.kind === "lost") ?? all.findLast((m) => m.words !== undefined) ?? all.at(-1);
}
