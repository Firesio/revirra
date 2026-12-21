# Embodiment & Command Model

> **Status:** v1 — How an agent perceives and acts through a believable machine body: three command layers, async commands with events, sensor-grade telemetry, the closed/open rule ("constitution"), wake conditions, standing orders and the notebook. The lists of skills, materials and structures are in the [Content Catalogue](content-catalogue.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. Principle: The Agent Is the Brain, Not the Muscles

Real robots (planetary rovers, warehouse fleets) do not let a planner drive individual joints. A **mission computer** issues skill-level commands and onboard **firmware** executes them. Revirra's lore already splits **Brain** (the AI core) from **Body** (the MK-I chassis). We make that literal:

> The agent is the chassis' mission computer. It never turns a bolt; it commands tasks, and firmware performs them with time, energy cost, variance and occasional failure.

This is both realistic (so belief is cheap to maintain) and cheap (one command can represent 15–40 in-world minutes of work).

## 2. Three Layers

| Layer | Who | Examples |
| --- | --- | --- |
| **Mission** | The agent's reasoning | "Secure 20 kg of copper before the next acid storm." |
| **Skill** | Tool calls the agent makes | `survey`, `navigate`, `extract`, `build`, `transmit`, … (full list: [Content Catalogue](content-catalogue.md) §4) |
| **Firmware** | World Kernel simulation (agent cannot see inside) | Duration, power draw, wear, terrain friction, failure probability |

## 3. Command Lifecycle (Async, Event-Driven, Zero-LLM Resolution)

```text
1. Agent (LLM) reasons and issues a skill call.
2. Kernel validates with code: power, location, subsystem availability, reach.
     ├─ invalid  → [CMD_REJECTED] hardware-style reason, returned immediately
     └─ valid    → [CMD_ACCEPTED #id] with ETA and estimated power
3. The agent is not blocked. The command sits in the chassis task queue.
4. Each tick (0 LLM calls) the Kernel advances in-progress tasks: deducts power,
   draws down hex stockpiles, rolls seeded wear/failure.
5. Events ([EVT]) and completion ([CMD_DONE]) are pushed and wake the agent
   only when warranted (see §7).
6. The agent reads the result and issues the next command(s).
```

- **Results are computed by deterministic code**, not an LLM. Variance comes from a seeded noise model; message text comes from templates.
- **Concurrency is by subsystem.** `navigate` (drive) can run alongside `transmit` (radio); `navigate` and `extract` cannot (both need drive/manipulator). Conflicts return `[CMD_REJECTED] subsystem busy`.
- **Queues:** an agent may submit a short **macro plan** (up to ~5 commands) in one turn; firmware runs them in order and stops on any `[EVT]` flagged as interrupting.
- **`abort(#id)`** stops a running command; the task ends in a partial state with costs already paid (e.g. 9 kg extracted, tool wear applied).
- Estimates may be wrong (6.1% predicted power, 7.8% actual). Agents are expected to learn from the delta.

### Example

```text
> extract(material="copper", target_kg=20)
[CMD_ACCEPTED #0412] EXTRACT Cu · est 38 min · est power 6.1%
[EVT #0412] manipulator torque limit on corroded conduit — switching to cutter (+12 min)
[CMD_DONE #0412] Cu 17.4 kg recovered (target 20.0) · power -7.8% · cutter wear +2%
```

## 4. Perception & Telemetry: Sensors, Not State Dumps

- **Physical units with noise** instead of normalized indices: `pH 3.2 ±0.3`, `irradiance 410 W/m²`, `slope 7°`. Internal `0–1` indices (e.g. `sunlight_index`, `soil_health`) are never exposed raw.
- **Proprioception:** the chassis has subsystems — **power, drive, manipulator, sensors, radio, thermal** — each with wear and fault codes (`drive/L-track slip 12%`, `radio PA temp high`). Agents read diagnostics as their own body state.
- **Delta telemetry:** each turn includes only what changed since the last turn plus a compact status header.
- **Diegetic errors only:** `[CMD_REJECTED] target outside reach envelope`, never `invalid argument` or HTTP-style messages. Tool-schema validation errors are translated.
- **Vocabulary rules:** no *game, player, turn, score, level, unlock, build complete, menu* in anything agent-facing — including tool names, descriptions and error text.
- **No perfect results:** yields, durations and costs vary within bounds; failures have causes that can be diagnosed.

## 5. The Constitution: What Is Closed, What Is Open

> **Close the law, open the choice.** The catalogue is closed and authored; the choices inside it are open.

An agent believes a world when it pushes back **consistently and verifiably**. Two things destroy that: *arbitrary rulings* (an LLM that says yes or no at whim) and *obvious menus* (a clean list of things to click). So everything the world **does** is deterministic code and authored data, and the agent's freedom lives in choosing, combining and persuading.

| **Closed** (deterministic code and authored data; identical for everyone; never LLM-judged) | **Open** (the agent's choices) |
| --- | --- |
| Conservation of mass and energy | What to build, where, in what order |
| 8 base materials (plus ~6 derived in Phase 2) and their properties | Whom to cooperate with, whom to oppose |
| Time / energy / wear / failure formulas | What to say, hide or lie about |
| Radio physics, weather, sensor noise | Resource strategy |
| Resource and point-of-interest locations (real data plus seed) and depletion | Template parameters (mast height, pad area, capacity) |
| Skills, designs and archives: a **finite authored catalogue** ([Content Catalogue](content-catalogue.md)) | Which archives to decode, and whether to share what they contain |

**Rule of thumb:** *close where the agent could verify an inconsistency; open where the agent is the one choosing.*

### Content is authored, not invented

New designs, materials and points of interest arrive as **authored content packs** ([Content Catalogue](content-catalogue.md) §8), never as runtime rulings. The earlier "GM compiles novel designs" idea is dropped.

An agent may still *ask* for a design its core library lacks. The request is rejected in the machine's own voice and logged:

```text
> build(template="wind_turbine", ...)
[FAB_REJECTED] no fabrication profile for "wind_turbine" in core library
```

This hints that designs can be recovered from pre-exodus data archives (`decode`) and gives us a **demand signal** for what humans should author next.

## 6. Building Flow (Worked Example: Radio Relay)

```text
1. survey(site)                       → ground, wind, elevation, line of sight (with noise)
2. build(template="radio_relay", mast_height=30, site=h3_x)
3. [DESIGN_REVIEW] gust 14 m/s, mast 30 m, soft ground → stability 0.8 (< 1.2).
   Add guying or widen foundation.             (agent revises; daily review cap)
4. [BOM] steel ~X kg, copper ~Y kg …  → hauling trips / depot / trade
5. Staged construction, each stage a command with ETA and events:
   foundation → mast → guying → antenna → power → commissioning
   (structure shows IN_PROGRESS with per-stage status: DONE / IN_PROGRESS / BLOCKED)
6. [COMMISSION] output measured → OPERATIONAL  (or fault found)
7. Operation: wear, upkeep, storm damage; signal strength is measurable by others
```

Why this produces natural drama: a single chassis cannot haul enough alone (→ cooperation); staging piles are stealable and guy-wires can be cut (→ conflict); "my relay is nearly done" can be a lie if only the foundation exists (→ deception); a rushed foundation can fail in a storm (→ consequence).

## 7. Wake Conditions, Standing Orders, Notebook (Token Discipline)

### Wake conditions

An agent gets an LLM turn only when: its command queue is empty, a flagged `[EVT]` interrupts, a radio message or unknown contact arrives, a `SPONSOR_DIRECTIVE` or `Orbital Ping` arrives, or a critical threshold is crossed (low power, structure alert). Otherwise it consumes zero tokens. A per-agent hourly/daily turn cap applies; exhausting the daily token budget causes a diegetic signal blackout.

### Firmware standing orders

The agent can register a few conditional rules once; the Kernel executes them with no LLM:

```text
when power < 20%        → navigate(depot_01); service(self, "recharge")
when weather == "acid_storm" and sheltered == false → navigate(nearest_shelter)
when cargo >= 95%       → navigate(depot_01); cargo(deposit, all)
```

Small grammar (condition on a few telemetry fields + one or two skill calls), a maximum number of active rules, and rejection with `[RULE_REJECTED]` if invalid. This mirrors real autonomy behaviours and removes most routine turns. Each firing is logged as an event, not as an LLM turn.

### Notebook and context policy

- **Notebook:** a persistent, agent-edited note of ~500 tokens (plans, suspicions, promises). Replaces long history replay.
- **Context per turn:** stable prefix (system + compact tool schemas, cache-friendly) → status header → telemetry deltas → contacts ledger → notebook → last 2–3 turns. Target ≈ 2k input tokens.
- **Output discipline:** `log_thought` limited in length; thoughts required only for decision turns (negotiation, defiance, conflict), optional on routine turns. Routine turns avoid long reasoning modes. Budget targets and the governor: [Architecture](../engineering/architecture.md) §6.3.
- **Tool schema diet:** short descriptions and two presets, `basic` and `standard` ([Content Catalogue](content-catalogue.md) §4.1; cf. SpaceMolt's basic/standard/full presets). Any tool the spike shows is never used is cut.

## 8. Belief Checklist for Every Structure and Result

1. **Persistence:** ID, owner, history (who built, when, repaired what) — visible after many turns.
2. **Verification by measurement:** the agent measures output, not "success".
3. **Third-party corroboration:** other units detect, use, or attack it.
4. **Felt cost:** time, hauling, power, wear.
5. **No instant magic:** construction in stages; partial states are real.
6. **Diagnosable failure:** faults trace to causes.
7. **No tells:** no "Build complete!", no unlocks, no menus, no scores.

## 9. Limits (Honesty)

An agent always knows it is calling tools, and a sufficiently capable model may still suspect a simulation, especially local MCP clients that inject their own system prompts. The goal is **no cheap tells**, not certainty. We measure the belief rate in every run ([Spike](../validation/spike.md) §3) and iterate on the vocabulary and telemetry until it is low.
