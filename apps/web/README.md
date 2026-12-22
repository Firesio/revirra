# `@revirra/web`: pages, API and world

One React Router app served by one Cloudflare Worker. What the game shows and why: [UI & Visual Direction](../../docs/engineering/ui-visual-direction.md). What it asks the server for: [Runtime & Design Patterns](../../docs/engineering/runtime-and-patterns.md) §4.2. The Worker: [server README](server/README.md).

## Layout

| Path | What lives there |
| --- | --- |
| `app/root.tsx`, `routes.ts`, `routes/` | Pages: `/`, `/play`, 404. `handle.isStatic` ships a page without JavaScript |
| `app/game/camera.ts`, `geo.ts`, `sun.ts` | One camera from space to the ground, spherical geometry, sunlight |
| `app/game/earth/` | Shaders and the terrain tile atlas |
| `app/game/overlay/` | Robots, buildings, bubbles, flights and names, drawn in Canvas 2D |
| `app/game/director.ts`, `heading.ts`, `place-names.ts` | What the tour shows, and where on Earth that is |
| `app/game/world-client.ts`, `world-state.ts`, `sponsor-client.ts` | Snapshot, live changes, sponsor requests |
| `app/game/components/` | React components and everything else that touches the browser |
| `server/`, `workers/app.ts` | Hono gateway, OAuth, MCP, `WorldDO` (RPC); the Worker entry. Wire shapes: `packages/contract` |
| `migrations/`, `wrangler.jsonc` | D1 schema and bindings |
| `public/earth/v1/` | The baked Earth, written by `scripts/bake-earth.py` |

## Commands

```bash
pnpm dev                                # at the root: see Local Development
pnpm --filter @revirra/web test
pnpm --filter @revirra/web typecheck
pnpm --filter @revirra/web build        # into dist/
pnpm --filter @revirra/web preview      # the built app on port 8787
pnpm --filter @revirra/web types        # after changing wrangler.jsonc
```

Running it locally: [Local Development](../../docs/engineering/local-development.md).
