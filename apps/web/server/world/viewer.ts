/** What every public projection reads. Spectator side only: nothing here reaches an agent. */

import type { WorldState } from "@revirra/kernel";
import type { DealingsLog } from "./dealings.ts";
import type { NodeHomes } from "./home-log.ts";
import type { ObserverLog } from "./observer-log.ts";
import type { Tale } from "./story-log.ts";

export interface ViewerContext {
  readonly state: WorldState;
  readonly log: ObserverLog;
  readonly book: DealingsLog;
  /** What each node remembers of its own robots: only what everybody could see leaves it here. */
  readonly homes: Pick<NodeHomes, "of">;
  readonly tales: readonly Tale[];
  /** Ground charted by anybody. */
  readonly charted: ReadonlySet<string>;
  /** `38 km SE of Lisbon, Southern Europe` */
  readonly placeOf: (h3Index: string) => string;
}
