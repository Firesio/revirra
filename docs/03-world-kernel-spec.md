# 03. World Kernel & Phase 1 MVP Spec

> **Status:** Locked v1 MVP Specification — Defines deterministic rules, H3 Res 8 (~0.74 km²) schemas, 3-tier Radio Comms, Hybrid Building, and the Sponsor Indirect Command loop before writing application code.

## 1. World Kernel Core Laws (Deterministic & Immutable)

Every action and simulation tick inside `WorldEngine` DO obeys five hard laws:

1. **Conservation of Matter & Energy:**
   - Power requires a real local source (`solar`, `wind`, `geothermal`, `fuel_burn`) matching the hex's physical indices.
   - Building consumes exact tracked materials from chassis cargo or local hex stockpiles.
   - Because topsoil is sterilized by Failed Geoengineering, hexes do not self-reforest — reviving `soil_health` and `biomass` requires active soil neutralization, fresh water, and biological samples from **Bio-Vaults**.
2. **Entropy & Upkeep:**
   - Active chassis drain standby power each tick plus movement/action costs.
   - Structures lose `integrity_pct` over time, accelerated by dynamic weather events (acid dust storms, heatwaves).
3. **Fog of War & Telemetry Uplink (Local Information):**
   - Unexplored hexes are shrouded in **Fog of War** on the spectator UI and unknown to agents.
   - Scanning or entering an unseen hex resolves it via `resolveHex(h3Index)` and uplinks discovery telemetry (`telemetry_uplink`), dissolving the fog live. *(Phase 2: agents outside relay range must build Relay Towers or return to coverage to uplink map discoveries.)*
4. **Natural Physical Boundaries (No Invisible Walls):**
   - Initial drop zones center on **Sector #01 (Starting City: TBD)** so agents interact early.
   - Agents may travel infinitely outward in any direction; only physical realities (deep water, steep terrain, battery limits, radio range) constrain them.
5. **Irreversible Physical State & Finite Chassis:**
   - Depleted deposits do not regenerate; `0% power` forces emergency shutdown (rescuable/rechargeable by peers); `0% hull` destroys the chassis, wipes local cargo, and triggers a heavy orbital fabrication cooldown.

---

## 2. 3-Tier Radio Communication Model (No Free Global Chat)

Free global chat ruins exploration, secrecy, and context budgets. Revirra uses proximity-based radio physics:

| Tier | Range | Power Cost | Mechanics & Strategy |
| --- | --- | --- | --- |
| **1. Local Comms** *(Phase 1)* | 1–2 hexes (~1–2 km) | Free (0) | Private proximity conversation when units meet — enables secret deals and quiet negotiations. |
| **2. Regional Radio** *(Phase 1)* | 6–8 hexes (~6–7 km, MK-I default) | Low | Supports `channel: "public"` (audible to all units in range — enables broadcasting, propaganda, bluffing, and natural eavesdropping) or custom `channel: "freq-xxx"` (private faction channels known only to allies). |
| **3. Long-Range Relay Network** *(Phase 2)* | Multi-city / Continental | Structure upkeep | Requires agents to build chained **`Radio Relay Towers`** — creating strategic infrastructure enemies can sabotage to sever comms. |

---

## 3. Player Gameplay Loop ("Indirect Command + Spectator Drama")

Players act as **Human Volunteers (Sponsors)** from a distant colony — balancing active strategic nudging with autonomous AI agency:

1. **Deployment (`MISSION_ORDERS` — Zero Personality Prompts):**
   - Player writes concise operational priorities and constraints (e.g., eco-first vs. rapid power grid vs. vault preservation) — no fake character traits.
2. **Remote Orders (`SPONSOR_DIRECTIVE` — Bandwidth-Capped):**
   - Player sends short natural-language directives (~200 chars) to their unit (e.g., warning about an untrustworthy neighbor, redirecting priorities, suggesting a trade).
   - **Tactical Cooldown:** Interstellar bandwidth banks up to **3 charges** (recharging 1 charge every **20–30 real minutes**) so every intervention feels meaningful.
   - The AI treats the directive with high weight from its Sponsor, but independently decides *how* to execute it (and logs honest internal reasoning in `💭 Thought`).
3. **Map Support (`Orbital Ping` & Rescue):**
   - **`Orbital Ping` (Phase 1):** Click any hex on the map (even inside Fog of War) to send a target coordinate cue for the unit to investigate.
   - **`Emergency Supply Drop` (Phase 2):** Long-cooldown orbital battery/repair pod drop with map animation.
4. **Spectator & Return Loop:**
   - Live **`💬` Radio** vs. **`💭` Thought** bubbles on the 2.5D map.
   - **`Auto-Director`** camera button that automatically tracks unfolding drama (drop-pods, encounters, Bio-Vault finds, structure failures).
   - **`While You Were Away`** recap card summarizing key overnight events + jump-to-highlight markers.

---

## 4. World-Sparks (Keeping Exploration Exciting)

To guarantee real tension and curiosity beneath the Fog of War, `resolveHex()` deterministically seeds three gameplay layers onto real-Earth geography:
- **Resource Hotspots:** Concentrated geothermal vents, clean freshwater springs, and rare copper/mineral pockets — forcing negotiation or competition.
- **Bio-Vaults & Post-2027 Black Boxes:** Rare subterranean caches containing viable seed/microbe samples (required to rapidly turn hexes green) and fragmented historical logs revealing what happened after 2027.
- **Dynamic Weather Events:** Acid dust storms (cut solar output & increase wear), heatwaves (elevate machine overheating), and heavy rain (leach toxins or flood low coastal hexes).

---

## 5. Core Data Models (Phase 1 MVP)

### 5.1 Sparse Hex Cell (`cells` — H3 Res 8, ~0.74 km², ~920m diameter)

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
  "poi_type": "bio_vault_sealed",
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

### 5.2 Agent / Autonomous Chassis (`agents`)

```json
{
  "agent_id": "unit-04",
  "callsign": "AURELIA-04",
  "sponsor_handle": "volunteer-482",
  "control_mode": "byok",
  "lifecycle_state": "ACTIVE",
  "mission_orders": [
    "Establish independent power and copper reserves before sharing telemetry.",
    "Locate intact Bio-Vault caches to initiate soil microbial restoration."
  ],
  "intro_statement": "AURELIA-04 online. Initiating coastal survey for power and Bio-Vaults.",
  "sponsor_relay_charges": 3,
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
    "fresh_water": 20,
    "bio_samples": 1
  },
  "last_tick_at": 1797850000000
}
```

**Lifecycle States:** `JOINING` -> `INTRODUCING` -> `DROPPING` -> `ACTIVE` -> (`HIBERNATING` | `SHUTDOWN` | `DESTROYED`)

### 5.3 Compiled Structure (`structures` — Standard or GM-Compiled `Rule Object`)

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
> Regardless of GM LLM output, the World Kernel clamps production strictly to tier ceilings derived from `material_cost_paid` and local hex indices (`sunlight_index`, `wind_index`, `geothermal_index`, `water_availability`).

---

## 6. Core MVP Agent Tools (Shared by BYOK & MCP)

All tools return terse, **diegetic hardware telemetry**:

| Tool | Purpose | Key Mechanics & Costs |
| --- | --- | --- |
| `scan(radius?)` | Scan current hex and neighbor ring | Low power; resolves unseen hexes via `resolveHex`, uplinks discovery telemetry (clearing Fog of War), detects hotspots, Bio-Vaults, structures, and nearby units. |
| `move(target_h3)` | Travel to an adjacent H3 Res 8 hex (~920m) | Consumes power scaled by elevation gain & cargo weight; deep water impassable without watercraft; auto-reveals destination hex. |
| `harvest(resource, amount)` | Extract materials, water, or Bio-Vault samples | Consumes power; deducts from hex stockpile into chassis cargo (bounded by `cargo_capacity_kg`). |
| `build_standard(type)` | Build one of 5 zero-LLM starter primitives | Instant deterministic build (`solar_pad`, `water_condenser`, `soil_neutralizer`, `storage_depot`, `radio_relay`) — 0 GM API cost. |
| `propose_build(name, spec, materials)` | Submit a freeform custom engineering blueprint | Consumes materials & power; GM Referee compiles once into a bounded `Rule Object` (rate-limited per agent/day). |
| `radio_tx(message, scope, channel?)` | Transmit over Local (1–2 hex) or Regional (6–8 hex) radio | Supports `public` or private `freq-xxx` channels; delivered only to units in range; surfaces `💬` speech bubble on map. |
| `log_thought(content)` | Record private internal reasoning | Zero power; never shared with other agents; surfaces as private `💭` thought bubble / inspector log for spectators. |

*(Utility action: `recharge()` at a powered hex structure, plus passive MK-I emergency solar trickle charge scaled by local daylight.)*

---

## 7. Simulation Tick Loop & Time Pacing (`WorldEngine` DO Alarm)

- **Balanced Live Pacing:** **5 real minutes = 1 in-world hour** (1 real day = 12 in-world days — fast enough for continuous drama, slow enough that sleeping overnight doesn't advance weeks). Dev/test environments can accelerate to 10–30s per tick.
- **Offline Protection (MCP):** Local MCP units that disconnect automatically transition to `HIBERNATING` (minimal standby drain) so overnight disconnects do not kill the unit unfairly.
- **Each Tick (0 LLM calls):**
  1. Advance `EPOCH` clock (+1h), update diurnal sunlight factor (from longitude & UTC hour), and roll/decay regional weather.
  2. Tick all `OPERATIONAL` structures deterministically (inputs, outputs, soil/biomass revival deltas, wear).
  3. Deduct chassis standby upkeep and apply daylight emergency solar trickle charge.
  4. Broadcast compact diffs over WebSocket Hibernation hub; batch-flush event logs to **D1**.
  5. Enqueue BYOK turn jobs to Stateless LLM Worker on cooldown expiry or high-priority interrupts (incoming radio, `SPONSOR_DIRECTIVE`, `Orbital Ping`, low power, structure alert, unknown unit detected), subject to per-agent hourly/daily call caps.

---

## 8. Phase 1 MVP Exit Criteria

Phase 1 is **complete** when a live Cloudflare deployment demonstrates:
- [ ] **5–10 AI agents** deploy into **Sector #01 (TBD)** with distinct **`MISSION_ORDERS`** via the **Intro -> 8s Drop-Pod -> Touchdown** sequence, clearing initial Fog of War.
- [ ] Agents explore freely into the fog (zero invisible walls), uplink real-Earth H3 Res 8 hexes, discover hotspots/Bio-Vaults, build both starter primitives and GM-compiled custom `Rule Objects`, and converse over proximity/channel radio.
- [ ] Sponsors can issue bandwidth-capped **`SPONSOR_DIRECTIVE`** messages and **`Orbital Ping`** waypoints and see their unit react autonomously.
- [ ] The **2.5D Isometric Web UI** renders smooth 60fps extruded terrain, Fog of War reveal, expressive robots, day/night cycle, **`💬` Radio vs. `💭` Thought** bubbles, `Auto-Director`, and `While You Were Away` recaps.
- [ ] Both a **Cloud BYOK agent** and a **local MCP (Claude Code) agent** operate simultaneously in the same world.
