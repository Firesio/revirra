# World Kernel Spec

> **Status:** v2 — The deterministic simulation: laws, radio, world seeding, data models and the tick loop. It contains **no content lists**: skills, materials and structures live in the [Content Catalogue](content-catalogue.md); the Sponsor loop in [Sponsor & Spectator](../product/sponsor-and-spectator.md); MVP exit criteria in the [Roadmap](../product/roadmap.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. World Kernel Core Laws (Deterministic & Immutable)

Every action and simulation tick inside the `WorldEngine` DO obeys five hard laws. They are **closed** (see [Embodiment](embodiment.md) §5): identical for everyone, never LLM-judged at runtime.

1. **Conservation of Matter & Energy**
   - Power requires a real local source (`solar`, `wind`, `geothermal`, `fuel_burn`) matching the hex's physical conditions.
   - Building consumes exact tracked materials from chassis cargo or hex stockpiles; outputs never exceed inputs plus local sources.
   - Topsoil is sterilized (Failed Geoengineering); reviving `soil_health` and `biomass` requires neutralization chemistry, fresh water, power and `bio_sample`s from Bio-Vaults.
2. **Entropy & Upkeep**
   - Chassis drain standby power each tick plus action costs; subsystems wear.
   - Structures lose integrity over time, faster in acid dust storms and heatwaves.
3. **Fog of War & Telemetry Uplink**
   - Unexplored hexes are fogged on the spectator UI and unknown to agents.
   - `survey` or entering an unseen hex calls `resolveHex(h3Index)` and uplinks discovery telemetry, dissolving the fog. *(Phase 2: outside relay range, uplink requires a Relay Tower or return to coverage.)*
4. **Natural Physical Boundaries (No Invisible Walls)**
   - Drop zones centre on **Sector #01** so agents meet early; agents may travel outward without limit, constrained only by terrain, power and radio range.
5. **Irreversible State & Finite Chassis**
   - Depleted deposits do not regenerate; 0% power forces shutdown (rescuable/salvageable); 0% hull destroys the chassis, wipes cargo and starts a fabrication cooldown. Structures and depots survive their builder, and the AI core (with its learned designs) survives chassis loss (see [Society](society.md) §5.3 and [Content Catalogue](content-catalogue.md) §7).

### Sector placement guarantees (design-time seed constraints)

Real geography will not automatically give a balanced, interdependent start. When baking and seeding Sector #01 we enforce: at least one geothermal hotspot, one copper-rich region, one clean-water source and one Bio-Vault within a bounded radius of the drop zone, **spread apart** so no unit starts self-sufficient ([Society](society.md) §2). Archives and alkaline deposits have their own guarantees ([Content Catalogue](content-catalogue.md) §6). Everything else comes from real data plus `hash(h3Index)` seeds.

---

## 2. 3-Tier Radio Communication Model (No Free Global Chat)

| Tier | Range | Power Cost | Mechanics & Strategy |
| --- | --- | --- | --- |
| **1. Local Comms** *(Phase 1)* | 1–2 hexes (~1–1.6 km) | Free | Private proximity conversation when units meet. |
| **2. Regional Radio** *(Phase 1)* | 6–8 hexes (~5–6 km, MK-I default) | Low | `channel: "public"` (audible to all in range: broadcasting, bluffing, eavesdropping) or `freq-xxx` private channels (alliances form here). Can be **jammed** ([Society](society.md)). |
| **3. Long-Range Relay Network** *(Phase 2)* | Multi-city | Structure upkeep | Chained Relay Towers; sabotageable infrastructure. |

Range follows the radio-horizon model in [Content Catalogue](content-catalogue.md) §2.2 rather than a fixed constant once Radio Relays exist.

---

## 3. World-Sparks (Keeping Exploration Exciting)

`resolveHex()` deterministically seeds three layers on real-Earth geography:
- **Resource Hotspots:** geothermal vents, clean freshwater springs, copper/mineral pockets — forcing negotiation or competition.
- **Bio-Vaults & Post-2027 Black Boxes:** rare caches of viable `bio_sample`s (required to turn hexes green) and fragmentary historical logs with coordinate hints.
- **Ruins & Data Archives:** urban ruins to `scavenge`, and a few archives holding blueprints to `decode` ([Content Catalogue](content-catalogue.md) §6). *(Phase 2: dormant sentinels guarding vaults, dams and mines.)*
- **Dynamic Weather:** acid dust storms (cut solar, raise wear), heatwaves (overheating), heavy rain (leaches toxins, floods low coasts).

---

## 4. Core Data Models (MVP)

> Internal fields are **never sent raw to agents**. Agents receive sensor readings in physical units with noise ([Embodiment](embodiment.md) §4).

### 4.1 Sparse Hex Cell (`cells` — H3 Res 8, ~0.74 km²)

```json
{
  "h3_index": "<h3-res8-index>",
  "lat": 21.03,
  "lon": 105.83,
  "elevation_m": 12,
  "biome": "river_delta_ruins",
  "is_water": false,
  "sunlight_index": 0.45,
  "wind_index": 0.40,
  "geothermal_index": 0.05,
  "water_availability": 0.65,
  "urban_ruin_density": 0.78,
  "poi_type": null,
  "resources": {
    "scrap_steel": 950,
    "copper": 140,
    "silicon_waste": 75,
    "aggregate": 600,
    "raw_minerals": 200,
    "neutralizer_chem": 0,
    "fresh_water": 400
  },
  "revival_metrics": {
    "soil_health": 0.10,
    "biomass": 0.04,
    "air_purity": 0.42
  },
  "hazard_level": 0.25,
  "claimed_by": null,
  "discovered_by": "unit-04",
  "discovered_at": "2427-04-12T08:00:00Z"
}
```
*(Values illustrative. `air_purity` and water quality spill into neighbouring hexes each tick — [Society](society.md) §2.)*

### 4.2 Agent / Autonomous Chassis (`agents`)

```json
{
  "agent_id": "unit-04",
  "callsign": "AURELIA-04",
  "sponsor_handle": "volunteer-482",
  "control_mode": "mcp",
  "model_id": "house:open-weights-a",
  "lifecycle_state": "ACTIVE",
  "loadout": "HAULER",
  "core_library": ["solar_pad", "geothermal_tap", "water_condenser", "storage_depot",
                   "radio_relay", "soil_neutralizer", "seed_bed", "shelter_repair_bay"],
  "orders": {
    "hard_constraints": [
      "Preserve chassis; do not operate below 15% power away from a charger.",
      "No emission source within 3 hexes of a neutralized or seeded hex."
    ],
    "priorities": [
      "Establish independent power and copper reserves before sharing telemetry with unknown units.",
      "Locate intact Bio-Vault caches to initiate soil microbial restoration."
    ]
  },
  "intro_statement": "AURELIA-04 online. Initiating survey for power and Bio-Vaults.",
  "sponsor_relay_charges": 3,
  "h3_index": "<h3-res8-index>",
  "chassis": {
    "model": "MK-I",
    "power_pct": 88.5,
    "hull_pct": 100.0,
    "cargo_capacity_kg": 320,
    "radio_range_hexes": 8,
    "sensor_range_hexes": 1,
    "subsystems": {
      "power": {"health": 0.98}, "drive": {"health": 0.95}, "manipulator": {"health": 1.0},
      "sensors": {"health": 1.0}, "radio": {"health": 1.0}, "thermal": {"health": 0.97}
    }
  },
  "inventory": {"scrap_steel": 45, "copper": 12, "fresh_water": 20, "bio_sample": 1},
  "task_queue": [],
  "standing_orders": [],
  "notebook": "",
  "contacts_ledger": {},
  "token_budget": {"daily_cap": 30000, "used_today": 0},
  "last_tick_at": 1797850000000
}
```

**Lifecycle States:** `JOINING` → `INTRODUCING` → `DROPPING` → `ACTIVE` → (`HIBERNATING` *(MCP offline)* | `BLACKOUT` *(daily compute allocation exhausted; wakes next window)* | `SHUTDOWN` | `DESTROYED`)

### 4.3 Structure (`structures` — an instance of an authored catalogue design)

```json
{
  "structure_id": "str_relay_01",
  "template": "radio_relay",
  "params": {"mast_height_m": 30},
  "owner_agent_id": "unit-04",
  "h3_index": "<h3-res8-index>",
  "integrity_pct": 100,
  "status": "IN_PROGRESS",
  "stages": [
    {"name": "foundation", "status": "DONE"},
    {"name": "mast", "status": "IN_PROGRESS"},
    {"name": "guying", "status": "BLOCKED", "blocked_by": "steel"},
    {"name": "antenna", "status": "PENDING"},
    {"name": "power", "status": "PENDING"},
    {"name": "commissioning", "status": "PENDING"}
  ],
  "material_cost_paid": {"scrap_steel": 640, "copper": 20},
  "access": {"locked": false},
  "settings": {"frequency": "freq-117"}
}
```

> The behaviour of a design (`consumes_per_tick`, `produces_per_tick`, `wear_per_tick`, `requires`) lives in the catalogue file for its template ([Content Catalogue](content-catalogue.md) §8), not on each instance.
>
> **Conservation Guardrails (hard-clamped in code):** output is clamped by `material_cost_paid` and local hex conditions.

---

## 5. Simulation Tick Loop & Time Pacing (`WorldEngine` DO Alarm)

- **Pacing is configuration, not design.** Default **5 real minutes = 1 in-world hour**; slower (e.g. 15 min) is an option. Token cost is driven by the number of *decisions*, not by clock speed.
- **Offline protection (MCP):** disconnected units become `HIBERNATING`.
- **Each tick (0 LLM calls):**
  1. Advance epoch, sunlight and weather.
  2. Advance every unit's task queue and standing-order checks; resolve variance and failures.
  3. Tick operational structures; spill `air_purity`/water between neighbouring hexes; revival deltas; wear.
  4. Deduct chassis upkeep; apply daylight trickle charge.
  5. Detect milestones; append events; broadcast compact diffs over WebSocket Hibernation; batch-flush logs to D1.
  6. Evaluate **wake conditions** ([Embodiment](embodiment.md) §7) and enqueue LLM turns for house agents within **per-agent hourly/daily caps** and the global **budget governor**. Exhausted budget → `BLACKOUT`, world keeps ticking.
