/** Inscribed plates with their lineage: who cut them and whose text they carry on. */

import type { ReactElement } from "react";
import type { PlateView } from "../types.js";
import { Card, CardTitle, MUTED } from "../../ui/card.tsx";

function lineage(plate: PlateView): string {
  const origin = plate.copyOfMaker ? `after ${plate.copyOfMaker} · copy no. ${String(plate.generation)}` : "original";
  return `${plate.maker} · ${plate.madeAt} · ${origin} · ${String(plate.conditionPct)}% legible${plate.structureId ? ` · kept in a structure` : ""}`;
}

export function PlateList(props: { readonly title: string; readonly plates: readonly PlateView[] | undefined }): ReactElement | null {
  if (!props.plates || props.plates.length === 0) return null;
  return (
    <Card>
      <CardTitle>{props.title}</CardTitle>
      {props.plates.map((plate) => (
        <div key={plate.id} className="mt-1.5 border-l-2 border-muted pl-[7px]">
          <div className="wrap-anywhere">“{plate.text}”</div>
          <div className={MUTED}>{lineage(plate)}</div>
        </div>
      ))}
    </Card>
  );
}
