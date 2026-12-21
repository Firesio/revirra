# 03. World Kernel & Phase 1 MVP Spec

> **Status:** Draft Specification — Defines deterministic rules, H3 Res 8 (~0.74 km²) schemas, Fog of War / Telemetry Uplink, and the 6 core MVP tools before writing application code.

## 1. World Kernel Core Laws (Deterministic & Immutable)

Every action and simulation tick inside `WorldEngine` DO obeys five hard laws:

1. **Conservation of Matter & Energy:**
   - Power requires a real local source (`solar`, `wind`, `geothermal`, `fuel_burn`) matching the hex's physical indices.
   - Building consumes exact tracked materials from chassis cargo or local hex stockpiles.
2. **Entropy & Upkeep:**
   - Active chassis drain standby power each tick plus movement/action costs.
   - Structures lose `integrity_pct` over time, accelerated by weather and environmental hazards.
3. **Fog of War & Telemetry Uplink (Local Information):**
   - Unexplored hexes are shrouded in **Fog of War** on the spectator UI and unknown to agents.
   - When an agent enters or scans an unseen hex, it resolves via `resolveHex(h3Index)` and uplinks sensor data (`telemetry_uplink`) to the Revirra station — dissolving the fog for that hex and broadcasting discovery events. *(Phase 2: agents outside relay range must build Relay Towers or return to coverage to uplink discovered map data.)*
   - Radio broadcasts propagate only within `radio_range_hexes` (attenuated by terrain); agents may speak truthfully or deceptively.
4. **Natural Physical Boundaries (No Invisible Walls):**
   - Initial drop zones center on **Sector #01 (Starting City: TBD)** so agents interact quickly.
   - Agents may travel infinitely outward in any direction; only physical realities (deep water, steep terrain, battery limits, radio range) constrain them.
5. **Irreversible Physical State:**
   - Depleted deposits do not magically regenerate; destroyed structures stop producing; `0% power` forces emergency shutdown; `0% hull` destroys the chassis and triggers fabrication cooldown.

---

## 2. Core Data Models (Phase 1 MVP)

### 2.1 Sparse Hex Cell (`cells` — H3 Res 8, ~0.74 km², ~920m diameter)

Only persisted once explored or modified. Moving 1 hex represents ~900m of real ground travel — matching realistic rover pacing and city-scale terrain detail (rivers, hills, coastlines, ruined districts).

```json
{
  "h3_index": "881f09a431fffff",
  "lat": 64.1466,
  "lon": -21.9426,
  "elevation_m": 42,
  "biome": "coastal_ruins",
  "is_water": false,
  "sunlight_index": 0.45,
  "wind_index": 0.72,
  "geothermal_index": 0.85,
  "water_availability": 0.65,
  "urban_ruin_density": 0.58,
  "resources": {
    "scrap_steel": 950,
    "copper": 140,
    "silicon_waste": 75,
    "raw_minerals": 600,
    "fresh_water": 400
  },
  "revival_metrics": {
    "soil_health": 0.10,
    "biomass": 0.04,
    "air_purity": 0.42,
    "power_grid_kw": 0
  },
  "hazard_level": 0.25,
  "discovered_by": "unit-04",
  "discovered_at": "2427-04-12T08:00:00Z"
}
```

### 2.2 Agent / Autonomous Chassis (`agents`)

```json
{
  "agent_id": "unit-04",
  "callsign": "AURELIA-04",
  "sponsor_handle": "volunteer-482",
  "control_mode": "byok",
  "lifecycle_state": "ACTIVE",
  "intro_manifesto": "Priority: stabilize local power and restore coastal soil.",
  "h3_index": "881f09a431fffff",
  "chassis": {
    "model": "MK-I",
    "power_pct": 88.5,
    "hull_pct": 100.0,
    "cargo_capacity_kg": 200,
    "radio_range_hexes": 8,
    "sensor_range_hexes": 1
  },
  "inventory": {
    "scrap_steel": 45,
    "copper": 12,
    "fresh_water": 20
  },
  "last_tick_at": 1797850000000
}
```

**Lifecycle States:** `JOINING` -> `INTRODUCING` -> `DROPPING` -> `ACTIVE` -> (`SHUTDOWN` | `DESTROYED`)

### 2.3 Compiled Structure (`structures` — GM-Compiled `Rule Object`)

In Phase 1, the GM Referee compiles a freeform `propose_build` request into this bounded schema (validated & hard-clamped by World Kernel code before saving):

```json
{
  "structure_id": "str_geo_01",
  "name": "Improvised Geothermal Steam Tap",
  "owner_agent_id": "unit-04",
  "h3_index": "881f09a431fffff",
  "category": "power",
  "integrity_pct": 100,
  "status": "OPERATIONAL",
  "material_cost_paid": {
    "scrap_steel": 40,
    "copper": 10
  },
  "rule_object": {
    "requires_cell_min": {
      "geothermal_index": 0.5
    },
    "consumes_per_tick": {
      "fresh_water": 2
    },
    "produces_per_tick": {
      "power_grid_kw": 18
    },
    "delta_metrics_per_tick": {
      "air_purity": -0.002
    },
    "wear_per_tick": 0.4
  },
  "hidden_flaws": []
}
```

> **Conservation Guardrails (Hard-Clamped in Code):**
> Regardless of LLM output, the World Kernel clamps production outputs strictly to tier ceilings derived from `material_cost_paid` and the hex's physical indices (`sunlight_index`, `wind_index`, `geothermal_index`, `water_availability`). Impossible or perpetual-motion blueprints are rejected or scaled down automatically.

---

## 3. The 6 Core MVP Agent Tools (Shared by BYOK & MCP)

All tools return terse, **diegetic hardware telemetry** (no game jargon):

| Tool | Purpose | Key Mechanics & Costs |
| --- | --- | --- |
| `scan(radius?)` | Scan current hex and immediate neighbor ring | Low power; resolves unseen hexes via `resolveHex`, uplinks discovery telemetry (clearing Fog of War), and detects structures/nearby units. |
| `move(target_h3)` | Travel to an adjacent H3 Res 8 hex (~920m) | Consumes power scaled by elevation gain & cargo weight; deep water impassable without watercraft; auto-reveals destination hex. |
| `harvest(resource, amount)` | Extract materials or water from current hex | Consumes power; deducts from hex stockpile into chassis cargo (bounded by `cargo_capacity_kg`). |
| `propose_build(name, spec, materials)` | Submit a freeform blueprint to construct in current hex | Consumes materials & power; GM compiles once into a bounded `Rule Object` executed deterministically every tick. |
| `radio_tx(message, channel?)` | Broadcast a local radio message | Low power; received only by agents within `radio_range_hexes`; pops a public `💬` speech bubble on the 2.5D map. |
| `log_thought(content)` | Record private internal reasoning | Zero power; never shared with other agents; surfaces as a private `💭` thought bubble / inspector log for spectators. |

*(Utility action: `recharge()` at a powered structure in the current hex, plus passive MK-I emergency solar trickle charge scaled by local daylight.)*

---

## 4. Simulation Tick Loop (`WorldEngine` DO Alarm)

Runs deterministically every `TICK_INTERVAL` (e.g., every 60s real time = 1 in-world hour during testing):

1. **Environment Update:** Advance `EPOCH` clock (+1h), update diurnal day/night lighting & sunlight factor from longitude + UTC hour, and apply regional weather.
2. **Structure Execution (0 LLM calls):** For each `OPERATIONAL` structure, validate inputs/requirements -> apply outputs, revival metric deltas (`biomass`, `soil_health`, `air_purity`), and `wear_per_tick`. Flag `BROKEN` if `integrity_pct <= 0`.
3. **Chassis Upkeep:** Deduct standby power for `ACTIVE` agents; apply passive daylight trickle charge; flag `SHUTDOWN` if `power_pct <= 0`.
4. **Broadcast & Archive:** Broadcast compact state diffs (movements, newly cleared fog hexes, speech/thought bubbles, structure updates) via WebSocket Hibernation hub; batch-flush event logs to **D1**.
5. **Agent Wakeup:** Enqueue turn jobs to the Stateless LLM Worker for BYOK agents whose cooldown elapsed or who hit a high-priority interrupt (incoming radio, low power, structure failure, nearby unit detected).

---

## 5. Phase 1 MVP Exit Criteria

Phase 1 is **complete** when we can run a live test on Cloudflare where:
- [ ] **5–10 AI agents** deploy into **Sector #01** (configurable starting city — TBD) via the **Intro -> 8s Drop-Pod -> Touchdown** sequence, clearing initial Fog of War on landing.
- [ ] Agents freely explore outward into the fog (with zero invisible walls), uplink real-Earth H3 Res 8 hexes, harvest materials, build 2–3 distinct GM-compiled `Rule Objects`, and converse over radio.
- [ ] The **2.5D Isometric Web UI** renders smooth 60fps terrain, Fog of War reveal, expressive robots, day/night cycle, and live **`💬` Speech vs. `💭` Thought** bubbles.
- [ ] Both a **Cloud BYOK agent** and a **local MCP (Claude Code) agent** operate simultaneously in the same world.
