# Revirra Project — Agent & Developer Rules

Design & validation phase first: **Phase 0 (`packages/kernel` + `packages/spike-cli`, [Spike](docs/validation/spike.md)) gates all Cloudflare/UI code.** Single source of truth for every topic: **[docs/README.md](docs/README.md)**; settled choices and open questions: **[docs/decisions.md](docs/decisions.md)**.

## Core Invariants (Never Break)
- **Zero game tells in agent-facing text:** never expose *game, player, turn, score, level, XP, class, unlock, blueprint, quest, menu, charges* or raw `0–1` floats/fake grid IDs (`hx-211`) to an AI core ([Embodiment](docs/design/embodiment.md) §4). Use noisy physical units, WGS84 `(lat, lon)` + H3 Res 8 cells, and masked `Volunteer Operator #NNN` tags.
- **No `decode` unlocks, no `log_thought` tool, no runtime GM:** all schematics are transparent at boot and gated physically by materials + scarce `precision_parts`; `💭` is captured passively from local console reasoning prior to tool calls ([Content Catalogue](docs/design/content-catalogue.md) §1, §4).
- **One pure kernel (`packages/kernel`):** zero `Date.now()`, zero `Math.random()`, zero SQL/fetch/`cloudflare:*` imports — enforced by `eslint.boundaries.js` (`eslint-plugin-boundaries`, `default: "disallow"`, `no-unknown-files: "error"`). Clock, PRNG state and IDs arrive as explicit arguments ([Runtime & Design Patterns](docs/engineering/runtime-and-patterns.md) §1, §5).
- **Cloudflare & cost rules ([Architecture](docs/engineering/architecture.md)):**
  - Never await LLM calls inside `SectorDO`. `SectorDO` SQLite is the sole single-writer (`transactionSync`, dirty-row flush); public reads (`bootstrap.json`, `highlights.json`, `chronicle.json`) serve straight from R2 + CDN (`$0` egress, not single-colo `caches.default`).
  - Declare Wrangler bindings at **both** top level and `env.production`. Set AI Gateway `collectLog: false`; pace Queue consumers (`max_concurrency: 2`) against Workers AI `3040` / `20 RPM` caps; check `Origin` and persist WebSocket state via `ws.serializeAttachment()`.
  - Escape `<` and `>` before wrapping external RF/directives in `<untrusted_rf>`; keep `@revirra/link` free of host OS shell/file tools.
  - Never set Cloudflare's account-wide hard spend cap (use email spend alerts + in-DO `BLACKOUT`).

## Code & Verification Standards
- **Size & types:** max **400 lines/file**, **40 lines/function**; zero `any`, zero `as` casts, zero `@ts-ignore` / `@ts-expect-error`.
- **Two-pool tests & verification:** pure logic runs in one fast Node Vitest pool (`vitest.node.config.ts`); Worker/DO tests run in `@cloudflare/vitest-plugin` (≤ 5 files/process, never `@cloudflare/vitest-pool-workers`). Expand-first migrations locked by `shipped.json`. Run `npm run verify` locally (`.githooks`) and on public PR CI; deploy via Cloudflare Workers Builds.
- **Docs discipline:** one fact, one home ([docs/README.md](docs/README.md)); log scope/direction changes in [docs/decisions.md](docs/decisions.md) in the same commit.
