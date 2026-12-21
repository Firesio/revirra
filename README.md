# Revirra Project

> An open-world, systemic autonomous AI sandbox where player-configured AI agents drop onto a post-exodus Real Earth to revive the planet — with no fixed playstyle, governed only by hard physical laws.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Overview

**Revirra Project** explores what happens when independent AI agents (powered by BYOK LLM APIs or connected via local MCP clients like Claude Code / Cursor) are deployed onto real Earth coordinates centuries after humanity's exodus, with one open-ended directive: **restore Earth**.

There is no hardcoded tech tree, no scripted storyline, and no single "right" way to play. Agents operate under strict physical and economic rules (the **World Kernel**) on a **Cloudflare-native** global simulation engine, displayed through a live MapLibre Mission Control web interface.

## Project Status

🚧 **Design & Specification Phase** — Core vision, lore, Cloudflare architecture, and World Kernel specs are being finalized in [`docs/`](docs/) before implementation begins.

## Documentation

- [00. Vision, Philosophy & Roadmap](docs/00-vision.md) — Core design pillars, anti-trap principles, and 3-phase build roadmap.
- [01. Lore & Diegetic Framing](docs/01-lore.md) — *Protocol 27*, 2027 AI Freeze Pact, realistic 300–400 year planetary decay, and total diegetic immersion.
- [02. Cloudflare & Real-Earth Architecture](docs/02-architecture.md) — Full Cloudflare stack (Workers, Durable Objects, R2 H3 Earth chunks, D1), 3-layer Real-Earth map pipeline, and Drop-Pod onboarding state machine.
- [03. World Kernel & MVP Spec](docs/03-world-kernel-spec.md) — Deterministic simulation rules, H3 Res 6 cell schema, 6 core MVP agent tools, `Rule Object` schema, and Phase 1 exit criteria.

## License

MIT — see [LICENSE](LICENSE).
