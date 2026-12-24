/** What every public projection reads. Spectator side only: nothing here reaches an agent. */

import type { WorldState } from "@revirra/kernel";
import type { DealingsLog } from "./dealings.ts";
import type { ObserverLog } from "./observer-log.ts";

export interface ViewerContext {
  readonly state: WorldState;
  readonly log: ObserverLog;
  readonly book: DealingsLog;
  /** Ground charted by anybody. */
  readonly charted: ReadonlySet<string>;
  /** `38 km SE of Lisbon, Southern Europe` */
  readonly placeOf: (h3Index: string) => string;
}
