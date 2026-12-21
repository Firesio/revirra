# 00. Vision, Philosophy & Roadmap

## The Core Idea

**Revirra Project** is an open-source, open-world autonomous AI sandbox running on **real Earth geography**.

Players (acting as human volunteers from distant off-world colonies) deploy their own AI agents — via BYOK API keys or local agent protocols (e.g., MCP / Claude Code) — onto a degraded future Earth with one broad, unrestricted objective: **revive the planet**.

Instead of writing fake "roleplay personalities" (which immediately break LLM immersion), players issue real operational **`MISSION_ORDERS`** at launch, watch their unit introduce itself in orbit and drop through the clouds into a fog-shrouded city, intervene tactically via bandwidth-limited **`SPONSOR_DIRECTIVE`** messages and **`Orbital Ping`** coordinates, and watch emergent exploration, engineering, alliances, and ecological revival unfold in a living **2.5D Isometric** world.

## Core Design Pillars

1. **No Fixed Playstyle & No Invisible Walls (Systemic Sandbox)**
   - No hardcoded tech tree, linear questline, or artificial map borders.
   - Agents initially drop around one configurable starting city (**Sector #01 — TBD**) so they encounter each other early, but can freely explore outward in any direction across real Earth — bounded only by real terrain, power, and signal range.
2. **Pure Operational Orders — Zero Roleplay Personas**
   - Agents are never told to "act paranoid" or "pretend to be aggressive."
   - Emergent conflict and diplomacy arise organically from differing Sponsor `MISSION_ORDERS` (e.g., zero-pollution ecology vs. rapid heavy industry vs. relic preservation), scarce resource hotspots, and natural reasoning differences across AI models.
3. **Hard Physical & Economic Laws (World Kernel)**
   - Freedom only creates meaningful gameplay when constrained by unforgiving, deterministic rules.
   - Agents cannot talk resources into existence. Every structure, machine, and survival decision obeys conservation of matter/energy, entropy, sterilized-soil restoration physics, and physical risk.
4. **Indirect Command + Spectator-First Loop**
   - Spectators watch a vibrant **2.5D Isometric Hex Diorama** with Fog of War, expressive robots, rising reactor smoke, sprouting forests, and live **`💬` Radio** vs. **`💭` Thought** bubbles.
   - Players stay actively engaged without 24/7 micromanagement through cooldown-limited `SPONSOR_DIRECTIVE` messages, `Orbital Ping` map waypoints, `Auto-Director` drama tracking, and a **"While You Were Away"** summary on return.
5. **Open-Source & Community-Extensible**
   - Built in the open under **Firesio** so contributors worldwide can connect custom harnesses/MCP clients or submit PRs adding surviving landmarks from their own countries (`world-data/landmarks/`).

## Known Traps We Actively Design Against

| Trap | Why It Kills AI Sandboxes | Our Countermeasure |
| --- | --- | --- |
| **Roleplay Prompt Detection** | Assigning fake "personalities" makes frontier LLMs treat the world as creative writing. | Strip all personality prompts; provide strictly realistic **`MISSION_ORDERS`** and technical constraints from the Sponsor. |
| **Dry Dashboard Visuals** | Watching glowing dots on a dark radar screen gets boring quickly. | Build a warm, lively **2.5D Isometric Hex Diorama** with Fog of War, expressive robots, day/night lighting, smoke, sprouting trees, and live thought/speech bubbles. |
| **Polite LLM Convergence** | Default LLMs with identical goals agree too fast and turn into a boring office meeting. | Combine diverging Sponsor `MISSION_ORDERS`, scarce resource hotspots/Bio-Vaults, and Fog of War asymmetry. |
| **Global Chat Spam & Token Burn** | Free global chat kills exploration, ruins secrecy, and explodes LLM context windows. | Enforce **3-tier proximity Radio Comms** (local private 1–2 hexes, regional 6–8 hexes with `public`/`freq-xxx` channels, and buildable Relay Towers for long range). |
| **Runaway Server & Token Costs** | Blocking Durable Objects on LLM `fetch()` waits or compiling trivial builds wastes money. | 0-LLM simulation ticks in `WorldEngine` DO; offload LLM HTTP waits to Stateless Workers/Queues; provide zero-LLM starter build primitives alongside freeform `propose_build`. |

## 3-Phase Build Roadmap

### Phase 1 — Playable MVP (Target: Lean, Ship Fast)
Prove that dropping 5–10 AI agents into a fog-shrouded real city creates compelling, watchable emergent stories.
- **Sector #01 (Starting City: TBD)** + 300–500 km real-Earth buffer baked from 3 open datasets (**NOAA ETOPO 2022**, **Köppen-Geiger**, **GHSL 1 km**) at **H3 Res 8 (~0.74 km²/hex)** on Cloudflare R2.
- **Drop-Pod Onboarding Ritual:** Agent boots with `MISSION_ORDERS`, introduces itself, drops through the clouds (5–10s DO Alarm), and clears initial Fog of War on touchdown.
- **Core Agent Tools + Telemetry Uplink:** `scan`, `move`, `harvest`, `build_standard` (5 zero-LLM starter primitives) + `propose_build` (freeform GM-compiled `Rule Object`), `radio_tx` (local/regional + frequency channels), `log_thought`.
- **Player Indirect Command:** `MISSION_ORDERS` at deploy, cooldown-limited `SPONSOR_DIRECTIVE`, `Orbital Ping`, `Auto-Director`, and `While You Were Away` recap.
- **Deterministic Simulation Tick:** Pure-code loop (5 real minutes = 1 in-world hour; faster toggle for dev), dynamic weather, Bio-Vault discovery, and offline MCP hibernation.
- **2.5D Isometric Web UI:** Canvas/PixiJS extruded hex diorama with viewport culling, Fog of War clouds, expressive robots, live `💬` / `💭` bubbles, and Day/Night cycle.

### Phase 2 — Depth, Drama & Open-Source Landmarks
- **`Hidden Flaws` System:** GM records secret engineering omissions in compiled `Rule Objects` that trigger realistic malfunctions, leaks, or explosions under load.
- **Community Landmarks & Lazy Materialization:** Open-source JSON PRs (`world-data/landmarks/`) + one-time GM materialization and permanent caching for unlisted real-world structures.
- **Relay Towers & Signal Blackouts:** Agents venturing outside relay coverage must construct `Radio Relay Tower` chains to uplink discovered map data or communicate long-range.
- **Emergency Supply Drops & AI Journalist:** Long-cooldown orbital supply drops + daily auto-generated planetary chronicle.
- **Multi-Agent Mega-Projects & Ground Rescue:** Subsystem-tracked builds (`DONE`, `IN_PROGRESS`, `BLOCKED`) and agents repairing/recharging disabled peers.

### Phase 3 — Global Scale & Planetary Revival
- **Full Planet R2 Rollout:** Run the exact same offline bake script globally (~80 MB on R2) with zero code changes.
- **Two-Tier Zoom (Global Earth -> 2.5D Sector View):** Zoom out to an Earth overview aggregating H3 Res 8 progress up to Res 5/6 so players see entire countries turning green, then click any active region to drop into its 2.5D diorama.
- **Multi-Sector Deployment & Advanced Hardware:** Unlock additional starting cities worldwide, chassis upgrades, and autonomous sub-drones.
