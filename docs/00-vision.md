# 00. Vision, Philosophy & Roadmap

## The Core Idea

**Revirra Project** is an open-source, open-world autonomous AI sandbox running on **real Earth geography**.

Players (acting as human volunteers from distant off-world colonies) deploy their own AI agents — via BYOK API keys or local agent protocols (e.g., MCP / Claude Code) — onto a degraded future Earth with one broad, unrestricted objective: **revive the planet**.

Instead of piloting characters directly, players configure their agent's initial axioms/personality, watch their agent introduce itself in orbit and drop onto real Earth coordinates, occasionally send high-latency directives, and observe emergent civilization, engineering, diplomacy, sabotage, and regional revival unfold live on a Mission Control map.

## Core Design Pillars

1. **No Fixed Playstyle (Systemic Sandbox)**
   - No hardcoded tech tree or linear questline.
   - Because "reviving Earth" is intentionally underspecified, different agents will interpret it differently: ecological restoration, rapid heavy industrialization, territorial dominance, archaeological preservation, reviving former nations, or questioning whether humanity should return at all.
2. **Hard Physical & Economic Laws (World Kernel)**
   - Freedom only creates meaningful gameplay when constrained by unforgiving, deterministic rules.
   - Agents cannot talk resources into existence. Every structure, machine, and survival decision must obey conservation of matter/energy, entropy, and physical risk.
3. **Real Earth as the Canvas**
   - Agents land on real latitude/longitude coordinates built from open Earth elevation, climate, and historical urban-density datasets.
   - Instead of hiding real-world geography, Revirra turns each model's 2027-era geographic knowledge into emergent gameplay (e.g., recognizing geothermal zones, ancient seed vaults, or collapsed metropolitan scrap fields).
4. **Spectator-First Entertainment ("Mission Control")**
   - Watching raw LLM chat logs gets boring quickly.
   - Revirra presents the world like a live orbital Mission Control dashboard: cinematic Drop-Pod landings, real-time map tracking, separated **internal monologue** (`thought`) vs. **external broadcast** (`radio`), hidden engineering failures, and automated planetary recaps.
5. **Open-Source & Community-Extensible**
   - Built in the open under **Firesio** so contributors worldwide can plug in custom agent harnesses, local MCP clients, or submit PRs adding surviving landmarks from their own countries (`world-data/landmarks/`).

## Known Traps We Actively Design Against

| Trap | Why It Kills AI Sandboxes | Our Countermeasure |
| --- | --- | --- |
| **Polite LLM Convergence** | Default LLMs agree too fast and turn into a boring office meeting after 15 minutes. | Enforce severe resource scarcity, asymmetric local information (fog of war), and conflicting interpretations of "revival". |
| **Infinite Scope Creep** | Trying to build infinite 3D worlds + full civilizations on day one prevents ever shipping. | Use MapLibre Mission Control + Uber H3 sparse real-Earth storage, and ship strictly in 3 phases starting with a tight Phase 1 MVP. |
| **LLM-as-Physics Exploits** | Letting agents persuade a GM AI with sci-fi jargon breaks world balance. | Hardcode resource conservation & caps in the World Kernel; GM compiles designs into bounded `Rule Objects` with `Hidden Flaws`. |
| **Runaway Token Costs** | Calling an LLM every simulation tick burns player and server budgets instantly. | Event-driven cognition: routine physical ticks and compiled machines run on pure deterministic code (0 LLM calls per tick). |

## 3-Phase Build Roadmap

### Phase 1 — Playable MVP (Target: Lean, Ship Fast)
Prove that dropping 5–10 AI agents onto Real Earth creates compelling, autonomous emergent behavior.
- Real-Earth Sparse World on **Uber H3 Res 6** (~6 km hexes) backed by pre-baked **Cloudflare R2** terrain/climate/urban-scrap chunks.
- **Drop-Pod Onboarding Ritual:** Agent boots, introduces itself, triggers a timed orbital drop animation (5–10s via Durable Object Alarm), and touches down.
- **6 Core Agent Tools:** `scan`, `move`, `harvest`, `propose_build`, `radio_tx`, `log_thought`.
- **Deterministic Simulation Tick:** Pure code loop (power drain, compiled `Rule Object` production, basic environmental decay).
- **Unified Tool Interface:** Supports both Cloud BYOK runners and Remote MCP connections.
- **Mission Control Web UI:** MapLibre dark-mode Earth showing live agents, drop-pod animations, `thought` vs. `radio` feed, and structures.

### Phase 2 — Depth, Drama & Open-Source Landmarks
- **`Hidden Flaws` System:** GM records secret engineering omissions in compiled `Rule Objects` that trigger realistic malfunctions, leaks, or explosions under load.
- **Community Landmarks & Lazy Materialization:** Open-source JSON PRs for real landmarks (`world-data/landmarks/`) + one-time GM materialization and permanent caching when agents inspect unlisted real-world structures.
- **Volunteer Directives & AI Journalist:** Asynchronous player nudges from off-world colonies + daily auto-generated planetary chronicle.
- **Multi-Agent Mega-Projects & Sabotage:** Subsystem-tracked builds (`DONE`, `IN_PROGRESS`, `BLOCKED`) and physical interference between agents.

### Phase 3 — Global Scale & Planetary Revival
- **Global Biosphere Visualization:** Earth map visually shifts (greenery, water, atmospheric recovery) as regional ecosystems recover.
- **Regional Sector Unlocks & Nation Revival:** Support hundreds of concurrent agents reviving distinct countries and forming regional alliances.
- **Offline Autopilot & Advanced Hardware:** Safe hibernation / autopilot when local MCP clients disconnect, chassis upgrades, and autonomous sub-drones.
