/** Public data a viewer asks for only when looking closely: one region's charted ground, one chassis. */

import type { HexCell } from "@revirra/kernel";
import { regionOf } from "./earth-grid.ts";
import { publicJson } from "./snapshots.ts";
import type { ViewerContext } from "./viewer.ts";
import { projectGround } from "./web-ground.ts";
import { detailUnit } from "./web-units.ts";

export async function readPublicDetail(request: Request, url: URL, ctx: ViewerContext, readGround: (cells: readonly string[]) => Promise<HexCell[]>): Promise<Response | null> {
  if (request.method !== "GET") return null;
  const [, rpc, kind, id = ""] = url.pathname.split("/");
  if (rpc !== "rpc") return null;
  if (kind === "ground") {
    const cells = [...ctx.charted].filter((h3) => regionOf(h3) === id);
    return publicJson(JSON.stringify({ region: id, ground: projectGround(ctx.state, await readGround(cells)) }));
  }
  const unit = kind === "units" ? ctx.state.agents[id] : undefined;
  return unit ? publicJson(JSON.stringify(detailUnit(unit, ctx))) : null;
}
