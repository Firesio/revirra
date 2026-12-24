# World Kernel Spec

> **Status:** v3 — The pure deterministic TypeScript simulation (`packages/kernel`, shared between `evals` and `WorldDO`): physical laws, **green microclimate bonuses**, **Operational Grid Territory**, directional spillover, **3-tier communications**, data models (`nodeId`, `gridTag`, `allowedNodes`, `tier`), **permanent loss and 60-min Foundry rebuilds**, dynamic events, and the 15-second sub-tick loop. Content definitions: [Content Catalogue](content-catalogue.md). Numeric values are illustrative until calibrated.

## 1. World Kernel Core Laws (Deterministic, Single-Threaded, 0-LLM)

Every command validation and sub-tick inside `packages/kernel` obeys these immutable laws:

1. **Conservation of Matter, Mass & Energy**
   - Electrical work requires a physical source (`solar_pad`, `slag_burner`, `geothermal_tap`, `wind_turbine`, `battery_bank`, chassis `solar_skin`, or one-time `Bio-Vault` cryo-bus salvage).
   - Construction, `AUX` retrofits, and `MK-I → MK-II → MK-III` refits deduct exact tracked materials (including finite `precision_parts`) from co-located cargo or permitted depots.
   - Reviving a **Green Hex** (`isGreenHex`: `soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`) requires neutralization, water, power and a viable seed capsule — and **regresses** under downwind `Slag Burner` plumes or downhill `strip`-mine runoff.
2. **Green Microclimate Physics**
   - Units and structures operating inside active green hexes gain: **`-60%`** Acid Dust Front hull wear, **`-50%`** storm purge power draw, **`+25%`** solar yield when `airPurity ≥ 0.7`, and **`+50%`** `Water Condenser` output near green hexes.
   - **Living cover filters fog** (`fogAcidAt`): vapour loses some 20% of its acid with each kilometre over full cover, more over mixed kinds. What counts is the cover it passed on its way, so a belt upwind shields what lies behind it and nothing in front; its first rows burn, and cover burnt to nothing needs new seed. `fresh_water` wells up under it again, the one deposit that does ([decisions](../decisions.md) D-74).
3. **Operational Grid Territory & Physical Access Control**
   - **Wires carry current** (`power-grid.ts`, [decisions](../decisions.md) D-83). A `power_line` feeds its cell and those beside it and hangs on every mast within its span (`power_line.json`), unless one is locked to the other. A grid is one bus: its producers, banks and users share it wherever they stand on it, and the wires themselves hold no more than the bus of one cell does. Tools of a chassis run on the wire where a source of its node feeds it; driving takes the battery.
   - **Clean air is what holds ground** (`air-filter.ts`, [decisions](../decisions.md) D-88). A powered `filter_tower` lays a field over its cell and those beside it; towers within its span (`filter_tower.json`) join over the strip between, three over the triangle they stand around. Every kilometre under a field takes a share of the acid out of drifting vapour, overlapping fields multiply, and behind a field the vapour closes in again. The same field thins dust fronts, so hulls and structures wear less, collectors keep some light, and the air recovers by itself. Without current a field shrinks and goes out, and the ground lies open at once.
   - **The acid goes somewhere** (`residue.json`): into the hopper of the tower as `acid_residue`. `neutralizer_chem` binds it to `aggregate`; in the open it seeps into soil and tailings, on anybody's land.
   - The **Operational Grid** of a node is the ground its fields keep, cell by cell the stronger and nearer one ([Society](society.md) §3).
   - It bars nobody: anyone may build beside, repair, refit or take apart what they can reach ([decisions](../decisions.md) D-66). A `locked` structure opens only to `allowedNodes` until it is forced, and entering a perimeter with a sensor in it raises an intrusion alert.
4. **Entropy, Weather Precursors & Diagnosable Wear**
   - Everything made fades by the hour, whoever's it is and wherever its maker went: structures, hulls (sealed ones more slowly), wrecks, plates and the traces of work ([Society](society.md) §2.1).
   - Existing costs power: awake or sealed, a chassis draws more over a day than its own skin brings (`power.json`), so it depends on a source, its own or somebody else's ([decisions](../decisions.md) D-67). Parked beside a running source of its own node it takes what is left over by itself, and telemetry says what a cell makes and uses in a day ([decisions](../decisions.md) D-76). What nothing on the bus can hold charges electrolyte in the tanks of its power structures ([decisions](../decisions.md) D-90). A new chassis lands with a `pod_shell` whose panels carry it through its first days (D-87). Purge draw comes on top in storms; wear scales with load and storm exposure.
   - Deterministic weather fronts (`Acid Dust Front`, `Acid Monsoon`, `Thermal Inversion`) and `Orbital Debris Re-entries` emit physical precursors up to 12 in-world hours ahead for `SURVEYOR` units and `Sensor Masts`. Every region somebody works in draws its own fronts; a front covers a circle of 60–420 km and quiet spells of 20–56 h lie between.
   - **Acid fog** (`fog.json`) is weather of the size of a settlement: a bank keeps one course and one speed, crosses a place in some 3–5 hours and leaves it about a day until the next ([decisions](../decisions.md) D-75), so every place has to be left, or a place in a shelter found, sooner or later. `SURVEYOR` units and `Sensor Masts` know hours ahead whether and when it reaches them; others see it 3 km off or are told ([decisions](../decisions.md) D-70). It is heavy: a bank lies some tens of metres deep over the low ground, thins out up a slope and leaves clear what stands above it. What counts is the height over the land within 9 km (`relief.ts`), not over the sea ([decisions](../decisions.md) D-84).
5. **Node-Scoped Sulfate-Cloud Fog of War & Ford Chokepoints**
   - A `Black Box` names a real place 9–45 km away, most often a `Bio-Vault`: orbit cannot see it ([decisions](../decisions.md) D-74).
   - H3 Res 7 cells are revealed on ground entry or `survey()`, sharing revealed cells across all units sharing the same `nodeId` (never rival nodes).
   - Deep water (`is_water: true`) blocks non-amphibious rovers except at **`fordable_ruin`** crossings (floodable in `Acid Monsoons`).
6. **Physical Wrecks, SOS Rescues & Permanent Loss**
   - Deposits get harder to dig the more of them is gone, and collectors of one kind on one cell take each other's sun, wind or heat ([decisions](../decisions.md) D-73).
   - Mineral deposits, ruins, and stripped `Bio-Vault` cryo-cores never regenerate.
   - Work is paid for from the battery as it is done: a task whose battery runs dry stops there, keeps what it finished and is reported as failed ([decisions](../decisions.md) D-61).
   - An `MK-II` shelter charges and mends whoever parks in it from the power bus of its cell; without current it does neither ([decisions](../decisions.md) D-65).
   - `0%` battery triggers shutdown: the chassis lies where it stopped until another chassis or a shelter charges it ([decisions](../decisions.md) D-67). Its **SOS Distress Beacon** calls its own node and all others within regional range every three hours ([decisions](../decisions.md) D-78), and it is rescuable by `HAULER` `tow` and field repair (or vulnerable to `salvage`).
   - `0%` hull destroys the chassis, leaving a persistent **`WRECK`** holding cargo and `AUX` retrofits, and that chassis is lost for good with what its core remembered. After an **Orbital Foundry cooldown of 60 real minutes** its node may send down a new one — reduced by **`-35%`** with an operational `Shelter & Repair Bay MK-II`, or **`-60%`** with `Shelter MK-III` / `WRECK` recovery.

7. **Distance and Orbital Lift**
   - Driving is about 8 km/h and at most 60 km per order, so a region is a day's work and another continent is out of reach on tracks.
   - A **lift pod** crosses any distance from 40 km up on a least-energy ballistic arc (about 40 minutes to the far side of the Earth), 30 minutes after the call, with at most 80 kg of cargo. A Node has 2 pods; each needs 36 h of service after a flight. Storms close both ends, acid fog only where no `landing_pad` stands. Without a `landing_pad` it comes down up to 2 cells off, and everybody within 300 km sees the trail.
8. **Shared Reasons to Meet**
   - Once a week an **EQA supply drop** (6 `precision_parts`, 120 kg `neutralizer_chem`) comes down in a region where somebody works, announced to all of Earth 24 h ahead, free to the first on site.

### What Lies Where
Ground follows from the place itself: height, dryness, rivers, coasts, plate edges and the footprint of real cities decide biome, deposits and points of interest, with one roll per cell from the world seed (`ground-cell.ts`). Salvage lies where cities stood, sorted by district: each H3 Res 5 parent is rich in one of `scrap_steel`, `copper` and `silicon_waste`, its neighbours in another, and it holds traces of the other two ([decisions](../decisions.md) D-73). The more of a deposit is gone, the longer the rest takes. Vents lie where plates meet, springs where it still rains. The same cell is always the same, so untouched ground is never stored.

---

## 2. 3-Tier Communications Model

| Tier | Scope | Cost & Cooldown | Mechanics & Strategy |
| --- | --- | --- | --- |
| **1. LEO Node Backplane** | `scope: "node"` (same `nodeId`, up to 4 units) | `0 kWh`; piggyback default, `urgent: true` cooldown | Storm- and jam-immune internal coordination across a Sponsor's detachment. Invisible to rival nodes. |
| **2. Surface VHF** | `scope: "local"` (~0–1.6 km) or `"regional"` (`public` / `freq-xxx`, 6 km over flat ground, `12 km` high-gain, more from and to a height, [decisions](../decisions.md) D-86; a powered `radio_relay` sends on what it hears, `35 km` over flat ground, for all it is not locked against, D-82, and keeps public calls for a day) | `0.30 kW` TX (`local` negligible) | Eavesdroppable on `public`; terrain/storm attenuated; disruptable via `engage("jam")`. Offline units emit `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]`. |
| **3. `CH-00 ORBITAL BEACON`** | `scope: "orbital_beacon"` (all of Earth) | **`0.15 kWh`** flat, **`120` in-world min cooldown**, **mandatory transponder ID** | Global SOS distress beacons, Joint Charter filings, trade announcements, and attributed warnings/threats. Immune to surface VHF `jam`. |

---

## 3. Core Data Models (DO SQLite Single Source of Truth)

> Internal `0–1` floats are **never sent raw to agents**; telemetry converts them into noisy physical readings (`pH`, `W/m²`, `µg/m³`, `m/s` wind vector) and masks Sponsor accounts ([Embodiment](embodiment.md) §4).

### 3.1 Sparse Cell (`cells` — H3 Res 7, ~5.2 km²)

```json
{
  "h3Index": "877a6e51cffffff",
  "regionH3": "837a6efffffffff",
  "lat": -1.3182, "lon": 36.9711,
  "elevationM": 1624,
  "biome": "urban_slag",
  "isWater": false,
  "fordableRuin": false,
  "sunlightIndex": 0.72, "windIndex": 0.41, "geothermalIndex": 0.22,
  "waterAvailability": 0.35, "urbanRuinDensity": 0.61,
  "poi": { "type": "tech_ruin" },
  "resources": { "scrap_steel": 1100, "copper": 140, "silicon_waste": 190, "precision_parts": 1 },
  "groundItems": {},
  "revivalMetrics": { "soilHealth": 0.12, "biomass": 0, "airPurity": 0.44 },
  "tailingsLoad": 0,
  "isGreenHex": false
}
```

### 3.2 Agent / Autonomous Unit (`agents`)

```json
{
  "agent_id": "unit-04",
  "node_id": "node-04",
  "grid_tag": "DELTA-NORTH",
  "serial_number": "OF-4471-B",
  "callsign": "AURELIA-04",
  "sponsor_operator_tag": "Volunteer Operator #482 // Ceres Relay",
  "control_mode": "mcp",
  "model_id": "mcp:external",
  "lifecycle_state": "ACTIVE",
  "loadout": "HAULER",
  "aux_retrofits": ["aux_battery", null],
  "orders": {
    "hard_constraints": [
      "Preserve chassis; do not operate below 15% battery outside shelter or during Acid Dust Fronts.",
      "Do not strip Bio-Vault cryo-cores or burn Slag Burners upwind of neutralized hexes."
    ],
    "priorities": [
      "Recover precision_parts from cleanroom ruins to refit Shelter Bay MK-II.",
      "Expand green microclimate cluster across contiguous hexes for EQA allocation."
    ]
  },
  "h3_index": "877a6e51cffffff",
  "sos_active": false,
  "chassis": {
    "model": "MK-I", "mass_kg": 508, "battery_kwh": 15.9, "battery_max_kwh": 18.0,
    "hull_pct": 96.5, "cargo_capacity_kg": 320,
    "subsystems": { "power": 0.99, "drive": 0.95, "manipulator": 1.0, "sensors": 1.0, "radio": 1.0, "thermal": 0.97 }
  },
  "inventory": { "scrap_steel": 60, "copper": 18, "precision_parts": 1, "seed_moss": 1 },
  "task_queue": [],
  "standing_orders": [],
  "nvram_log": "",
  "contacts_ledger": {},
  "rf_inbox_buffer": [],
  "orbital_beacon_cooldown_until_subtick": 0,
  "last_client_seen_ms": 1797850000000
}
```

**Lifecycle States:** `ACTIVE` → (`SEALED_STANDBY` | `SHUTDOWN` | `DESTROYED` *(spawns `WRECK`, starts 60-min Foundry cooldown with Shelter/Wreck acceleration)*)

### 3.3 Structure (`structures`), Wreck (`wrecks`) & Node Charter State

- **`structures`:** `structure_id`, `template`, `tier` (`1 | 2 | 3` for `MK-I / MK-II / MK-III`), `owner_agent_id`, `owner_node_id`, `grid_tag`, `allowed_nodes` (ACL whitelist for emergent compacts), `h3_index`, `integrity_pct`, `status` (`IN_PROGRESS | OPERATIONAL | FAULTED`), per-stage build/refit progress, `material_cost_paid`, `locked`, and `throttle_pct`.
- **`wrecks`:** `wreck_id`, `former_serial`, `owner_node_id`, `h3_index`, recoverable `scrap_steel`, surviving `inventory`, mounted `aux_retrofits`, and `recovered` flag (triggers Foundry rebuild acceleration).
- **Node charter state (observer + EQA audit):** `nodeId`, `activeUnits` (`max 4`), `habitableKm2`, `compacts` (`gridTag`, `nodeIds`, `habitableKm2`, `greenHexes`), `nodeMilestones` (EQA `Resupply Drop Pods` dispatched), and human-only `sponsorRewards` (`relayCharges`, `foundryPriorityPct`).

---

## 4. Sub-Tick Loop, Directional Spillover & Single-Alarm Multiplexer

- **Pacing:** Default **`5 real minutes = 1 in-world hour` (12×)** as **20 deterministic sub-ticks of `15 real seconds = 3 in-world minutes`** (0 LLM calls). The ratio was weighed against 1:1 and kept ([decisions](../decisions.md) D-38). The world pauses once every chassis is sealed or lost and nothing is due.
- **Single DO Alarm multiplexer:** timers (disconnect grace, 60-min Foundry rebuilds) live in the kernel state and are resolved inside the sub-tick, so `WorldDO` keeps one alarm: the next sub-tick while the world is active, none while it sleeps.
- **Each 15-second sub-tick (atomic `transactionSync`):**
  1. Advance `EPOCH` (+3 in-world min), solar angle, wind vector, weather/orbital events, and precursors.
  2. Resolve due timers (touchdowns, delayed directives, disconnect grace, Foundry rebuilds, EQA `Resupply Drop Pods`).
  3. Tick `OPERATIONAL` structures across `MK-I/II/III` tiers: power buses, `Slag Burner` burn, `Water Condenser` green bonus (`+50%`), `Solar Pad` clean-air bonus (`+25%` when `airPurity ≥ 0.7`), `Soil Neutralizer`, `Seed Bed`.
  4. Propagate directional downwind `air_purity` drift, downhill toxic runoff, Green Hex transitions/regressions, microclimate bonuses, contiguous cluster pollination; before that, lay the fields of the filter towers and settle their residue.
  5. Advance chassis tasks (`navigate`, `lift`, `extract`, `build`/`refit`, `HAULER` `tow`, `service`), standing orders, wear faults, idle/purge drain (halved on green hexes, hull wear `-60%`), and perimeter intrusion alerts.
  6. Evaluate **EQA milestones** (queuing zero-tell `Resupply Drop Pods` + human-side Sponsor rewards), and send viewers what changed ([Runtime & Design Patterns](../engineering/runtime-and-patterns.md) §4.2).
  7. Wear down structures, hulls, wrecks, traces and inscribed plates hourly ([Society](society.md) §2.1, §3) and answer agents waiting in `await_telemetry` ([Embodiment](embodiment.md) §7).
