/** Every picture that ships is one the map can show, and the sheets are cut the way they were packed. */

import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";
import * as z from "zod/mini";
import { animSheetLayout } from "../../app/game/sprite-atlas.ts";

const SHEETS = new URL("../../public/sprites/anim/", import.meta.url);
const sheet = z.object({ cols: z.number(), frames: z.number(), cellSize: z.number(), fps: z.number() });
const manifest = z.parse(z.record(z.string(), sheet), JSON.parse(readFileSync(new URL("manifest.json", SHEETS), "utf8")));

test("animated sheets are cut as their manifest says, and none is missing", () => {
  for (const [key, layout] of Object.entries(manifest)) expect(animSheetLayout(key), key).toEqual(layout);
  const files = readdirSync(SHEETS).filter((f) => f.endsWith(".webp"));
  expect(files.sort()).toEqual(Object.keys(manifest).map((key) => `${key}.webp`).sort());
});
