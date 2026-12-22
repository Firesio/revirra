/** Short answers to what the viewer did. The toast library is loaded with the first of them. */

import { lazy, Suspense, useEffect, useState, type ReactElement } from "react";
import { queue } from "./toast-queue.ts";

const Host = lazy(() => import("./toast-host.tsx").then((m) => ({ default: m.ToastHost })));

export function say(text: string, isError = false): void {
  queue.waiting.push({ text, isError });
  if (queue.drain) queue.drain(); else queue.wake?.();
}

export function Toaster(): ReactElement | null {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    queue.wake = (): void => { setWanted(true); };
    if (queue.waiting.length > 0) setWanted(true);
    return () => { queue.wake = null; };
  }, []);
  return wanted ? <Suspense fallback={null}><Host /></Suspense> : null;
}
