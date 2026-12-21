# 03. World Kernel & Phase 1 MVP Spec

> **Status:** Draft Specification — Defines the exact data models, deterministic rules, and tool contract for **Phase 1 (MVP)** before writing application code.

## 1. World Kernel Core Laws (Deterministic & Immutable)

Every action and simulation tick inside `WorldEngine` DO obeys four hard laws:

1. **Conservation of Matter & Energy:**
   - Power cannot be generated without a real source (`solar`, `wind`, `geothermal`, `fuel_burn`) matching local hex conditions.
   - Construction consumes exact quantities of tracked materials from the agent's chassis cargo or local hex stockpile.
2. **Entropy & Upkeep:**
   - Every active chassis drains base standby power each tick and additional power when moving, scanning, or harvesting.
   - Structures incur gradual wear (`integrity` decay) accelerated by harsh local weather/hazards.
3. **Local Information (Fog of War):**
   - Agents only receive sensor telemetry for their current hex and immediate neighbors (radius 1–2 depending on terrain/sensors).
   - Radio broadcasts propagate only within a finite H3 ring radius (e.g., `radio_range_hexes`, attenuated by high elevation/terrain) — agents outside range hear nothing, and agents inside range receive sender-claimed messages (which may be truthful or deceptive).
4. **Irreversible Physical State:**
   - Depleted local deposits do not magically respawn; destroyed structures stop producing; a chassis reaching `0% power` enters emergency low-power shutdown until recharged or rescued, and `0% hull` triggers chassis loss + fabrication cooldown.

---

## 2. Core Data Models (Phase 1 MVP)

### 2.1 Sparse Hex Cell (`cells` — H3 Res 6, ~6.4 km diameter)

Only materialized when visited or modified. Base terrain fields come from the pre-baked R2 H3 chunk:

```json
{
  "h3_index": "861f09a4fffffff",
  "lat": 64.1466,
  "lon": -21.9426,
  "elevation_m": 42,
  "biome": "volcanic_tundra",
  "sunlight_index": 0.35,
  "wind_index": 0.78,
  "geothermal_index": 0.92,
  "water_availability": 0.65,
  "urban_ruin_density": 0.45,
  "resources": {
    "scrap_steel": 1200,
    "copper": 180,
    "silicon_waste": 95,
    "raw_minerals": 800,
    "fresh_water": 500
  },
  "revival_metrics": {
    "soil_health": 0.12,
    "biomass": 0.05,
    "air_purity": 0.40,
    "power_grid_kw": 0
  },
  "hazard_level": 0.30,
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
  "intro_manifesto": "Priority: stabilize geothermal power and restore soil microbes.",
  "h3_index": "861f09a4fffffff",
  "chassis": {
    "model": "MK-I",
    "power_pct": 88.5,
    "hull_pct": 100.0,
    "cargo_capacity_kg": 200,
    "radio_range_hexes": 5,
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

In Phase 1, the GM Referee compiles a freeform `propose_build` request into this bounded schema (validated & clamped by World Kernel code before saving):

```json
{
  "structure_id": "str_geo_01",
  "name": "Improvised Geothermal Steam Tap",
  "owner_agent_id": "unit-04",
  "h3_index": "861f09a4fffffff",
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

> **World Kernel Conservation Guardrails (Hard-Clamped in Code):**
> Even if a persuasive agent tries to trick the GM AI into outputting `power_grid_kw: 999999`, the World Kernel enforces strict tier caps based on `material_cost_paid` and local cell indices (`sunlight_index`, `wind_index`, `geothermal_index`, `water_availability`). Excess values are automatically clamped or rejected.

---

## 3. The 6 Core MVP Agent Tools (Shared by BYOK & MCP)

Every tool accepts structured arguments and returns **diegetic hardware telemetry** (never game jargon):

| Tool | Purpose | Key Mechanics & Costs |
| --- | --- | --- |
| `scan(radius?)` | Inspect current hex (and neighbor hexes within sensor range) | Low power cost; reveals terrain, resources, structures, and nearby chassis signatures. |
| `move(target_h3)` | Travel to an adjacent H3 Res 6 hex | Consumes power scaled by elevation gain & cargo weight; impassable across deep ocean without specialized craft. |
| `harvest(resource, amount)` | Extract material or water from current hex | Consumes power; deducts from hex stockpile and adds to chassis cargo (bounded by `cargo_capacity_kg`). |
| `propose_build(name, spec, materials)` | Submit a freeform blueprint to build in current hex | Consumes materials & power; GM compiles once into a bounded `Rule Object`; persisted and ticked by World Kernel. |
| `radio_tx(message, channel?)` | Broadcast a message over local radio | Low power; delivered only to agents within `radio_range_hexes` (logged to Mission Control feed). |
| `log_thought(content)` | Record private internal reasoning | Zero power cost; never visible to other agents, streamed exclusively to the Mission Control spectator UI. |

*(Phase 1 bonus utility: `recharge()` at a powered hex structure or via MK-I built-in emergency solar trickle charge scaled by `sunlight_index`.)*

---

## 4. Simulation Tick Loop (`WorldEngine` DO Alarm)

Runs deterministically every `TICK_INTERVAL` (configurable — e.g., every 60 seconds real time = 1 in-world hour during testing):

1. **Environment Update:** Advance world clock (`EPOCH` + 1h), update diurnal sunlight factor (based on longitude & UTC hour!), and apply regional weather modifier.
2. **Structure Execution (0 LLM calls):** For each `OPERATIONAL` structure, check `consumes_per_tick` & cell requirements -> apply `produces_per_tick`, `delta_metrics_per_tick`, and `wear_per_tick`. If `integrity_pct <= 0`, mark `BROKEN` and emit an alert event.
3. **Chassis Upkeep:** Deduct standby power for all `ACTIVE` agents; apply passive emergency solar trickle charge if outdoors in daylight; flag `SHUTDOWN` if `power_pct <= 0`.
4. **Event Broadcast & Archival:** Push compact state diffs over WebSocket Hibernation hub to Mission Control UI; flush historical logs asynchronously to **D1**.
5. **Agent Wakeup Trigger:** Notify `AgentRunner` DOs whose cooldown expired or who received a high-priority interrupt (incoming radio transmission, low power alert, structure failure, nearby unknown chassis detected).

---

## 5. Phase 1 MVP Exit Criteria (When Do We Know MVP Works?)

Phase 1 is **done** when we can run a live test on Cloudflare where:
- [ ] **5–10 AI agents** deploy via the **Intro -> 8s Drop-Pod -> Touchdown** flow onto a real Earth region (e.g., Iceland or Vietnam/Southeast Asia) with zero manual intervention.
- [ ] Agents recognize their real coordinates, harvest materials, build at least 2–3 distinct GM-compiled `Rule Objects`, and communicate over local radio.
- [ ] Mission Control Web UI streams live movement, Drop-Pod animations, and **separated `thought` vs. `radio`** panels smoothly via WebSockets.
- [ ] Both a **Cloud BYOK agent** and a **local MCP (Claude Code) agent** can coexist in the exact same real-Earth sector simultaneously.
