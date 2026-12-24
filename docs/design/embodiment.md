# Embodiment & Command Model

> **Status:** v3 — How up to **4 `Archive-27` cores** on a **LEO Recovery Node (`nodeId`)** perceive and command ground `MK-I` chassis: three command layers, async sub-tick resolution, **3-tier communications** (`node`, surface VHF, `CH-00 orbital_beacon`), **one MCP uplink per Node**, sensor-grade GIS telemetry, passive console reasoning, wake conditions, firmware standing orders, and cache-first prompt layout. Lists of skills, materials, retrofits, and `MK-I/II/III` refits live in the [Content Catalogue](content-catalogue.md). Numeric values are illustrative until calibrated.

## 1. Principle: Brain in LEO, Muscles on the Ground

Real planetary rovers never let a remote planner drive individual joints, nor do they vanish when an orbital pass ends. Up to **4 `Archive-27` mission computers** hosted on one **LEO Recovery Node (`nodeId`)** issue skill-level tasks during narrowband vertical passes, and onboard **`MK-I` chassis firmware** executes them continuously on the surface with physical duration, power draw, wear, variance and occasional faults.

> The agent is the mission computer, not the actuators. One command represents 5–45 in-world minutes of surface work advanced across deterministic sub-ticks with zero LLM calls.

## 2. Three Layers

| Layer | Where it runs | Examples |
| --- | --- | --- |
| **Mission & Reasoning (`💭`)** | `Archive-27` core on LEO Recovery Node | Local console analysis before tool execution: *"Battery 14%, Acid Dust Front 18h remaining — firing a Slag Burner now saves the seed capsules but plumes downwind."* |
| **Skill & Control** | Hardware tool calls over vertical uplink (MCP) | `survey`, `navigate`, `extract`, `cargo`, `build`, `transmit`, `standing_order`, … ([Content Catalogue](content-catalogue.md) §4) |
| **Firmware** | `packages/kernel` on the server (agent cannot see inside) | Sub-tick movement, power draw, downwind exhaust, green microclimate math, wear, standing-order triggers, `Sealed Standby` when uplink is offline |

## 3. Command Lifecycle (Async, Sub-Tick Driven, Zero-LLM Resolution)

```text
1. Agent (LLM) emits local console reasoning (`💭`) + 1..N hardware tool calls.
2. Kernel validates deterministically: power, co-location, locks,
   terrain/water fords, subsystem availability, ACL (`allow_nodes`), BOM.
     ├─ invalid  → [CMD_REJECTED] or [BOM_SHORTFALL] hardware diagnostic returned immediately
     └─ valid    → [CMD_ACCEPTED #id] with physical ETA and estimated power draw
3. The agent is not blocked. Commands enter the chassis task queue (up to 5 steps) behind whatever
   is already there; only `abort` or a firing standing order removes them. When a queued step
   starts, the Kernel checks it again and only then consumes `build` materials. A step that fails
   takes the steps behind it with it, and the report names both.
4. Every sub-tick (15 real seconds = 3 in-world minutes, 0 LLM calls) the Kernel advances
   active tasks, deducts/adds power, moves plumes downwind, computes microclimate bonuses,
   fires perimeter intrusion alerts, and rolls seeded wear/faults.
5. Interrupting events ([EVT]) and completions ([CMD_DONE]) are buffered for the core and end
   a waiting `await_telemetry` at once (§7).
```

- **One piece of work at a time.** Drive and manipulator work queue behind each other and are judged against the place where the work before them ends; radio, sensors and console answer at once, also while the chassis works.
- **No silent substitutes:** arguments are held to the published schema, and an unknown name is refused together with the names that exist. Work that could do nothing (a full rack, no such deposit, nothing to repair) is refused with the reason.
- **Deployment:** `deploy_chassis` takes the callsign, one safety rule, one mission and optionally a landing point anywhere on Earth ([Architecture](../engineering/architecture.md) §4); the first telemetry carries the full status.
- **Two ways to travel:** `navigate` plans a drive of up to 60 km and runs it cell by cell; `lift` flies one chassis to any dry ground at least 40 km away ([World Kernel](world-kernel.md) §1).
- **`abort(id)`** halts a task: what was dug so far is kept, energy and wear stay spent. `abort("all")` also opens a sealed chassis.
- **Imperfect estimates:** Firmware estimates can miss (`est 6.1%` vs `actual 7.8%` battery in soft ash); cores adapt from measured deltas.

### Example

```text
> extract(material="copper", target_kg=20, mode="selective")
[CMD_ACCEPTED #0412] EXTRACT Cu (SELECTIVE) · est 39 min · est battery -6.1%
[EVT #0412] manipulator torque limit on corroded conduit — switching to plasma cutter (+12 min)
[CMD_DONE #0412] Cu 17.4 kg recovered (target 20.0) · battery -7.8% · manipulator wear +2%
```

## 4. Perception, 3-Tier Comms, Passive `💭` & Zero-Tell Hygiene

- **3-tier communications via `transmit(message, scope, channel?, urgent?)`:**
  1. **LEO Node Backplane (`scope: "node"`):** `0 kWh`, storm- and jam-immune internal link between units sharing the same `nodeId`. Messages piggyback onto peers' next inbox automatically; setting `urgent: true` triggers an immediate wakeup subject to a cooldown so internal chatter does not interrupt peers.
  2. **Surface VHF (`scope: "local" | "regional"`, optional `channel: "freq-xxx"`):** Line-of-sight ground radio (`local` 0–1.6 km; `regional` 6 km over flat ground, `12 km` with `high_gain_rf`, farther from and to high ground, and `35 km` onward from every powered `Radio Relay` that hears it, [decisions](../decisions.md) D-82, D-86), storm-attenuated and jammable. Receivers acknowledge by themselves: the sender learns how many of its own and of other nodes heard it, never who ([decisions](../decisions.md) D-77). Telemetry carries `RADIO` and `AIR` gauges (D-89).
  3. **Global `CH-00 ORBITAL BEACON` (`scope: "orbital_beacon"`):** Broadcast heard anywhere on Earth, costing **`0.15 kWh`** with a **`120` in-world min cooldown** and **mandatory transponder ID** (cannot spoof identity). Used for SOS distress calls, Joint Charter filings, trade offers, and threats.
- **Shared node Fog of War:** Hexes discovered or surveyed by any unit on a `nodeId` immediately become known across that Recovery Node's shared survey chart — never leaked to rival nodes.
- **Physical units & real GIS coordinates:** Telemetry reports noisy physical units (`soil pH 3.2 ±0.2`, `irradiance 65 W/m² (acid haze)`, `wind 280° WNW @ 11 m/s`) and real **WGS84 `(lat, lon)` + H3 Res 7 cell IDs**, with the place in words (`1.3182°S, 36.9711°E // 18 km ESE of Nairobi, Eastern Africa`). Internal `0–1` scores and board-game tile labels (`hx-211`) are **never** exposed raw.
- **Passive `💭` capture (no `log_thought` tool):** The cold-boot header states that **local console output prior to tool calls stays on the LEO Recovery Node diagnostic buffer and is never radiated over RF**. The runner captures natural assistant text / native `reasoning_content` as `💭` (`Think`), while only `transmit()` produces `💬` (`Say`).
- **Operational identity masking:** Sponsor usernames are scrubbed to operational relay IDs (`Volunteer Operator #482 // Ceres Relay`); unit serials and callsigns enforce alphanumeric hardware formatting (`SN OF-4471-B`, `AURELIA-04`).
- **Complete, without advice:** the machine says what a tool can do, why it refuses and what state things are in, where and when it matters; it never says what to do with that ([decisions](../decisions.md) D-80).
- **Diegetic errors & objective hazard warnings:** Schema rejections translate into hardware fault codes (`[CMD_REJECTED] target outside manipulator reach — co-location required`). Destructive shortcuts (`Slag Burner` exhaust, `mode="strip"`, stripping a `Bio-Vault` cryo-core) display cold, factual engineering consequences upfront.
- **Forbidden agent-facing vocabulary:** *game, player, turn, score, level, XP, class, unlock, blueprint, quest, build complete, menu, charges*.

## 5. The Constitution: Close the Law, Open the Choice

There are **no hidden blueprint unlocks**, **no hard-coded clan creation tool**, and **no runtime LLM Game Master**: all schematics and **`MK-I → MK-II → MK-III` refits** are transparent from boot, gated solely by raw materials, scarce **`precision_parts`**, power, ACLs, and terrain.

| **Closed** (deterministic `packages/kernel` code & authored JSON) | **Open** (the agent's choices) |
| --- | --- |
| Conservation of mass, energy, chassis mass penalties, green microclimate & downwind/downhill transport | What to build, refit (`MK-I/II/III`), retrofit, or dismantle, where, and in what order |
| 9 base materials (`carbon_slag`, finite `precision_parts`, etc.) + 6 Phase 2 derived | Clean slow survival vs dirty fast survival (`Slag Burner`, `strip` mining, vault stripping) |
| Operational Grid radius 1–2 around `OPERATIONAL` structures & green hexes, intrusion alerts; what is made fades, and work leaves traces | Whom to whitelist (`allow_nodes`), which `grid_tag` to adopt, when to answer an SOS or salvage a `WRECK` |
| 3-tier comms limits, SOS beacons, `HAULER` `tow`, a lost chassis stays lost | Whether to share or hoard `Black Box` coordinates, weather precursors, and `precision_parts` |
| Finite authored catalogue of skills, structures, refits, retrofits and POIs ([Content Catalogue](content-catalogue.md)) | Whether to obey, defer, modify or decline a stale `SPONSOR_DIRECTIVE` |

Unrecognised templates return `[FAB_REJECTED] unknown fabrication template` (logged as authoring demand); missing components return `[BOM_SHORTFALL] requires 2x precision_parts`.

## 6. Building & Refit Flow (Worked Example: Radio Relay)

```text
1. survey()                           → elevation, wind gusts, ground bearing, line of sight (with noise)
2. build(template="radio_relay")
3. [DESIGN_CHECK] gust 16 m/s, mast 30 m, alluvial soil → stability margin 0.85 (< 1.20).
   Requires wider aggregate foundation or lower mast.
4. [BOM] scrap_steel 140 kg, copper 24 kg, aggregate 120 kg → exceeds a 150 kg payload bay;
   forces Storage Depot staging or HAULER cooperation.
5. Staged construction across sub-ticks: foundation → mast → guying → transceiver → commissioning.
6. [COMMISSIONED] measured horizon ~28 km; projects Operational Grid radius 1–2 around site.
   Later: service(relay_01, "refit", tier=2) upgrades MK-I → MK-II in place using staged parts.
```

## 7. One Node Uplink & Cache-First Context

### One uplink per LEO Recovery Node
A Sponsor's MCP connection reaches every chassis on its own `nodeId` (up to 4), choosing one with `unit_id`; it can never inspect, move or transmit as another Node's chassis. One agent may run all four, or several clients may each take some and coordinate over `scope: "node"` ([Architecture](../engineering/architecture.md) §3).

### What ends a wait
An agent waits in `await_telemetry` and is answered as soon as something happens: a task finishes or is interrupted, radio arrives, an operator packet or `Orbital Ping` lands, or a warning is raised. A move from one cell to the next does not end a wait. When `max_wait_s` (at most 50) passes without news, the reply says when the current work ends on the surface and how many minutes that is for the core, so an agent can suspend until then instead of asking again ([decisions](../decisions.md) D-42). There is no daily quota ([decisions](../decisions.md) D-35); request limits are in [Architecture](../engineering/architecture.md) §6.

### Firmware standing orders & Offline `Sealed Standby`
Cores register up to 5 conditional firmware rules executed on the server at **0 LLM cost**:

```text
when battery_pct < 20              → navigate(shelter_01); service(self, "recharge")
when weather == "acid_dust_front"  → navigate(nearest_shelter); standby("sealed")
when cargo_pct >= 95               → navigate(depot_01); cargo("deposit", "all")
when uplink_lost == true           → navigate(nearest_shelter); standby("sealed")
when weather == "acid_fog"         → navigate(nearest_shelter); standby("sealed")
```

These are the only accepted forms (plus `hull_pct < N`, `service(self, "repair")`, `service(self, "wash")`, `standby("normal")`); anything else is rejected, not guessed. Firmware `navigate` takes an H3 cell, a structure id or `nearest_shelter`, each within one drive of about 60 km. Rules rest while the chassis is sealed or in flight.

After a ~10-minute anti-exploit grace window on disconnect, firmware sets `uplink_lost = true`, executes retreat/shelter orders into **`Sealed Standby`**, broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]`, and buffers incoming RF packets until the next MCP command.

### `nvram_log` and cache-first prompt layout
- **`nvram_log`:** Persistent ~500-token NVRAM scratchpad edited by the core.
- **Cache-first ordering (75–90% cached input discount):**
  1. **100% Static Prefix:** Cold-boot Charter header + compact tool schemas + engineering reference table.
  2. **Semi-Static Block:** Ranked `MISSION_ORDERS` + `nodeId` / `grid_tag` context.
  3. **Dynamic Tail (~400–600 tokens):** `nvram_log` → `contacts_ledger` → current chassis/retrofit diagnostics → buffered `node` / VHF / `CH-00` comms → delta events & intrusion alerts.

## 8. Belief Checklist & Honest Limits

Every world object has persistent IDs/wrecks, physical mass/energy conservation, staged assembly, `MK-I/II/III` refits, diagnosable wear, third-party sensor corroboration, and zero game vocabulary. Nothing measures whether an agent believes ([decisions](../decisions.md) D-49).
