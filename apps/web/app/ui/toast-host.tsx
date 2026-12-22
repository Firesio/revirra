/** The toasts themselves. Screen readers read each one as it arrives. */

import { useEffect, type ReactElement } from "react";
import { toast, Toaster } from "sonner";
import { queue } from "./toast-queue.ts";

const TOAST_MS = 4500;
/** A live region is only read out if it was there before the words. */
const SETTLE_MS = 100;
const TOAST = "!left-0 !right-0 mx-auto !w-fit max-w-full rounded-lg border px-3.5 py-2 text-f13 font-bold shadow-hud";

function drain(): void {
  for (const { text, isError } of queue.waiting.splice(0)) {
    if (isError) toast.error(text, { id: text, icon: null }); else toast(text, { id: text });
  }
}

export function ToastHost(): ReactElement {
  useEffect(() => {
    const timer = window.setTimeout(() => { queue.drain = drain; drain(); }, SETTLE_MS);
    return () => { window.clearTimeout(timer); queue.drain = null; };
  }, []);
  return (
    <Toaster position="top-center" offset={{ top: 76 }} mobileOffset={{ top: 76 }} duration={TOAST_MS}
      toastOptions={{ unstyled: true, classNames: { default: `${TOAST} border-teal bg-[rgba(12,74,70,0.96)]`, error: `${TOAST} border-danger bg-[rgba(127,29,29,0.96)]` } }} />
  );
}
