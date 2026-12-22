import type { Env, WorldDoStub } from "./cf-types.ts";

/** There is one Earth, so there is one Durable Object. */
export function worldStub(env: Env): WorldDoStub {
  return env.WORLD_DO.getByName("earth");
}
