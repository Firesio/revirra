import { describe, expect, test } from "vitest";
import { formatLink, isSameView, linkedRobot, linkUrl, NOTHING_OPEN, parseLink, type LinkState } from "../../app/game/url-state.js";
import { unit } from "./samples.js";

const parse = (query: string): LinkState => parseLink(new URLSearchParams(query));

describe("what the address says", () => {
  test("parse and format are each other's reverse", () => {
    for (const query of ["", "robot=unit-01", "cell=-1.2882%2C36.8750", "robot=unit-02&chronicle=radio", "cell=-1.2882%2C36.8750&building=str_7", "chronicle=stories", "join=deploy", "cell=48.8500%2C2.3500&chronicle=charter&join=agent"]) {
      expect(formatLink(parse(query)).toString()).toBe(query);
      expect(parse(formatLink(parse(query)).toString())).toEqual(parse(query));
    }
  });

  test("what does not read well is left out, and a robot wins over a cell", () => {
    expect(parse("robot=%3Cscript%3E&cell=91,0&chronicle=gossip&join=now")).toEqual(NOTHING_OPEN);
    expect(parse("cell=1,2,3")).toEqual(NOTHING_OPEN);
    expect(parse("robot=unit-01&cell=1,2&building=str_7")).toMatchObject({ robot: "unit-01", cell: null, building: null });
    // A building is only found on its ground.
    expect(parse("building=str_7")).toEqual(NOTHING_OPEN);
  });

  test("the shared link names the robot and nothing else", () => {
    expect(linkUrl("https://revirra.org", "unit-01")).toBe("https://revirra.org/play?robot=unit-01");
    expect(linkUrl("https://revirra.org", null)).toBe("https://revirra.org/play");
  });

  test("only a change of tab keeps the history entry", () => {
    expect(isSameView(parse("chronicle=radio"), parse("chronicle=robots"))).toBe(true);
    expect(isSameView(parse("join=agent"), parse("join=deploy"))).toBe(true);
    expect(isSameView(parse(""), parse("chronicle=radio"))).toBe(false);
    expect(isSameView(parse("robot=unit-01"), parse("robot=unit-02"))).toBe(false);
    expect(isSameView(parse("cell=1,2"), parse(""))).toBe(false);
    expect(isSameView(parse("cell=1,2"), parse("cell=1,2&building=str_7"))).toBe(false);
  });

  test("an unknown or lost robot is said calmly, once the world is here", () => {
    const units = [unit("unit-01")];
    expect(linkedRobot(units, "unit-01", true)).toMatchObject({ kind: "found", unit: { unitId: "unit-01" } });
    expect(linkedRobot([], "unit-09", false)).toEqual({ kind: "waiting" });
    expect(linkedRobot(units, "unit-09", true)).toEqual({ kind: "gone" });
  });
});
