/** Short answers to what the viewer did. Read out by screen readers as they arrive. */

import type { ReactElement } from "react";
import { toast, Toaster as Sonner } from "sonner";

const TOAST_MS = 4500;
const TOAST = "!left-0 !right-0 mx-auto !w-fit max-w-full rounded-lg border px-3.5 py-2 text-f13 font-bold shadow-hud";

export function Toaster(): ReactElement {
  return (
    <Sonner position="top-center" offset={{ top: 76 }} mobileOffset={{ top: 76 }} duration={TOAST_MS}
      toastOptions={{ unstyled: true, classNames: { default: `${TOAST} border-teal bg-[rgba(12,74,70,0.96)]`, error: `${TOAST} border-danger bg-[rgba(127,29,29,0.96)]` } }} />
  );
}

export function say(text: string, isError = false): void {
  if (isError) toast.error(text, { id: text, icon: null }); else toast(text, { id: text });
}
