# `@revirra/web`: pages, API and world

One React Router app served by one Cloudflare Worker. What the game shows and why: [UI & Visual Direction](../../docs/engineering/ui-visual-direction.md). What it asks the server for: [Runtime & Design Patterns](../../docs/engineering/runtime-and-patterns.md) §4.2. The Worker: [server README](server/README.md).

## Layout

| Path | What lives there |
| --- | --- |
| `app/root.tsx`, `routes.ts`, `routes/` | Pages: `/`, `/play`, `/connect`, `/privacy`, `/terms`, 404, `robots.txt`, `sitemap.xml`. `handle.isStatic` ships a page without JavaScript |
| `app/routes/site/` | Frame, sections and pictures of the public pages |
| `app/fonts/` | The display face of the public pages: Chakra Petch Bold, Latin only, with its licence (OFL) |
| `app/shared/` | What pages and game both use: site address, client connect guides. Imports nothing else |
| `site-build.ts`, `site-checks.ts` | After the prerender: fails the build on a broken public page and writes the security headers |
| `app/ui/` | The few components the game is built from: Tailwind, Radix primitives, native popover, toasts. The theme is `app/game/game.css`, loaded by `/play` only |
| `app/game/url-state.ts` | What `/play`'s address says is open |
| `app/game/camera.ts`, `geo.ts`, `sun.ts` | One camera from space to the ground, spherical geometry, sunlight |
| `app/game/earth/` | Shaders and the terrain tile atlas |
| `app/game/overlay/` | Robots, buildings, bubbles, flights and names, drawn in Canvas 2D |
| `app/game/director.ts`, `heading.ts`, `place-names.ts` | What the tour shows, and where on Earth that is |
| `app/game/world-client.ts`, `world-state.ts`, `sponsor-client.ts` | Snapshot, live changes, sponsor requests |
| `app/game/components/` | React components and everything else that touches the browser |
| `server/`, `workers/app.ts` | Hono gateway, OAuth, MCP, `WorldDO` (RPC); the Worker entry. Wire shapes: `packages/contract` |
| `migrations/`, `wrangler.jsonc` | Generated D1 migrations (schemas in `server/db/`) and bindings |
| `public/earth/v1/` | The baked Earth, written by `scripts/bake-earth.py` |

## Pictures of the landing page

The art was made with an image model from the game's own sprites, without text, logos or people. The film behind the title is that still, moved by code: clouds drift, lamps flicker, dust blows, and all of it returns to its start after 8 seconds. Visitors who ask for less motion get the still and no film. `globe-live-*` is a screenshot of `/play`. The robots are the sheets in `public/sprites/anim`, so new sprites show up on both pages. A replaced picture gets a new file name, because `/assets` and link previews are cached for long.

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
