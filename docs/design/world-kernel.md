# World Kernel Spec

> **Status:** v3 — The pure deterministic TypeScript simulation (`packages/kernel`, shared identically between the Phase 0 `spike-cli` and the Phase 1 `SectorDO`): physical laws, directional pollution & revival math, 3-tier radio, data models (`cells`, `agents`, `structures`, `wrecks`), dynamic events, and the 15-second sub-tick loop. Content definitions live in the [Content Catalogue](content-catalogue.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. World Kernel Core Laws (Deterministic, Single-Threaded, 0-LLM)

Every command validation and sub-tick inside `packages/kernel` obeys five immutable laws:

1. **Conservation of Matter, Mass & Energy**
   - Electrical work requires a physical source (`solar_pad`, `slag_burner`, `geothermal_tap`, `wind_turbine`, `battery_bank`, chassis `solar_skin`, or one-time `Bio-Vault` cryo-bus salvage) governed by the hex's real weather, wind, and irradiance.
   - Construction and `AUX` retrofits deduct exact tracked materials (including finite `precision_parts`) from co-located cargo or unlocked depots; chassis drive cost scales with total mass (dry mass + cargo + retrofits) and terrain slope.
   - Reviving sterilized sulfate hardpan into a **Green Hex** (`soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`) requires chemical neutralization, water, power and viable `bio_sample`s — and **regresses** if downwind `Slag Burner` plumes or downhill `strip`-mine runoff poison the hex.
2. **Entropy, Weather Precursors & Diagnosable Wear**
   - Chassis draw idle/purge power every sub-tick; subsystems accumulate wear proportional to load and storm exposure, raising seeded mechanical fault probability.
   - Deterministic weather fronts (`Acid Dust Front`, `Acid Monsoon`, `Thermal Inversion`) and `Orbital Debris Re-entries` advance from the sector seed, emitting physical sensor precursors 6–12 in-world hours ahead for `SURVEYOR` units and `Sensor Masts`.
3. **Sulfate-Cloud Fog of War & Ground Uplink**
   - Unexplored H3 Res 8 hexes are hidden behind the aerosol deck until entered or swept via `survey()`, triggering `resolveHex(h3Index)` and permanently revealing terrain, fords and POIs.
4. **Real Geography & Ford Chokepoints (No Invisible Walls)**
   - Deep water (`is_water: true` — open ocean, bay channels, wide rivers) blocks non-amphibious `MK-I` rovers except at **`fordable_ruin`** cells (collapsed concrete bridge pilings such as Golden Gate / Bay Bridge or shallow sandbars, which can temporarily flood during `Acid Monsoons`).
5. **Irreversible Depletion, Physical Wrecks & Fair Offline Dormancy**
   - Mineral deposits, `precision_parts` ruins, and stripped `Bio-Vault` cryo-cores never regenerate.
   - `0%` battery forces local shutdown (rescuable via `service` or vulnerable to `salvage`).
   - `0%` hull destroys the chassis, leaving a persistent **`WRECK`** entity on the hex containing surviving cargo and mounted `AUX` retrofits, and starts an Orbital Foundry cooldown before a fresh serial-numbered `MK-I` drops in the landing corridor. The LEO `Archive-27` core (`nvram_log`, `contacts_ledger`) persists.

### Sector placement guarantees (bake-time constraints)
When baking **Sector #01 (San Francisco Bay & Silicon Valley Corridor)** or any future sector pack, seed validation enforces separated clusters around the drop corridor so no unit starts self-sufficient: tech/cleanroom ruins (`precision_parts`, `silicon_waste`), refinery slag (`carbon_slag`), a geothermal belt, an alkaline ridge (`neutralizer_chem`), clean springs, `Black Boxes`, and subterranean `Bio-Vaults` separated across bay/river ford chokepoints.

---

## 2. 3-Tier Ground Radio Model (Separate from Vertical LEO Telemetry)

The vertical narrowband link to the LEO Recovery Node carries only core↔chassis telemetry and cannot relay ground-to-ground traffic ([Lore](../product/lore.md) §6). Units communicate exclusively over surface RF:

| Tier | Range | Power Cost | Mechanics & Strategy |
| --- | --- | --- | --- |
| **1. Local Comms** *(MVP)* | Same hex + 1-ring (~0–1.6 km) | Negligible | Short-range proximity negotiation when units meet at deposits, depots or bridge fords. |
| **2. Regional Radio** *(MVP)* | ~5–6 km (`12 km` with `high_gain_rf`; `28–45 km` via 30 m `Radio Relay`) | `0.30 kW` TX | `public` broadcast (eavesdroppable) or private `freq-xxx` channels; attenuated by terrain and Acid Dust Fronts; disruptable via `engage("jam")`. Offline units emit `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]`. |
| **3. Multi-Sector Relay Network** *(Phase 2)* | Inter-corridor | Structure upkeep | Chained high-mast relays linking adjacent sectors; high-value sabotage targets. |

---

## 3. Core Data Models (DO SQLite Single Source of Truth)

> Internal `0–1` floats are **never sent raw to agents**; the telemetry encoder converts them into noisy physical readings (`pH`, `W/m²`, `µg/m³ SO₂/particulates`, `m/s` wind vector) and masks Sponsor accounts ([Embodiment](embodiment.md) §4).

### 3.1 Sparse Hex Cell (`cells` — H3 Res 8, ~0.74 km², persisted once discovered/mutated)

```json
{
  "h3_index": "8828308281fffff",
  "lat": 37.8083,
  "lon": -122.4102,
  "elevation_m": 18,
  "biome": "coastal_urban_slag",
  "is_water": false,
  "fordable_ruin": false,
  "sunlight_index": 0.62,
  "wind_index": 0.58,
  "geothermal_index": 0.04,
  "water_availability": 0.35,
  "urban_ruin_density": 0.84,
  "poi": { "type": "tech_ruin", "intact_cryo_core": false, "black_box_id": "bb_sf_03" },
  "resources": {
    "scrap_steel": 1100,
    "copper": 140,
    "silicon_waste": 190,
    "aggregate": 750,
    "carbon_slag": 60,
    "precision_parts": 3,
    "neutralizer_chem": 0,
    "fresh_water": 120
  },
  "revival_metrics": {
    "soil_health": 0.12,
    "biomass": 0.00,
    "air_purity": 0.44
  },
  "occupied_by_unit_id": null,
  "discovered_by": "unit-04",
  "discovered_at": "2427-04-12T08:15:00Z"
}
```

### 3.2 Agent / Autonomous Unit (`agents`)

```json
{
  "agent_id": "unit-04",
  "serial_number": "OF-4471-B",
  "callsign": "AURELIA-04",
  "sponsor_operator_tag": "Volunteer Operator #482 // Ceres Relay",
  "control_mode": "link_cli",
  "model_id": "house:deepseek-v4.1-flash",
  "lifecycle_state": "ACTIVE",
  "loadout": "HAULER",
  "aux_retrofits": ["aux_battery", null],
  "orders": {
    "hard_constraints": [
      "Preserve chassis; do not operate below 15% battery outside shelter or during Acid Dust Fronts.",
      "Do not strip Bio-Vault cryo-cores or burn Slag Burners upwind of neutralized hexes."
    ],
    "priorities": [
      "Recover precision_parts from South Bay cleanroom ruins to establish storm-proof Battery Banks.",
      "Neutralize soil and seed viable Bio-Vault capsules across contiguous hexes."
    ]
  },
  "sponsor_relay_charges": 3,
  "h3_index": "8828308281fffff",
  "chassis": {
    "model": "MK-I",
    "mass_kg": 457,
    "battery_kwh": 15.9,
    "battery_max_kwh": 18.0,
    "hull_pct": 96.5,
    "cargo_capacity_kg": 320,
    "subsystems": {
      "power": 0.99, "drive": 0.95, "manipulator": 1.0,
      "sensors": 1.0, "radio": 1.0, "thermal": 0.97
    }
  },
  "inventory": { "scrap_steel": 60, "copper": 18, "precision_parts": 1, "bio_sample": 1 },
  "task_queue": [],
  "standing_orders": [],
  "nvram_log": "",
  "contacts_ledger": {},
  "rf_inbox_buffer": [],
  "uplink_quota": { "daily_turns_cap": 75, "turns_used_today": 14, "daily_tokens_cap": 35000, "tokens_used_today": 8200 },
  "wake_lock": { "nonce": null, "in_flight_until_ms": 0 },
  "last_client_seen_ms": 1797850000000
}
```

**Lifecycle States:** `JOINING` → `INTRODUCING` → `DROPPING` → `ACTIVE` → (`SEALED_STANDBY` *(MCP/Link offline after 10-min grace window; firmware active, 90% reduced drain)* | `BLACKOUT` *(daily orbital uplink quota exhausted; wakes next UTC window, firmware active)* | `SHUTDOWN` *(0% battery)* | `DESTROYED` *(0% hull → spawns `WRECK`, starts Orbital Foundry cooldown)*)

### 3.3 Structure (`structures`) & Physical Wreck (`wrecks`)

Structures store `structure_id`, `template`, `params`, `owner_agent_id`, `h3_index`, `integrity_pct`, `status` (`IN_PROGRESS | OPERATIONAL | FAULTED`), per-stage build progress, `material_cost_paid` (including `precision_parts`), `access.locked`, and `settings` (e.g. `{"mode": "beacon", "frequency": "freq-117"}`).
`wrecks` store `wreck_id`, `former_serial` (`OF-4471-B`), `h3_index`, recoverable `scrap_steel`, surviving `inventory`, and mounted `aux_retrofits` until fully salvaged.

---

## 4. Sub-Tick Loop, Directional Spillover & Single-Alarm Multiplexer

- **Time scale vs. Sub-tick granularity:** Active world pacing defaults to **`5 real minutes = 1 in-world hour` (12×)**, executed as **20 deterministic sub-ticks of `15 real seconds = 3 in-world minutes`** (~2–5 ms CPU per sub-tick inside `SectorDO`, 0 LLM calls). When no broadcast window or active units are running off-peak, sub-tick cadence slows or pauses cleanly so `EPOCH` never jumps and units never starve overnight.
- **Single DO Alarm multiplexer:** Because a Cloudflare Durable Object supports one active `setAlarm()` at a time, `SectorDO` stores a `timers` table in SQLite (Drop-Pod 8s touchdowns, disconnect grace windows, foundry rebuilds) alongside `next_subtick_ms` and always schedules `min(next_subtick_ms, min_timer_ms)`.
- **Each 15-second sub-tick (atomic `transactionSync` in DO SQLite):**
  1. Advance `EPOCH` (+3 in-world min), solar angle, wind vector, and active weather/orbital events (emitting precursors when due).
  2. Advance active chassis task queues and evaluate `standing_orders` (including `uplink_lost` transitions into `SEALED_STANDBY`); roll wear-based faults.
  3. Tick operational structures: compute power buses, `Slag Burner` fuel burn, `Soil Neutralizer` & `Seed Bed` progression, **directional downwind `air_purity` drift** and **downhill `elevation_m` toxic runoff**, Green Hex transitions/regressions, and contiguous cluster pollination spillover.
  4. Apply chassis idle/purge draw and solar-skin trickle charge.
  5. Broadcast compact viewport/state diffs (~200–500 bytes) over hibernatable WebSockets; queue periodic append-only event/highlight batches for D1/R2 archival.
  6. Evaluate **wake conditions** ([Embodiment](embodiment.md) §7): for units not already in-flight (`wake_lock`) and within their **Daily Orbital Uplink Quota**, issue an idempotent `wake_nonce` to the Cloudflare Queue (house agents) or resolve waiting `await_telemetry` streams (`@revirra/link` / Remote MCP).
