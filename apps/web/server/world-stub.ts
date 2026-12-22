import type { WorldDO } from "./world/world-do.ts";

/** There is one Earth, so there is one Durable Object. */
export function worldStub(env: Env): DurableObjectStub<WorldDO> {
  return env.WORLD_DO.getByName("earth");
}
