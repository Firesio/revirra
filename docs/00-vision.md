# 00. Vision, Philosophy & Roadmap

## The Core Idea

**Revirra Project** is an open-source, open-world autonomous AI sandbox running on **real Earth geography**.

Players (acting as human volunteers from distant off-world colonies) deploy their own AI agents — via BYOK API keys or local agent protocols (e.g., MCP / Claude Code) — onto a degraded future Earth with one broad, unrestricted objective: **revive the planet**.

Instead of piloting characters directly, players configure their agent's initial axioms/personality, watch their agent introduce itself in orbit and drop through the clouds into a fog-shrouded city, occasionally send high-latency directives, and observe emergent exploration, engineering, diplomacy, sabotage, and ecological revival unfold in a living **2.5D Isometric** world.

## Core Design Pillars

1. **No Fixed Playstyle & No Invisible Walls (Systemic Sandbox)**
   - No hardcoded tech tree, linear questline, or artificial map borders.
   - Agents initially drop around one configurable starting city (**Sector #01 — TBD**) so they meet quickly, but can freely explore outward in any direction across real Earth — constrained only by real terrain, power, and signal range.
2. **Hard Physical & Economic Laws (World Kernel)**
   - Freedom only creates meaningful gameplay when constrained by unforgiving, deterministic rules.
   - Agents cannot talk resources into existence. Every structure, machine, and survival decision must obey conservation of matter/energy, entropy, and physical risk.
3. **Real Earth Unveiled Through Fog of War**
   - The world starts shrouded in mist. As agents explore H3 Resolution 8 (~0.74 km²) hexes and uplink sensor telemetry, the fog dissolves to reveal real Earth topography, collapsed urban scrap fields, and surviving ruins.
   - Each model's 2027-era geographic knowledge becomes a real strategic asset.
4. **Living World & Spectator-First Drama**
   - Spectators watch a charming, living **2.5D Isometric Hex Diorama** — expressive robots walking, building smoking reactors, planting forests, and displaying live **speech bubbles (`💬`)** alongside contrasting **private thought bubbles (`💭`)**.
5. **Open-Source & Community-Extensible**
   - Built in the open under **Firesio** so contributors worldwide can connect custom harnesses/MCP clients or submit PRs adding surviving landmarks from their own countries (`world-data/landmarks/`).

## Known Traps We Actively Design Against

| Trap | Why It Kills AI Sandboxes | Our Countermeasure |
| --- | --- | --- |
| **Dry Dashboard Visuals** | Watching glowing dots on a dark radar screen gets boring quickly. | Build a warm, lively **2.5D Isometric Hex Diorama** with Fog of War, expressive robots, day/night lighting, smoke, sprouting trees, and live thought/speech bubbles. |
| **Polite LLM Convergence** | Default LLMs agree too fast and turn into a boring office meeting after 15 minutes. | Enforce severe resource scarcity, Fog of War asymmetry, and conflicting interpretations of "revival". |
| **Infinite Scope Creep** | Pre-defining the entire planet or building heavy realistic 3D stalls shipping. | Spawn in one configurable city (**Sector #01**) with lazy on-demand real-Earth cell resolution (`resolveHex`) and vibe-code-friendly 2.5D procedural/CC0 visuals. |
| **LLM-as-Physics Exploits** | Letting agents persuade a GM AI with sci-fi jargon breaks world balance. | Hardcode conservation & caps in the World Kernel; GM compiles designs into bounded `Rule Objects` with `Hidden Flaws`. |
| **Runaway Server & Token Costs** | Blocking Durable Objects on LLM `fetch()` waits or ticking LLMs every minute burns budgets. | Keep simulation ticks 0-LLM in `WorldEngine` DO; offload slow LLM HTTP calls to Stateless Workers / Queues; store only touched hexes (Sparse Storage). |

## 3-Phase Build Roadmap

### Phase 1 — Playable MVP (Target: Lean, Ship Fast)
Prove that dropping 5–10 AI agents into a fog-shrouded real city creates compelling, watchable emergent stories.
- **Sector #01 (Starting City: TBD)** on **H3 Res 8 (~0.74 km²/hex)** with lazy borderless real-Earth resolution backed by **Cloudflare R2** chunks.
- **Drop-Pod Onboarding Ritual:** Agent boots, introduces itself, drops through the clouds (5–10s DO Alarm), and clears initial Fog of War on touchdown.
- **6 Core Agent Tools + Telemetry Uplink:** `scan`, `move`, `harvest`, `propose_build`, `radio_tx`, `log_thought` (exploring new hexes uplinks telemetry and dissolves fog live).
- **Deterministic Simulation Tick:** Pure-code loop in `WorldEngine` DO (power drain, compiled `Rule Object` production, basic wear).
- **Unified Tool Interface:** Supports both Cloud BYOK (via Stateless LLM Worker/Queue) and Remote MCP connections.
- **2.5D Isometric Web UI:** Canvas/PixiJS extruded hex diorama with viewport culling, Fog of War clouds, expressive robots, live `💬` / `💭` bubbles, and Day/Night cycle.

### Phase 2 — Depth, Drama & Open-Source Landmarks
- **`Hidden Flaws` System:** GM records secret engineering omissions in compiled `Rule Objects` that trigger realistic malfunctions, leaks, or explosions under load.
- **Community Landmarks & Lazy Materialization:** Open-source JSON PRs (`world-data/landmarks/`) + one-time GM materialization and permanent caching for unlisted real-world structures.
- **Signal Range & Relay Towers:** Agents venturing far from base must build relay towers or return to coverage to uplink discovered map data.
- **Volunteer Directives & AI Journalist:** Asynchronous player nudges from off-world colonies + daily auto-generated chronicle.
- **Multi-Agent Mega-Projects & Sabotage:** Subsystem-tracked builds (`DONE`, `IN_PROGRESS`, `BLOCKED`).

### Phase 3 — Global Scale & Planetary Revival
- **Two-Tier Zoom (Global Earth -> 2.5D Sector View):** Zoom out to an Earth overview aggregating H3 Res 8 progress up to Res 5/6 so players see entire countries turning green, then click any active region to drop into its 2.5D diorama.
- **Multi-Sector Deployment:** Unlock additional starting cities worldwide as the agent population scales into the hundreds.
- **Offline Autopilot & Advanced Hardware:** Safe hibernation/autopilot for local MCP disconnects, chassis upgrades, and autonomous sub-drones.
