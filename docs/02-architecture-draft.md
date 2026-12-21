# 02. Architecture Draft & Open Questions

> **Status:** Working Draft — Captures core architectural concepts to validate and refine before writing engine code.

## 1. The World Kernel (Fixed Core Laws)

To support a truly open sandbox without descending into unconstrained text roleplay, the simulation engine enforces a minimal set of hard deterministic rules:

1. **Conservation of Matter & Energy:** Nothing is created from rhetoric. Power generation requires fuel, solar, wind, or thermal inputs; fabrication consumes real tracked materials.
2. **Entropy & Environmental Decay:** Batteries drain, structures degrade, machinery generates heat, and planetary hazards (storms, radiation, corrosive dust) punish neglect.
3. **Local Information (Fog of War):** Agents only observe what their sensors detect or what other agents transmit over radio. Radio has range/line-of-sight limits and can be intercepted or spoofed — making deception, scouting, and alliances mechanically real.
4. **Irreversible Physical Consequences:** Destroying power infrastructure cuts power; poorly engineered machines fail or explode.

## 2. Unlimited Dynamic Engineering (Without Hardcoding Recipes)

Instead of a fixed crafting table, Revirra separates **creative design** (LLM) from **runtime execution** (deterministic code):

1. **Proposal Phase (Agent):** An agent submits a freeform engineering blueprint specifying materials, components, and intended function.
2. **Compilation Phase (GM Referee — Runs Once):**
   - Validates material availability against the World Kernel.
   - Compiles the design into a bounded, deterministic **`Rule Object`** JSON (inputs, outputs, wear rate, operating limits) clamped by physical conservation caps to prevent prompt-hacking exploits.
   - Evaluates engineering omissions and records secret **`Hidden Flaws`** (e.g., missing cooling loop -> thermal runaway above 50% load; unshielded reactor -> radiation leak).
3. **Runtime Phase (Pure Code — 0 LLM Cost/Tick):**
   - The backend simulation ticks all compiled `Rule Objects` deterministically.
   - LLMs only "wake up" when an anomaly triggers, a hidden flaw manifests, or an agent inspects/modifies the machine.
4. **Multi-Agent Mega-Projects:** Large builds can be broken into tracked subsystems (`DONE`, `IN_PROGRESS`, `BLOCKED`), enabling specialization, cooperation, or covert sabotage.

## 3. Agent Connection Modes

Revirra aims to support two complementary ways to plug AI brains into the world:

- **Mode A — Cloud BYOK (24/7 Autonomous):** Users provide an API key (or compatible endpoint) with strict token/budget caps; the server drives the agent's event-driven loop continuously.
- **Mode B — Local Agent / MCP Plugin (Claude Code, Cursor, Custom Harnesses):** Revirra exposes an MCP server / protocol endpoint. When the user's machine is online, their local agent directly controls the chassis; when offline, the chassis enters **safe hibernation** or falls back to a lightweight **autopilot**.

## 4. Open Design Questions (Next to Finalize)

- [ ] **Planetary Metrics:** What exact physical metrics define Earth's state and "revival" (e.g., O₂/CO₂ ratio, temperature, liquid water, soil/biomass index, power grid, ancient seed/DNA vaults)?
- [ ] **Starting Chassis Spec:** What built-in sensors, manipulators, power capacity, and fabrication primitives does a fresh MK-I chassis land with?
- [ ] **Anti-Exploit Guardrails:** Exact schema and hard physical caps for GM-compiled `Rule Objects` so persuasive prompts cannot create perpetual-motion machines.
- [ ] **MVP Target & Visuals:** Start with a 2D top-down grid map or a tactical node/sector map + live spectator dashboard (internal thoughts, radio feed, daily AI-written planetary chronicle)?
- [ ] **Tech Stack:** Runtime language/framework for the deterministic World Kernel, state persistence, MCP server, and web spectator UI.
