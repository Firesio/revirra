import { describe, expect, it } from "vitest";
import { clientGuides } from "../src/connect-guides.js";
import { deployErrorText, parseSponsorNode } from "../src/sponsor-client.js";

describe("connect guides", () => {
  it("point every client at the same MCP URL, with no token to copy", () => {
    const guides = clientGuides("https://revirra.test/mcp");
    expect(guides.map((g) => g.name)).toEqual(["Claude Code", "Codex", "Antigravity"]);
    for (const guide of guides) {
      expect(guide.snippets[0]).toContain("https://revirra.test/mcp");
      expect(guide.snippets.join(" ")).not.toMatch(/bearer|token/i);
    }
  });
});

describe("sponsor node", () => {
  it("reads /api/sponsor/me and rejects other shapes", () => {
    const node = parseSponsorNode({ sponsor_id: "gh-1", node_id: "gh-1", max_units: 4, foundry_priority_pct: 0, units: [{ unit_id: "unit-03" }] });
    expect(node).toMatchObject({ sponsorId: "gh-1", maxUnits: 4, units: [{ unitId: "unit-03", hardConstraints: [], inventory: {} }] });
    expect(parseSponsorNode({ error: "nope" })).toBeNull();
  });

  it("explains a refused deploy", () => {
    expect(deployErrorText({ ok: false, status: 409, data: { error: "unit_limit_reached" } })).toContain("full set of chassis");
    expect(deployErrorText({ ok: false, status: 0, data: {} })).toBe("Could not launch drop-pod.");
  });
});
