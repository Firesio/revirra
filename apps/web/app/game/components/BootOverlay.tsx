/** Says so when the world cannot be reached. While it loads, the globe itself is the loading screen. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import type { Phase } from "./use-world.js";

export function BootOverlay(props: { readonly phase: Phase; readonly onRetry: () => void }): ReactElement | null {
  if (props.phase === "ready") return null;
  const note = "fixed bottom-[14%] left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 px-3.5 py-2 font-semibold [text-shadow:0_1px_4px_#000]";
  if (props.phase === "loading") return <div className={note} role="status">Reaching Earth…</div>;
  return (
    <div className={note} role="alert">
      <span>No signal from Earth.</span>
      <Button variant="primary" onClick={props.onRetry}>Try again</Button>
    </div>
  );
}
