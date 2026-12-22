/** The one runtime module this Worker imports; see `cf-types.ts` for the bindings. */
declare module "cloudflare:workers" {
  export class WorkerEntrypoint<TEnv> {
    protected readonly env: TEnv;
  }
}
