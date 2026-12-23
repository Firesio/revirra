/** A robot that moves, from the same sheets the live map draws. */

import type { ReactElement } from "react";

export type RobotKind = "surveyor" | "extractor" | "hauler" | "builder";

export function Robot(props: { readonly kind: RobotKind; readonly pose: "idle" | "move" | "work"; readonly className?: string }): ReactElement {
  return <div aria-hidden="true" className={`robot-sheet aspect-square ${props.className ?? ""}`} style={{ backgroundImage: `url(/sprites/anim/unit-${props.kind}-${props.pose}.webp)` }} />;
}
