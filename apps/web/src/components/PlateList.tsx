/** Inscribed plates with their lineage: who cut them and whose text they carry on. */

import type { ReactElement } from "react";
import type { PlateView } from "../types.js";

function lineage(plate: PlateView): string {
  const origin = plate.copyOfMaker ? `after ${plate.copyOfMaker} · copy no. ${String(plate.generation)}` : "original";
  return `${plate.maker} · ${plate.madeAt} · ${origin} · ${String(plate.conditionPct)}% legible${plate.structureId ? ` · in ${plate.structureId}` : ""}`;
}

export function PlateList(props: { readonly title: string; readonly plates: readonly PlateView[] | undefined }): ReactElement | null {
  if (!props.plates || props.plates.length === 0) return null;
  return (
    <div className="card">
      <h4>{props.title}</h4>
      {props.plates.map((plate) => (
        <div key={plate.id} style={{ marginTop: 6, paddingLeft: 7, borderLeft: "2px solid #94a3b8" }}>
          <div style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>“{plate.text}”</div>
          <div className="muted mono" style={{ fontSize: 10.5 }}>{lineage(plate)}</div>
        </div>
      ))}
    </div>
  );
}
