import { expect, test } from "vitest";
import { hasTerrainTile } from "../src/index";

test("land tiles are known without asking for a file", () => {
  for (const [lat, lon] of [[-1.3, 36.8], [51.5, -0.1], [-33.9, 151.2], [-80, 0], [64.1, -21.9], [-17.7, 178.1]] as const) expect(hasTerrainTile(lat, lon)).toBe(true);
  for (const [lat, lon] of [[-2, -22], [-45, -120], [30, -40], [89, 10]] as const) expect(hasTerrainTile(lat, lon)).toBe(false);
});
