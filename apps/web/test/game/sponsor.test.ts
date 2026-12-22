import { afterEach, describe, expect, test, vi } from "vitest";
import { clientGuides } from "../../app/shared/connect-guides.js";
import { drawShareCardOnContext, wrapCardLines } from "../../app/game/share-card.js";
import { dispatchKeyboardShortcut, resolveKeyboardShortcut } from "../../app/game/shortcuts.js";
import { deployErrorText, fetchSponsorSession, postSponsorDeploy, postSponsorPing } from "../../app/game/sponsor-client.js";

function answer(status: number, body: object): { readonly sent: () => unknown } {
  let sent: unknown = null;
  vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => { sent = typeof init?.body === "string" ? JSON.parse(init.body) : null; return Promise.resolve(new Response(JSON.stringify(body), { status })); });
  return { sent: () => sent };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("sponsor requests", () => {
  test("a landing is sent as a point, or left to the EQA", async () => {
    const wire = answer(200, { ok: true });
    await postSponsorDeploy({ loadout: "HAULER", safety_rule: "", mission: "", landing: { lat: 64.1, lon: -21.9 } });
    expect(wire.sent()).toMatchObject({ landing: { lat: 64.1, lon: -21.9 } });
    await postSponsorDeploy({ loadout: "HAULER", safety_rule: "", mission: "", landing: undefined });
    expect(wire.sent()).not.toHaveProperty("landing");
    await postSponsorPing({ lat: 1, lon: 2 }, "u1", "look");
    expect(wire.sent()).toEqual({ target: { lat: 1, lon: 2 }, note: "look", unit_id: "u1" });
  });

  test("refusals are put into plain words", async () => {
    answer(400, { error: "landing_at_sea" });
    expect(deployErrorText(await postSponsorDeploy({ loadout: "HAULER", safety_rule: "", mission: "" }))).toMatch(/open sea/);
    answer(401, {});
    expect(await fetchSponsorSession()).toEqual({ status: "anonymous" });
    answer(500, {});
    expect(await fetchSponsorSession()).toEqual({ status: "unavailable" });
  });

  test("every client connects to the same address without a token", () => {
    const guides = clientGuides("https://example.test/mcp");
    expect(guides.every((g) => g.snippets.some((s) => s.includes("https://example.test/mcp")))).toBe(true);
    expect(JSON.stringify(guides)).not.toMatch(/bearer|token/i);
  });
});

describe("keys and the share card", () => {
  test("keys do nothing while somebody types", () => {
    expect(resolveKeyboardShortcut({ key: "h", targetTagName: "input" })).toBeNull();
    expect(resolveKeyboardShortcut({ key: "h", inDialog: true })).toBeNull();
    expect(resolveKeyboardShortcut({ key: "Escape", inDialog: true })).toBeNull();
    expect(resolveKeyboardShortcut({ key: "Escape", targetTagName: "input" })).toBe("escape_dismiss");
    const onPan = vi.fn(); const other = vi.fn();
    dispatchKeyboardShortcut({ key: "ArrowLeft" }, { onPan, onToggleAutoDirector: other, onToggleHighlights: other, onEscapeDismiss: other, onResetCamera: other });
    expect(onPan).toHaveBeenCalledWith(96, 0);
    expect(other).not.toHaveBeenCalled();
  });

  test("the card names the robot, the place and both sides", () => {
    const texts: string[] = []; const nothing = (): void => undefined;
    drawShareCardOnContext({ setFill: nothing, setStroke: nothing, setFont: nothing, fillRect: nothing, strokeRect: nothing, fillText: (t) => { texts.push(t); } }, { callsign: "HERON-01", place: "Lima, South America", epochLabel: "Day 2 · 10:00", thought: "Not yet.", radio: "All clear.", host: "example.test" });
    expect(texts).toEqual(expect.arrayContaining(["HERON-01", "Lima, South America  ·  Day 2 · 10:00", "Not yet.", "All clear."]));
    expect(wrapCardLines("word ".repeat(200))).toHaveLength(7);
  });
});
