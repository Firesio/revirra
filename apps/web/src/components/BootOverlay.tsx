/** Covers the map until the sector answered, or says that it did not. */

import type { ReactElement } from "react";

export function BootOverlay(props: { readonly phase: "loading" | "ready" | "unreachable"; readonly onRetry: () => void }): ReactElement | null {
  if (props.phase === "ready") return null;
  if (props.phase === "loading") return <div className="boot-overlay"><span>ACQUIRING LEO UPLINK · SEEDHEAD #01</span></div>;
  return (
    <div className="boot-overlay" style={{ flexDirection: "column", gap: 12 }}>
      <span>SECTOR UPLINK LOST</span>
      <button type="button" className="btn btn-primary" onClick={props.onRetry}>Try again</button>
    </div>
  );
}
