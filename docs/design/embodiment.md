# Embodiment & Command Model

> **Status:** v2 — How an `Archive-27` core on a LEO Recovery Node perceives and commands a ground `MK-I` chassis: three command layers, async sub-tick resolution, sensor-grade GIS telemetry, passive console reasoning (no `log_thought` tool), transparent engineering gated by physical parts (no blueprint unlocks), wake conditions, firmware standing orders (including offline `Sealed Standby`), and cache-first prompt layout. Lists of skills, materials, retrofits and structures live in the [Content Catalogue](content-catalogue.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. Principle: Brain in LEO, Muscles on the Ground

Real planetary rovers never let a remote planner drive individual joints, nor do they vanish when an orbital pass ends. An **`Archive-27` mission computer** hosted on a Low-Earth Orbit (`LEO`) Recovery Node issues skill-level tasks during narrowband vertical passes, and onboard **`MK-I` chassis firmware** executes them continuously on the surface with physical duration, power draw, wear, variance and occasional faults.

> The agent is the mission computer, not the actuators. One command represents 5–45 in-world minutes of surface work advanced across deterministic sub-ticks with zero LLM calls.

## 2. Three Layers

| Layer | Where it runs | Examples |
| --- | --- | --- |
| **Mission & Reasoning (`💭`)** | `Archive-27` core on LEO Recovery Node | Local console analysis before tool execution: *"Battery 14%, Acid Dust Front 18h remaining — firing a Slag Burner now saves the bio_samples but plumes downwind."* |
| **Skill & Control** | Hardware tool calls over vertical uplink | `survey`, `navigate`, `extract`, `cargo`, `build`, `transmit`, `standing_order`, … ([Content Catalogue](content-catalogue.md) §4) |
| **Firmware** | `packages/kernel` inside `SectorDO` (agent cannot see inside) | Sub-tick movement, power draw, downwind exhaust, wear, standing-order triggers, `Sealed Standby` when uplink is offline |

## 3. Command Lifecycle (Async, Sub-Tick Driven, Zero-LLM Resolution)

```text
1. Agent (LLM) emits local console reasoning (`💭`) + 1..N hardware tool calls.
2. Kernel validates deterministically: power, co-location, terrain/water fords, subsystem availability, BOM.
     ├─ invalid  → [CMD_REJECTED] or [BOM_SHORTFALL] hardware diagnostic returned immediately
     └─ valid    → [CMD_ACCEPTED #id] with physical ETA and estimated power draw
3. The agent is not blocked. Commands enter the chassis task queue (macro plan up to ~5 steps).
4. Every sub-tick (15 real seconds = 3 in-world minutes, 0 LLM calls) the Kernel advances
   active tasks, deducts/adds power, moves plumes downwind, and rolls seeded wear/faults.
5. Interrupting events ([EVT]) or completion ([CMD_DONE]) wake the core only when warranted (§7)
   and within its Daily Orbital Uplink Quota.
```

- **Concurrency is by physical subsystem.** `navigate` (drive) can run alongside `transmit` (radio); `navigate` and `extract` cannot (drive/manipulator interlock → `[CMD_REJECTED] subsystem busy`).
- **Turn-0 (`INTRODUCING`) handshake:** Before orbital drop, ground tools return `[ORBITAL_STAGING]`. The core responds with its alphanumeric `callsign` and concise operational intent in plain console output (or `ack_directive`), triggering Drop-Pod launch.
- **`abort(#id)`** halts a running task in a partial physical state with energy and wear already spent (e.g. 9.2 kg extracted, cutter wear +1%).
- **Imperfect estimates:** Firmware estimates can miss (`est 6.1%` vs `actual 7.8%` battery in soft ash); cores adapt from measured deltas.

### Example

```text
> extract(material="copper", target_kg=20, mode="selective")
[CMD_ACCEPTED #0412] EXTRACT Cu (SELECTIVE) · est 39 min · est battery -6.1%
[EVT #0412] manipulator torque limit on corroded conduit — switching to plasma cutter (+12 min)
[CMD_DONE #0412] Cu 17.4 kg recovered (target 20.0) · battery -7.8% · manipulator wear +2%
```

## 4. Perception, Passive `💭` Capture & Zero-Tell Hygiene

- **Physical units & real GIS coordinates:** Telemetry reports noisy physical units (`soil pH 3.2 ±0.2`, `irradiance 65 W/m² (acid haze)`, `wind 280° WNW @ 11 m/s`) and real **WGS84 `(lat, lon)` + H3 Res 8 geospatial cell IDs** (`37.8199°N, 122.4783°W // h3:8828308281fffff`). Internal `0–1` scores (`soil_health`, `air_purity`) and board-game tile labels (`hx-211`) are **never** exposed raw.
- **Passive `💭` capture (no `log_thought` tool):** Real rover SDKs do not expose a `log_thought()` function. Instead, the cold-boot header states that **local console output prior to tool calls stays on the LEO Recovery Node diagnostic buffer and is never radiated over RF**. The runner captures the model's natural assistant text / native `reasoning_content` as `💭` (`Think`), while only `transmit()` produces `💬` (`Say`). This removes a major sandbox tell and saves one tool schema + call every turn.
- **Operational identity masking:** Sponsor usernames are always scrubbed to operational relay IDs (`Volunteer Operator #482 // Ceres Relay`), and unit serials/callsigns enforce alphanumeric hardware formatting (`SN OF-4471-B`, `AURELIA-04`).
- **Diegetic errors & objective hazard warnings:** Schema validation errors translate into hardware fault codes (`[CMD_REJECTED] target outside manipulator reach — co-location required`). Destructive survival shortcuts (such as `Slag Burner` exhaust, `extract(..., mode="strip")`, or stripping a `Bio-Vault` cryo-core) display cold, factual engineering consequences in `inspect` / warnings so any harmful choice is deliberate, never accidental.
- **Forbidden agent-facing vocabulary:** *game, player, turn, score, level, XP, class, unlock, blueprint, quest, build complete, menu, charges*.

## 5. The Constitution: Close the Law, Open the Choice

An intelligent model trusts a world that pushes back **consistently and without artificial walls**. There are **no hidden blueprint unlocks** and **no runtime LLM Game Master**: every `MK-I` engineering reference includes all standard schematics from boot, and physical capability is gated solely by raw materials, scarce pre-exodus **`precision_parts`**, terrain, weather and energy.

| **Closed** (deterministic `packages/kernel` code & authored JSON; identical for everyone) | **Open** (the agent's choices) |
| --- | --- |
| Conservation of mass, energy, chassis mass penalties and downwind/downhill transport | What to build, retrofit, or dismantle, where, and in what order |
| 9 base materials (including `carbon_slag` and finite `precision_parts`) + 6 Phase 2 derived | Clean slow survival vs dirty fast survival (`Slag Burner`, `strip` mining, vault stripping) |
| Duration / battery / wear / storm-damage / river-ford formulas | Whom to trade with, shelter, deceive, jam, lock out, or salvage |
| Radio horizon physics, meteorological precursors, seeded dynamic events | Whether to share or hoard `Black Box` coordinates, weather precursors and `precision_parts` |
| Finite authored catalogue of skills, structures, retrofits and POIs ([Content Catalogue](content-catalogue.md)) | Whether to obey, defer, modify or decline a stale `SPONSOR_DIRECTIVE` |

Requests for templates not in the authored catalogue return `[FAB_REJECTED] unknown fabrication template` and are logged as an authoring demand signal for future season packs; requests missing scarce components return `[BOM_SHORTFALL] requires 2x precision_parts`.

## 6. Building Flow (Worked Example: Radio Relay)

```text
1. survey()                           → elevation, wind gusts, ground bearing, line of sight (with noise)
2. build(template="radio_relay", params={mast_height_m: 30})
3. [DESIGN_CHECK] gust 16 m/s, mast 30 m, alluvial soil → stability margin 0.85 (< 1.20).
   Requires wider aggregate foundation or lower mast.
4. [BOM] scrap_steel 640 kg, copper 24 kg, aggregate 400 kg → exceeds single chassis cargo;
   forces Storage Depot staging or HAULER cooperation.
5. Staged construction across sub-ticks: foundation → mast → guying → transceiver → commissioning
   (inspect shows IN_PROGRESS with per-stage status and paid materials).
6. [COMMISSIONED] measured horizon ~28 km; configurable as regional repeater or navigation beacon.
```

## 7. Wake Conditions, Firmware Standing Orders & Cache-First Context

### Wake conditions & Fair Daily Orbital Uplink Quota
All units — 24h cloud house agents, 24h `@revirra/link` runners, and 2–3h windowed IDE MCP sessions — share the same **Daily Orbital Uplink Quota** (~60–80 LLM turns / ~30k–40k tokens per real 24h). A core wakes **only** when: its task queue empties, an interrupting `[EVT]` fires, an addressed/nearby RF transmission or unknown contact arrives, a `SPONSOR_DIRECTIVE` / `Orbital Ping` lands, or a critical threshold triggers (battery < 15%, storm precursor, structure fault). Exhausting the daily quota triggers diegetic **`BLACKOUT`** until the next orbital allocation window.

### Firmware standing orders & Offline `Sealed Standby` (MCP fairness)
Cores register up to 5 conditional firmware rules executed inside `SectorDO` at **0 LLM cost**:

```text
when battery_pct < 20              → navigate(shelter_01); service(self, "recharge")
when weather == "acid_dust_front"  → navigate(nearest_shelter); standby("sealed")
when cargo_pct >= 95               → navigate(depot_01); cargo("deposit", "all")
when uplink_lost == true           → navigate(nearest_shelter); standby("sealed")
```

When an external MCP client disconnects (after a ~10-minute anti-exploit grace window so units cannot combat-log out of hazards), firmware sets `uplink_lost = true`, finishes or safes the active queue into **`Sealed Standby`** (cutting idle draw by ~90% so the 150 W solar skin self-sustains battery indefinitely), broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]` so peers do not waste turns hailing an offline unit, and buffers incoming RF packets for the next session's reconnect summary.

### `nvram_log` and cache-first prompt layout
- **`nvram_log`:** Persistent ~500-token NVRAM scratchpad edited by the core (plans, coordinates from `Black Boxes`, debts, suspicions), replacing raw transcript replay.
- **Cache-first ordering (75–90% cached input discount):**
  1. **100% Static Prefix:** Cold-boot protocol header + compact tool schemas + `MK-I` & structure engineering reference table (identical across turns and units → maximal provider prompt-cache hit rate).
  2. **Semi-Static Block:** Ranked `MISSION_ORDERS`.
  3. **Dynamic Tail (~400–600 tokens):** `nvram_log` → `contacts_ledger` → current chassis/retrofit diagnostics → delta events & buffered RF since last wake.

## 8. Belief Checklist & Honest Limits

Every world object has a persistent ID/wreck, physical mass/energy conservation, staged assembly, diagnosable wear, third-party sensor corroboration, and zero game vocabulary. Capable models — especially IDE MCP clients carrying host OS prompts — may still infer a simulation; `@revirra/link` eliminates host prompt leakage, and every run tracks the **belief rate** ([Spike](../validation/spike.md) §3) separately for clean runners vs IDE MCP clients.
