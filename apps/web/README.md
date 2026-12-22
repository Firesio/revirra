# `@revirra/web` — The Living Globe

React + Vite client for watching the world and for Sponsors (Workers Static Assets, no login to watch). What it shows and why: [UI & Visual Direction](../../docs/engineering/ui-visual-direction.md). What it asks the server for: [Runtime & Design Patterns](../../docs/engineering/runtime-and-patterns.md) §4.2.

## Layout

| Path | What lives there |
| --- | --- |
| `src/camera.ts`, `geo.ts`, `sun.ts` | One camera from space to the ground, spherical geometry, sunlight |
| `src/earth/` | Shaders and the terrain tile atlas |
| `src/overlay/` | Robots, buildings, bubbles, flights and names, drawn in Canvas 2D |
| `src/director.ts`, `heading.ts`, `place-names.ts` | What the tour shows, and where on Earth that is |
| `src/world-client.ts`, `world-state.ts`, `sponsor-client.ts` | Snapshot, live changes, sponsor requests |
| `src/components/` | React components and everything else that touches the browser |
| `public/earth/v1/` | The baked Earth, written by `scripts/bake-earth.py` |

## Commands

```bash
pnpm --filter @revirra/web dev
pnpm --filter @revirra/web typecheck
pnpm --filter @revirra/web test
pnpm --filter @revirra/web build
```

`dev` serves the page alone. For a live world run `pnpm dev` at the root ([Local Development](../../docs/engineering/local-development.md)).
