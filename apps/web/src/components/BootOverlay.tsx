/** Says so when the world cannot be reached. While it loads, the globe itself is the loading screen. */

import type { ReactElement } from "react";
import type { Phase } from "./use-world.js";

export function BootOverlay(props: { readonly phase: Phase; readonly onRetry: () => void }): ReactElement | null {
  if (props.phase === "ready") return null;
  if (props.phase === "loading") return <div className="boot-note" role="status">Reaching Earth…</div>;
  return (
    <div className="boot-note" role="alert">
      <span>No signal from Earth.</span>
      <button type="button" className="btn btn-primary" onClick={props.onRetry}>Try again</button>
    </div>
  );
}
