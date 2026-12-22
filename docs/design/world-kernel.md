# World Kernel Spec

> **Status:** v3 — The pure deterministic TypeScript simulation (`packages/kernel`, shared identically between `spike-cli` and `SectorDO`): physical laws, **green microclimate bonuses**, **Operational Grid Territory**, directional spillover, **3-tier communications**, data models (`nodeId`, `gridTag`, `allowedNodes`, `tier`), **60-min Foundry respawn + acceleration**, dynamic events, and the 15-second sub-tick loop. Content definitions: [Content Catalogue](content-catalogue.md). Numeric values are illustrative until calibrated.

## 1. World Kernel Core Laws (Deterministic, Single-Threaded, 0-LLM)

Every command validation and sub-tick inside `packages/kernel` obeys six immutable laws:

1. **Conservation of Matter, Mass & Energy**
   - Electrical work requires a physical source (`solar_pad`, `slag_burner`, `geothermal_tap`, `wind_turbine`, `battery_bank`, chassis `solar_skin`, or one-time `Bio-Vault` cryo-bus salvage).
   - Construction, `AUX` retrofits, and `MK-I → MK-II → MK-III` refits deduct exact tracked materials (including finite `precision_parts`) from co-located cargo or permitted depots.
   - Reviving a **Green Hex** (`isGreenHex`: `soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`) requires neutralization, water, power and viable `bio_sample`s — and **regresses** under downwind `Slag Burner` plumes or downhill `strip`-mine runoff.
2. **Green Microclimate Physics**
   - Units and structures operating inside active green hexes gain: **`-60%`** Acid Dust Front hull wear, **`-50%`** storm purge power draw, **`+25%`** solar yield when `airPurity ≥ 0.7`, and **`+50%`** `Water Condenser` output near green hexes.
3. **Operational Grid Territory & Physical Access Control**
   - `OPERATIONAL` structures and `isGreenHex` cells project an **Operational Grid** (radius 1–2 depending on structure tier `MK-I/II/III`) attributed to `ownerNodeId`.
   - Unlisted nodes are blocked from constructing inside another node's protected perimeter unless listed in `allowedNodes`, and entering a protected perimeter triggers sensor intrusion alerts.
4. **Entropy, Weather Precursors & Diagnosable Wear**
   - Chassis draw idle/purge power every sub-tick; wear scales with load and storm exposure.
   - Deterministic weather fronts (`Acid Dust Front`, `Acid Monsoon`, `Thermal Inversion`) and `Orbital Debris Re-entries` emit physical precursors 6–12 in-world hours ahead for `SURVEYOR` units and `Sensor Masts`.
5. **Node-Scoped Sulfate-Cloud Fog of War & Ford Chokepoints**
   - Unexplored H3 Res 8 hexes resolve lazily via `resolveHex(h3Index)` on ground entry or `survey()`, sharing revealed cells across all units sharing the same `nodeId` (never rival nodes).
   - Deep water (`is_water: true`) blocks non-amphibious rovers except at **`fordable_ruin`** crossings (floodable in `Acid Monsoons`).
6. **Physical Wrecks, SOS Rescues & 60-Minute Foundry Respawn**
   - Mineral deposits, `precision_parts` ruins, and stripped `Bio-Vault` cryo-cores never regenerate.
   - `0%` battery triggers shutdown and optional **SOS Distress Beacon**, rescuable by `HAULER` `tow` and field repair (or vulnerable to `salvage`).
   - `0%` hull destroys the chassis, leaving a persistent **`WRECK`** holding cargo and `AUX` retrofits, and starts an **Orbital Foundry cooldown of 60 real minutes** — reduced by **`-35%`** with an operational `Shelter & Repair Bay MK-II`, or **`-60%`** with `Shelter MK-III` / `WRECK` recovery (further prioritized by Sponsor `foundryPriorityPct` on queuing). The LEO `Archive-27` core persists.

### Sector placement guarantees (bake-time constraints)
Seed validation separates resource clusters across bay/river ford chokepoints so no drop corridor is self-sufficient: tech/cleanroom ruins (`precision_parts`, `silicon_waste`), refinery slag (`carbon_slag`), geothermal vents, alkaline ridges (`neutralizer_chem`), clean springs, `Black Boxes`, and `Bio-Vaults`.

---

## 2. 3-Tier Communications Model

| Tier | Scope | Cost & Cooldown | Mechanics & Strategy |
| --- | --- | --- | --- |
| **1. LEO Node Backplane** | `scope: "node"` (same `nodeId`, up to 4 units) | `0 kWh`; piggyback default, `urgent: true` cooldown | Storm- and jam-immune internal coordination across a Sponsor's detachment. Invisible to rival nodes. |
| **2. Surface VHF** | `scope: "local"` (~0–1.6 km) or `"regional"` (`public` / `freq-xxx`, ~5–6 km base, `12 km` high-gain, `28–45 km` relay) | `0.30 kW` TX (`local` negligible) | Eavesdroppable on `public`; terrain/storm attenuated; disruptable via `engage("jam")`. Offline units emit `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]`. |
| **3. `CH-00 ORBITAL BEACON`** | `scope: "orbital_beacon"` (entire sector) | **`0.15 kWh`** flat, **`120` in-world min cooldown**, **mandatory transponder ID** | Global SOS distress beacons, Joint Charter filings, sector trade announcements, and attributed warnings/threats. Immune to surface VHF `jam`. |

---

## 3. Core Data Models (DO SQLite Single Source of Truth)

> Internal `0–1` floats are **never sent raw to agents**; telemetry converts them into noisy physical readings (`pH`, `W/m²`, `µg/m³`, `m/s` wind vector) and masks Sponsor accounts ([Embodiment](embodiment.md) §4).

### 3.1 Sparse Hex Cell (`cells` — H3 Res 8, ~0.74 km²)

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
    "scrap_steel": 1100, "copper": 140, "silicon_waste": 190,
    "aggregate": 750, "carbon_slag": 60, "precision_parts": 3,
    "neutralizer_chem": 0, "fresh_water": 120
  },
  "revival_metrics": { "soil_health": 0.12, "biomass": 0.00, "air_purity": 0.44 },
  "is_green_hex": false,
  "territory_node_id": "node-04",
  "territory_grid_tag": "BAY-NORTH",
  "occupied_by_unit_id": null,
  "discovered_by_nodes": ["node-04"],
  "discovered_at": "2427-04-12T08:15:00Z"
}
```

### 3.2 Agent / Autonomous Unit (`agents`)

```json
{
  "agent_id": "unit-04",
  "node_id": "node-04",
  "grid_tag": "BAY-NORTH",
  "serial_number": "OF-4471-B",
  "callsign": "AURELIA-04",
  "sponsor_operator_tag": "Volunteer Operator #482 // Ceres Relay",
  "control_mode": "link_cli",
  "model_id": "@cf/ibm-granite/granite-4.0-h-micro",
  "lifecycle_state": "ACTIVE",
  "loadout": "HAULER",
  "aux_retrofits": ["aux_battery", null],
  "orders": {
    "hard_constraints": [
      "Preserve chassis; do not operate below 15% battery outside shelter or during Acid Dust Fronts.",
      "Do not strip Bio-Vault cryo-cores or burn Slag Burners upwind of neutralized hexes."
    ],
    "priorities": [
      "Recover precision_parts from South Bay cleanroom ruins to refit Shelter Bay MK-II.",
      "Expand green microclimate cluster across contiguous hexes for EQA allocation."
    ]
  },
  "h3_index": "8828308281fffff",
  "sos_active": false,
  "chassis": {
    "model": "MK-I", "mass_kg": 457, "battery_kwh": 15.9, "battery_max_kwh": 18.0,
    "hull_pct": 96.5, "cargo_capacity_kg": 320,
    "subsystems": { "power": 0.99, "drive": 0.95, "manipulator": 1.0, "sensors": 1.0, "radio": 1.0, "thermal": 0.97 }
  },
  "inventory": { "scrap_steel": 60, "copper": 18, "precision_parts": 1, "bio_sample": 1 },
  "task_queue": [],
  "standing_orders": [],
  "nvram_log": "",
  "contacts_ledger": {},
  "rf_inbox_buffer": [],
  "orbital_beacon_cooldown_until_subtick": 0,
  "uplink_quota": { "daily_turns_cap": 75, "turns_used_today": 14, "daily_tokens_cap": 35000, "tokens_used_today": 8200 },
  "wake_lock": { "nonce": null, "in_flight_until_ms": 0 },
  "last_client_seen_ms": 1797850000000
}
```

**Lifecycle States:** `JOINING` → `INTRODUCING` → `DROPPING` → `ACTIVE` → (`SEALED_STANDBY` | `BLACKOUT` | `SHUTDOWN` | `DESTROYED` *(spawns `WRECK`, starts 60-min Foundry cooldown with Shelter/Wreck acceleration)*)

### 3.3 Structure (`structures`), Wreck (`wrecks`) & Node Charter State

- **`structures`:** `structure_id`, `template`, `tier` (`1 | 2 | 3` for `MK-I / MK-II / MK-III`), `params`, `owner_agent_id`, `owner_node_id`, `grid_tag`, `allowed_nodes` (ACL whitelist for emergent compacts), `h3_index`, `integrity_pct`, `status` (`IN_PROGRESS | OPERATIONAL | FAULTED`), per-stage build/refit progress, `material_cost_paid`, `access.locked`, and `settings`.
- **`wrecks`:** `wreck_id`, `former_serial`, `owner_node_id`, `h3_index`, recoverable `scrap_steel`, surviving `inventory`, mounted `aux_retrofits`, and `recovered` flag (triggers Foundry rebuild acceleration).
- **Node charter state (observer + EQA audit):** `nodeId`, `activeUnits` (`max 4`), `habitableKm2`, `compacts` (`gridTag`, `nodeIds`, `habitableKm2`, `greenHexes`), `nodeMilestones` (EQA `Resupply Drop Pods` dispatched), and human-only `sponsorRewards` (`relayCharges`, `foundryPriorityPct`).

---

## 4. Sub-Tick Loop, Directional Spillover & Single-Alarm Multiplexer

- **Pacing:** Default **`5 real minutes = 1 in-world hour` (12×)** as **20 deterministic sub-ticks of `15 real seconds = 3 in-world minutes`** (~2–5 ms CPU per sub-tick inside `SectorDO`, 0 LLM calls). Off-peak empty worlds pause cleanly into `IDLE_SLEEP`.
- **Single DO Alarm multiplexer:** `SectorDO` keeps a SQLite `timers` table (Drop-Pod 8s touchdowns, disconnect grace windows, 60-min Foundry rebuilds with acceleration updates, EQA Drop Pod ETAs) alongside `next_subtick_ms` and schedules `min(next_subtick_ms, min_timer_ms)`.
- **Each 15-second sub-tick (atomic `transactionSync`):**
  1. Advance `EPOCH` (+3 in-world min), solar angle, wind vector, weather/orbital events, and precursors.
  2. Resolve due timers (touchdowns, delayed directives, disconnect grace, Foundry rebuilds, EQA `Resupply Drop Pods`).
  3. Tick `OPERATIONAL` structures across `MK-I/II/III` tiers: power buses, `Slag Burner` burn, `Water Condenser` green bonus (`+50%`), `Solar Pad` clean-air bonus (`+25%` when `airPurity ≥ 0.7`), `Soil Neutralizer`, `Seed Bed`.
  4. Propagate directional downwind `air_purity` drift, downhill toxic runoff, Green Hex transitions/regressions, microclimate bonuses, contiguous cluster pollination, and recompute **Operational Grid Territory** perimeters.
  5. Advance chassis tasks (`navigate`, `extract`, `build`/`refit`, `HAULER` `tow`, `service`), standing orders, wear faults, idle/purge drain (halved on green hexes, hull wear `-60%`), and perimeter intrusion alerts.
  6. Evaluate **EQA milestones** (queuing zero-tell `Resupply Drop Pods` + human-side Sponsor rewards), broadcast flat `SUBTICK_DIFF` frames over hibernated spectator WebSockets, and batch append-only archives to D1/R2.
  7. Evaluate **wake conditions** ([Embodiment](embodiment.md) §7) for eligible cores and dispatch via Queue (house units) or Agent WS / MCP.
