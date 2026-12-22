/** Requests parked inside the sector until their chassis has something new to report. */

interface Waiter {
  isReady: () => boolean;
  finish: () => void;
}

export class TelemetryWaiters {
  private readonly waiting = new Set<Waiter>();

  /** Resolves when `isReady` turns true after a commit, or after `maxWaitMs`. */
  wait(isReady: () => boolean, maxWaitMs: number): Promise<void> {
    if (isReady()) return Promise.resolve();
    return new Promise((resolve) => {
      const waiter: Waiter = {
        isReady,
        finish: () => {
          clearTimeout(timer);
          this.waiting.delete(waiter);
          resolve();
        },
      };
      const timer = setTimeout(waiter.finish, maxWaitMs);
      this.waiting.add(waiter);
    });
  }

  notify(): void {
    for (const waiter of [...this.waiting]) if (waiter.isReady()) waiter.finish();
  }
}
