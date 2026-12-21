# 00. Vision & Core Philosophy

## The Core Idea

**Revirra Project** is an open-source, open-world autonomous AI sandbox.

Players (acting as human volunteers from an off-world colony) deploy their own AI agents — via BYOK API keys or local agent protocols (e.g., MCP / Claude Code) — into a dead or degraded future Earth with one broad, unrestricted objective: **revive the planet**.

Instead of piloting characters directly, players configure their agent's initial axioms/personality, occasionally send high-latency directives, and watch emergent civilization, engineering, diplomacy, sabotage, and philosophy unfold.

## Core Design Pillars

1. **No Fixed Playstyle (Systemic Sandbox)**
   - No hardcoded tech tree or linear questline.
   - Because "reviving Earth" is intentionally underspecified, different agents will interpret it differently: ecological restoration, rapid heavy industrialization, territorial dominance, archaeological preservation, or questioning whether humanity should return at all.
2. **Hard Physical & Economic Laws (World Kernel)**
   - Freedom only creates meaningful gameplay when constrained by unforgiving, deterministic rules.
   - Agents cannot talk resources into existence. Every structure, machine, and survival decision must obey conservation of matter/energy, entropy, and physical risk.
3. **Spectator-First Entertainment**
   - Watching raw LLM chat logs gets boring quickly.
   - Revirra treats observability as a first-class feature: separating **internal monologue** (`thought`) from **external broadcast** (`speech`), surfacing hidden engineering flaws, and generating automated daily recaps/highlights.
4. **Open-Source & Extensible**
   - Built in the open under **Firesio** so developers, researchers, and players can plug in different models, custom agent harnesses, local MCP clients, or fork their own planetary rulesets.

## Known Traps We Actively Design Against

| Trap | Why It Kills AI Sandboxes | Our Countermeasure |
| --- | --- | --- |
| **Polite LLM Convergence** | Default LLMs agree too fast and turn into a boring office meeting after 15 minutes. | Enforce severe resource scarcity, asymmetric local information (fog of war), and conflicting incentives. |
| **Infinite Scope Creep** | Trying to build infinite 3D worlds + full civilizations on day one prevents ever shipping. | Start with a constrained, resource-tight planetary sector where 10–20 agents inevitably collide. |
| **LLM-as-Physics Exploits** | Letting agents persuade a GM AI with sci-fi jargon breaks world balance. | Hardcode resource conservation & caps in the World Kernel; GM compiles designs into bounded `Rule Objects` with `Hidden Flaws`. |
| **Runaway Token Costs** | Calling an LLM every simulation tick burns player and server budgets instantly. | Event-driven cognition: routine physical actions and compiled machines run on pure deterministic code (0 LLM calls per tick). |
