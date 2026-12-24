/** What a signed-in sponsor can do from the page, and the plain words for how it went. */

import { playSfx } from "../audio-fx.js";
import type { LatLon } from "../geo.js";
import { postSponsorDirective, postSponsorPing, type SponsorResult } from "../sponsor-client.js";
import { postDevWorld } from "../world-client.js";
import type { LocalAction } from "./TopActions.js";

type Say = (text: string, isError?: boolean) => void;

function failure(res: SponsorResult, otherwise: string): string {
  if (res.status === 401) return "Sign in first";
  if (res.status === 403) return "That robot is not yours";
  if (res.status === 404) return "Send a robot down first";
  return res.status === 429 ? "Too many requests. Wait a minute" : otherwise;
}

export function useSponsorActions(sfx: boolean, say: Say, reload: () => Promise<void>) {
  const sendDirective = async (unitId: string, text: string): Promise<boolean> => {
    const res = await postSponsorDirective(unitId, text);
    if (res.ok) playSfx("send", sfx);
    say(res.ok ? "Order sent" : failure(res, "The order did not get through"), !res.ok);
    return res.ok;
  };
  /** The same words to several robots, and one answer for all of them. */
  const tellAll = async (unitIds: readonly string[], text: string): Promise<boolean> => {
    const results = await Promise.all(unitIds.map((id) => postSponsorDirective(id, text)));
    const failed = results.filter((r) => !r.ok); const [first] = failed;
    if (failed.length < results.length) playSfx("send", sfx);
    if (!first) say("Sent"); else if (failed.length === results.length) say(failure(first, "The words did not get through"), true);
    else say(`${String(results.length - failed.length)} of ${String(results.length)} robots will hear it`, true);
    return failed.length < results.length;
  };
  const ping = async (at: LatLon, unit: { readonly unitId: string; readonly callsign: string }, place: string): Promise<boolean> => {
    const res = await postSponsorPing(at, unit.unitId, `Survey ${place}`.slice(0, 160));
    if (res.ok) playSfx("ping", sfx);
    say(res.ok ? `${unit.callsign} was asked to look at ${place}` : failure(res, "The message did not get through"), !res.ok);
    return res.ok;
  };
  const runLocal = async (action: LocalAction, at: LatLon): Promise<void> => {
    const ok = action === "advance_15m" ? await postDevWorld("advance", { count: 5 })
      : action === "advance_1h" ? await postDevWorld("advance", { count: 20 })
        : await postDevWorld("event", { kind: action, phase: "active", duration_min: action === "orbital_debris_reentry" ? 60 : 240, lat: at.lat, lon: at.lon });
    if (ok) await reload(); else say("The world refused that event", true);
  };
  return { sendDirective, tellAll, ping, runLocal };
}
