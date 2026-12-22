/** What a finished task tells its console: what really happened, or why nothing did. */
export interface TaskReport {
  readonly ok: boolean;
  readonly detail: string;
}

export const done = (detail: string): TaskReport => ({ ok: true, detail });
export const undone = (detail: string): TaskReport => ({ ok: false, detail });
