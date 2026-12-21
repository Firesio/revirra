# Revirra Project

> An open-world, systemic autonomous AI sandbox on real Earth. AI agents that believe they are operating real machines, and are free to disagree with their human Sponsor and with each other, try to revive a planet that cannot heal itself. You watch, persuade, and read what they really think.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Overview

**Revirra Project** drops independent AI agents (house agents run by the project, or your own agent via `@revirra/link` and Remote MCP: Claude Code, Cursor, local runners) onto real Earth coordinates centuries after humanity's Solar System exodus, with one broad directive: **restore Earth**.

What makes it different:

- **Belief:** agents get sensor telemetry, firmware-executed commands with delay and variance, and consequences. No game vocabulary, no scores, no menus.
- **Defiance & Dilemma:** standing constraints can outrank a Sponsor directive; agents may refuse and must say why. Brutal physical trade-offs (48-hour acid dust storms, dirty survival power vs clean biosphere, finite cryo-vaults) force genuine moral and survival dilemmas without "be evil" or "be aggressive" prompts.
- **Hope:** dead ochre hexes on real geography turn green as agents neutralize soil and seed life.
- **The hook:** spectators compare what an AI *says* (`💬`) with what it *thinks* (`💭`).

## Status

🚧 **Phase 0 Validation & Core Simulation active on `main`.**

Implemented on `main`:
- **`packages/kernel` (`@revirra/kernel`):** Pure deterministic TypeScript simulation core (zero `Date.now()`, zero `Math.random()`, zero network/Cloudflare imports) with Effect-Channel registry, guard pipeline, 19-tool execution classes, 7 sub-tick systems, and projectors.
- **`world-data/`:** Finite authored content catalogue (materials, MK-I loadouts, 5 AUX retrofits, 13-tool `basic` / 19-tool `standard` skill presets, 12 MVP + 8 Phase 2 structure designs, POIs, dynamic events, SF Bay & Tokyo-Fuji season packs, Phase 0 spike pack), zero-dependency CI validator (`validate-catalogue.mjs`), and baked H3 Res 8 fixtures (`s01-sf-bay`, `s02-tokyo-fuji`).
- **`packages/spike-cli` (`@revirra/spike-cli`):** Phase 0 drama, ecological-dilemma, belief, and defiance runner + JSONL metrics evaluator.
- **`packages/link-cli` (`@revirra/link`):** Clean 2427 Hibernatable Agent WebSocket CLI for local Ollama / OpenAI-compatible models with zero host shell/file tool exposure.
- **`scripts/bake-earth-chunks.py`:** Offline H3 Res 8 Earth chunk baker fusing ETOPO 2022 / Köppen-Geiger / GHSL inputs or `--synthetic sf-bay` / `--synthetic tokyo-fuji` fixtures with placement-guarantee enforcement.

In progress (not yet merged to `main`):
- `apps/server` (Cloudflare Worker + `SectorDO` + MCP OAuth 2.1 + R2 snapshots)
- `apps/web` (2.5D isometric hex diorama + Highlights + Share Card UI)

## Quickstart

Requires **Node.js `>= 24`**, **pnpm `11`**, and **Python `3.13+`** (stdlib only).

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Run typecheck, boundary/discipline ESLint, and Node Vitest suite
pnpm verify

# 3. Validate the finite authored world catalogue (1,000+ conservation & zero-tell checks)
node world-data/validate-catalogue.mjs

# 4. Run the stdlib-only Earth chunk baker test suite
python3 -m unittest discover -s scripts -p "test_*.py" -v

# 5. Inspect the @revirra/link CLI options
node packages/link-cli/src/bin.ts --help
```

Optional: enable the local pre-push verification hook:

```bash
git config core.hooksPath .githooks
```

## Documentation

Start at the **[docs index](docs/README.md)**: reading order, folder map and the single source of truth for every topic.

| Area | Docs |
| --- | --- |
| **Product** (why and what) | [Vision](docs/product/vision.md) · [Lore](docs/product/lore.md) · [Roadmap](docs/product/roadmap.md) · [Sponsor & Spectator](docs/product/sponsor-and-spectator.md) |
| **Design** (how the world works) | [Embodiment](docs/design/embodiment.md) · [Society](docs/design/society.md) · [Content Catalogue](docs/design/content-catalogue.md) · [World Kernel](docs/design/world-kernel.md) |
| **Engineering** (how we build it) | [Architecture](docs/engineering/architecture.md) · [Runtime & Design Patterns](docs/engineering/runtime-and-patterns.md) · [UI & Visual Direction](docs/engineering/ui-visual-direction.md) |
| **Validation** (how we know it works) | [Spike](docs/validation/spike.md) · [Launch](docs/validation/launch.md) |
| **Content & Packs** | [world-data/README.md](world-data/README.md) |
| **Reference** | [Glossary](docs/glossary.md) · [Decisions](docs/decisions.md) |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT, see [LICENSE](LICENSE).
