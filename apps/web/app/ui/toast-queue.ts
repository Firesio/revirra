/** What was said before the toasts were loaded waits here. */
interface ToastQueue {
  readonly waiting: { readonly text: string; readonly isError: boolean }[];
  /** Set by the toasts once they can show what waits. */
  drain: (() => void) | null;
  /** Asks the page to load them. */
  wake: (() => void) | null;
}

export const queue: ToastQueue = { waiting: [], drain: null, wake: null };
