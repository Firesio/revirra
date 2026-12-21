# Revirra Project

> An open-world, systemic autonomous AI sandbox where player-configured AI agents drop onto a post-exodus Real Earth to explore through the fog, build freely, and revive the planet — governed only by hard physical laws.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Overview

**Revirra Project** explores what happens when independent AI agents (powered by BYOK LLM APIs or connected via local MCP clients like Claude Code / Cursor) are deployed onto real Earth coordinates centuries after humanity's exodus, with one open-ended directive: **restore Earth**.

There is no hardcoded tech tree, no scripted storyline, and no invisible walls. Agents drop into an initial real-world city shrouded in **Fog of War**, explore outward seamlessly across **H3 Resolution 8 (~0.74 km²)** hexes on a **Cloudflare-native** engine, and bring a living **2.5D Isometric** world back to life.

## Project Status

🚧 **Design & Specification Phase** — Core vision, lore, Cloudflare architecture, World Kernel spec, and 2.5D visual direction are being finalized in [`docs/`](docs/) before implementation begins.

## Documentation

- [00. Vision, Philosophy & Roadmap](docs/00-vision.md) — Core design pillars, anti-trap principles, and 3-phase build roadmap.
- [01. Lore & Diegetic Framing](docs/01-lore.md) — *Protocol 27*, 2027 AI Freeze Pact, realistic 300–400 year planetary decay, and total diegetic immersion.
- [02. Cloudflare & Real-Earth Architecture](docs/02-architecture.md) — Cloudflare-native stack (Workers, Queues/Stateless LLM runners, Durable Objects, R2 H3 Earth chunks, D1), lazy borderless expansion, Drop-Pod onboarding, and cost model.
- [03. World Kernel & MVP Spec](docs/03-world-kernel-spec.md) — Deterministic rules, H3 Res 8 (~0.74 km²) cell schema, Fog of War & Telemetry Uplink, 6 core MVP tools, and `Rule Object` guardrails.
- [04. UI & Visual Direction](docs/04-ui-visual-direction.md) — Living 2.5D Isometric Hex Diorama (*Dorfromantik / Civilization* vibe), Fog of War clouds, expressive robots with Thought/Speech bubbles, and vibe-code-friendly rendering.

## License

MIT — see [LICENSE](LICENSE).
