/** Which of a robot's words stand over a story, and how they read when somebody sends it on. */

import type { TaleDetail, WordsView } from "@revirra/contract";
import { describe, expect, test } from "vitest";
import { storyPage } from "../../server/story-page.ts";
import type { Beat, Tale } from "../../server/world/story-log.ts";
import { listTales } from "../../server/world/web-stories.ts";
import type { Words } from "../../server/world/home-log.ts";
import { HOME_H3, emptyKernel } from "./world-fixtures.ts";

const beat = (id: string, weight: number, words: Words): Beat => ({ id, kind: "charge", epochMin: 10, h3: HOME_H3, title: "OWL gave FOX 1.0 kWh", weight, words });

const tale = (beats: readonly Beat[]): Tale => ({ id: "t-1", theme: "deal", openedMin: 5, lastMin: 10, cast: [{ unitId: "a", callsign: "OWL", nodeId: "n1" }, { unitId: "b", callsign: "FOX", nodeId: "n2" }], beats: [...beats] });

const said = (text: string): Words => ({ who: "OWL", text, how: "said" });

function quoteOver(beats: readonly Beat[]): string | undefined {
  return listTales({ tales: [tale(beats)], state: emptyKernel().state })[0]?.quote?.text;
}

const preview = async (quote: WordsView): Promise<string> => {
  const told: TaleDetail = { id: "t-1", title: "What OWL gave FOX", theme: "deal", ending: "open", isWithin: false, cast: [], openedLabel: "Day 1 · 00:05", lastMin: 10, lastLabel: "Day 1 · 00:10", scenes: 3, quote, told: [], now: [] };
  return (await storyPage("https://example.test", "t-1", told).text()).match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
};

describe("the line over a story", () => {
  test("a note headed like a file never stands over it while there is a sentence", () => {
    const label = beat("1", 90, { who: "OWL", text: "Watch 4 notebook.", how: "thought" });
    expect(quoteOver([label, beat("2", 10, said("Take this, and get home before dark.")), beat("3", 5, said("I am on my way back now."))])).toBe("Take this, and get home before dark.");
    expect(quoteOver([label, label, label])).toBe("Watch 4 notebook.");
  });

  test("a preview leaves out the name and the time a call opens with, and nothing else", async () => {
    expect(await preview(said("OWL 22:50 UTC: sending you power"))).toMatch(/^OWL said: “sending you power”/);
    expect(await preview(said("OWL to FOX: sending you power"))).toMatch(/^OWL said: “sending you power”/);
    expect(await preview(said("OWL here, listen: go home"))).toMatch(/^OWL said: “OWL here, listen: go home”/);
  });
});
