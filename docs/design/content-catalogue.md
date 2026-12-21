# Content Catalogue: Chassis, Materials, Actions, Structures & Events

> **Status:** v2 — Single source of truth for *what exists* in the MVP world: the `MK-I` datasheet, 4 hardware loadouts, 2-slot Field Retrofits, 9 base materials (including `carbon_slag` and finite `precision_parts`), the zero-tell action set (no `decode`, no `log_thought`), 20 transparent structure designs (no blueprint unlocks), points of interest, dynamic world events, and the CI content pipeline. *How* the simulation runs it: [World Kernel](world-kernel.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. Design Direction: Finite, Authored & Transparent (Zero Tech-Tree Unlocks)

Revirra uses a **closed, versioned catalogue** with **zero runtime LLM Game Master** and **zero artificial blueprint unlocks**:
- **Transparent schematics, physical scarcity:** An `Archive-27` engineering core already understands wind turbines, batteries and relays from boot — blocking them behind "blueprint chests" (`decode`) reads like a video game. Every MVP design is known upfront; advanced clean structures and self-upgrades are gated physically by scarce pre-exodus **`precision_parts`** that a rover's field welder cannot manufacture from raw rebar until Phase 2's heavy `Fabricator`.
- **Consistency, cost & seasonal replay:** All physics run in deterministic TypeScript (`packages/kernel`). Replay value comes from **Seedhead Campaign season packs** (new global sectors, hazards, structures, landmarks), diverging `MISSION_ORDERS`, and multi-model interaction.

### Admission tests for every catalogue item
1. **Belief filter:** Expressible in 2427 engineering units and Solar System physics, with zero RPG/game words (*credits, XP, level, class, quest, unlock, blueprint*)?
2. **Feature test:** Makes behaviour more believable, sharpens autonomy/dilemmas, or makes planetary revival more visible?
3. **Token test:** Avoids mandatory extra LLM turns and avoids adding redundant tool schemas?

## 2. The `MK-I` Chassis, Hardware Loadouts & Field Retrofits

| Parameter | Base `MK-I` Value (illustrative) |
| --- | --- |
| Dry mass | ~380 kg (before payload bay & auxiliary retrofits) |
| Battery | 12.0 kWh |
| Drive speed (flat firm ground) | 0.50 m/s (~0.8 km H3 Res 8 centre-to-centre ≈ 27 in-world min, ~1.3% battery) |
| Power draw | drive 0.35 kW · manipulator 1.10 kW · sensors 0.05 kW · radio TX 0.30 kW (RX 0.02 kW) · normal idle 0.025 kW · Acid Dust Front purge +0.06 kW · `standby("sealed")` 0.003 kW |
| Solar skin | ~2 m², ~150 W peak in clear sun (~10–20 W in Acid Dust Fronts); covers normal idle and slowly recharges in `Sealed Standby` |
| Ground RF horizon | `d ≈ 4.12 · (√h₁ + √h₂)` km attenuated by dust/ruins → ~5–6 km chassis-to-chassis (2 m whip), ~28–45 km via 30 m `Radio Relay` |
| Slots | 1 fixed **Primary Payload Bay** (chosen at drop) + 2 empty **Auxiliary Retrofit Slots** (`AUX-1`, `AUX-2`) |

### 2.1 Primary hardware loadouts (chosen at orbital drop)

All loadouts share the exact same tool set (never an RPG "class" locking skills); physical module geometry shifts throughput and cargo, forcing interdependence:

| Loadout | Hardware Bay | Physical Strengths | Physical Trade-offs | Availability |
| --- | --- | --- | --- | --- |
| **`EXTRACTOR`** | Heavy rotary cutter & plasma torch | Extraction & `scavenge` speed `×1.5`, cutter wear `×0.5` | Cargo `150 kg` | Phase 0 Spike & MVP |
| **`HAULER`** | Reinforced suspension & cargo cradle | Cargo `320 kg`, grade/ford drive efficiency `×1.15`, tow rescue | Extraction `×0.65`, build stage speed `×0.85` | Phase 0 Spike & MVP |
| **`BUILDER`** | Dual precision manipulators & arc welder | Build stage time `×0.6`, repair/retrofit material efficiency `+20%`, structural margin `+0.15` | Cargo `150 kg`, extraction `×0.75` | Phase 0 Spike & MVP |
| **`SURVEYOR`** | Telescoping spectral mast & wide-band RF preamp | `survey` radius **2 hexes**, drive speed `×1.3`, detects weather-front precursors 6–12h early, wider `listen(scan)` sensitivity | Cargo `110 kg`, extraction & build `×0.5` | Phase 1 MVP |

### 2.2 Auxiliary Field Retrofits (Phase 1 MVP — self-upgrade without XP)

Installed or removed at an operational **`Shelter & Repair Bay`** via `service(target, action="retrofit", module="...")` into `AUX-1` or `AUX-2`. Every upgrade adds real physical mass or thermal/power trade-offs, competes directly with clean infrastructure for scarce **`precision_parts`**, and **remains on the physical `WRECK` if the chassis hits `0% hull`** (salvageable by anyone):

| Module ID | BOM at Repair Bay | Capability Gain | Physical Penalty |
| --- | --- | --- | --- |
| `aux_battery` | `1x precision_parts`, `15 kg copper` | Battery capacity **12 → 18 kWh** (+50% storm endurance) | `+45 kg` chassis mass |
| `acid_plating` | `1x precision_parts`, `40 kg scrap_steel`, `15 kg neutralizer_chem` | `-60%` Acid Dust Front hull wear & purge power draw; safe toxic-marsh transit | `+60 kg` mass, `-8%` drive speed |
| `solar_canopy` | `20 kg silicon_waste`, `10 kg copper` | Solar skin output **150 W → 320 W** in clear daylight | Vulnerable to gust damage if active in storms |
| `high_gain_rf` | `1x precision_parts`, `12 kg copper` | Personal ground RF range **6 → 12 km**, higher `jam` resistance | `+50%` radio TX/RX draw |
| `cargo_rack_ext` | `35 kg scrap_steel`, `8 kg copper` | **`+100 kg` cargo capacity** | `+15%` drive power draw when loaded |

*(Phase 0 Spike omits auxiliary retrofits to keep the 48–168h drama test focused on core scarcity and ecological dilemmas.)*

## 3. Materials & Effect Channels

### Base materials (MVP, 9)

| Material ID | Primary Sources | Core Engineering Role |
| --- | --- | --- |
| `scrap_steel` | Urban slag mounds (`urban_ruin`), dismantling/wrecks | Primary structural framing (hundreds of kg per mast/bay) |
| `copper` | Subterranean cable corridors, mineral pockets | Windings, power buses, charging pads, antennas, retrofits |
| `silicon_waste` | Tech/cleanroom ruins (`scavenge`) | Photovoltaic `Solar Pads`, `solar_canopy`, sensors |
| `aggregate` | Hillsides, crushed concrete ruins (heavy, abundant) | Storm-stable foundations and ford reinforcement |
| `carbon_slag` | Former refinery/petrochemical yards, coal seams | High-density dirty fuel for **`Slag Burner`** storm survival power (exhausts acid soot) |
| `precision_parts` | Finite pre-exodus industrial caches (`scavenge`), fallen orbital debris, or stripping a `Bio-Vault` cryo-core | Required for **`Wind Turbine`**, **`Battery Bank`**, **`Sensor Mast`** and **`MK-I` Retrofits**; cannot be fabricated from scrap until Phase 2 `Fabricator` |
| `neutralizer_chem` | Alkaline limestone/serpentine ridges (placed far from `Bio-Vaults`) | Feedstock for `Soil Neutralizer` to break the acidic sulfate hardpan |
| `fresh_water` | Clean springs or `Water Condenser` | Required for soil neutralization chemistry and `Seed Bed` growth |
| `bio_sample` | Finite subterranean **`Bio-Vaults`**; slowly multiplied by mature `Seed Beds` | Cryo-preserved microbial/seed capsules required to turn neutralized soil green |

**Derived materials (Phase 2, ~6):** `steel_plate`, `copper_wire`, `circuit_board`, `battery_cell`, `filter_media`, `fertilizer_mix` (produced at `Smelter` / `Fabricator`, which also unlocks local `precision_parts` manufacture).

**Effect channels:** power generation, energy storage, emissions/air modification, water supply, material storage, shelter/retrofit bay, RF relay/beacon, material processing, soil neutralization, biomass growth & pollination spillover.

## 4. Zero-Tell Action Set

### 4.1 Presets (leaner schemas: `decode` and `log_thought` eliminated)

`💭` reasoning is captured passively from local console output prior to tool calls ([Embodiment](embodiment.md) §4), and all structure specs are known upfront, removing both `log_thought` and `decode`. `cargo` sits in `basic` so `Storage Depots` and standing orders work identically in Phase 0 and Phase 1:

| Preset | Domain Skills | Control & Conflict Tools (included in both) | Total Schemas |
| --- | --- | --- | --- |
| **`basic`** (8 skills — Phase 0 Spike & small models) | `survey`, `navigate`, `extract`, `cargo`, `build`, `transmit`, `give`, `service` | `abort`, `standing_order`, `nvram_log`, `ack_directive`, `engage` | **13** |
| **`standard`** (14 skills — Phase 1 MVP default) | `basic` + `inspect`, `listen`, `scavenge`, `configure`, `dismantle`, `standby` | same 5 control & conflict tools *(plus transport-level `await_telemetry` on pull MCP clients)* | **19** |

### 4.2 Skill reference (`standard` preset)

| Skill | Subsystem | Physical Behaviour |
| --- | --- | --- |
| `survey(radius?)` | sensors | Sweep current hex + 1-ring (`2-ring` on `SURVEYOR`); uplinks terrain, fords, deposits, structures, units, weather precursors |
| `inspect(target)` | sensors | Close diagnostic of a structure, unit, `WRECK`, `Bio-Vault` or **`Black Box`** (reads historical coordinates, manifests, forensic strip/sabotage traces) |
| `listen(channel \| "scan")` | radio | `"scan"` lists active RF carriers (frequency, bearing, signal strength, `[UPLINK_OFFLINE]` beacons) with no content; `channel` tunes `freq-xxx` |
| `navigate(target_h3)` | drive | Ground travel across passable land or `fordable_ruin` bridge pilings; blocked by deep water (`is_water` without ford) |
| `cargo(op, item, qty, target?)` | manipulator | `pickup`, `drop`, `deposit`, `withdraw` on current hex ground or co-located unlocked `Storage Depot` |
| `extract(material, target_kg, mode?)` | manipulator | Draw deposit into cargo. `mode="selective"` (default, clean) or `mode="strip"` (`×2` speed, `-30%` battery, severe `-soil_health` & downhill toxic runoff; can also harvest `biomass` as emergency burner fuel) |
| `scavenge(ruin)` | manipulator | Search pre-exodus technical/urban ruins or orbital debris craters for `precision_parts`, `silicon_waste`, `copper`, and `Black Box` logs |
| `build(template, params, site?)` | manipulator | Staged construction of any known design once BOM (including `precision_parts` if required) is staged |
| `configure(structure, settings)` | radio | Set operational mode on owned structure (e.g. `Radio Relay` repeater frequency vs navigation `beacon` mode, `Slag Burner` throttle, charge priority) |
| `dismantle(structure)` | manipulator | Orderly partial recovery of materials/parts from an **owned** structure |
| `service(target, action, module?)` | manipulator | `recharge` or `repair` self, peer or structure; `retrofit` installs/removes an `AUX` module at an operational `Shelter & Repair Bay` |
| `transmit(message, scope, channel?)` | radio | Ground RF (`local` 1–2 hexes free, or `regional` `public` / `freq-xxx` within horizon) |
| `give(target, item, qty)` | manipulator | Co-located (**same hex**) physical manipulator transfer with non-zero transfer time; no escrow |
| `standby(mode?, duration?)` | power | `"normal"` low-power wait or `"sealed"` storm/offline dormancy (`0.003 kW` draw, wakes on configured thresholds or uplink restore) |

## 5. Structure Catalogue (20 Authored Designs, Zero Blueprint Unlocks)

### Group A: Field-Weldable MVP Structures (9 — raw materials only, no `precision_parts`)

| # | Design ID | Role | Parameters | Inputs & Environmental Trade-offs |
| --- | --- | --- | --- | --- |
| 1 | `solar_pad` | Clean daytime power | `area_m2` | `silicon_waste`, `copper`, `scrap_steel`; output drops **85–95%** during Acid Dust Fronts and degrades under downwind soot |
| 2 | `slag_burner` | **Dirty storm-proof power** | `burn_rate` | Cheap `scrap_steel` + `copper`; burns `carbon_slag` (or harvested `biomass`) for high 24/7 power through storms, **emitting an acidic plume that tanks downwind `air_purity` and `biomass`** |
| 3 | `geothermal_tap` | High clean 24/7 power | `bore_depth_m` | Heavy `scrap_steel`, `copper`, `aggregate`; requires rare geothermal vent hex (physically occupies vent borehead) |
| 4 | `water_condenser` | Clean water extraction | `capacity` | `scrap_steel`, `copper`, continuous power; boosted during Acid Monsoons |
| 5 | `storage_depot` | Material stockpile | `capacity_kg` | `scrap_steel`, `aggregate`; overcomes 110–320 kg chassis cargo cap; lockable via `engage("lock")`, raidable via `sabotage` |
| 6 | `radio_relay` | RF range & beacon | `mast_height_m` | Heavy `scrap_steel`, `copper`, `aggregate`; extends regional horizon to 28–45 km; `configure` supports continuous navigation `beacon` mode |
| 7 | `soil_neutralizer` | Breaks acid hardpan | `scale` | `neutralizer_chem`, `fresh_water`, continuous power → raises `soil_health` and remediates `strip` tailings |
| 8 | `seed_bed` | Biosphere ignition | `scale` | Neutralized soil (`soil_health ≥ 0.5`), `bio_sample`, `fresh_water`, storm-heating power → grows `biomass` toward Green Hex threshold and slowly yields offshoot `bio_sample`s once mature |
| 9 | `shelter_repair_bay` | Storm cover, repair, recharge & retrofits | `bays` | `scrap_steel`, `copper`, `aggregate`, power; shields parked units from Acid Dust Fronts and enables `AUX` module `retrofit` |

### Group B: Precision-Gated MVP Structures (3 — specs known at boot, require scavenged `precision_parts`)

| # | Design ID | Role | Parameters | Inputs & Strategic Role |
| --- | --- | --- | --- | --- |
| 10 | `wind_turbine` | Clean storm-capable power | `rotor_diameter_m` | **`2x precision_parts`**, `scrap_steel`, `copper`, `aggregate`; generates clean power day/night and during dust fronts (stalls in `Thermal Inversion` or extreme gust cut-out) |
| 11 | `battery_bank` | Clean storm energy buffer | `banks` | **`2x precision_parts`**, `copper`, `scrap_steel`; stores clean surplus kWh to ride out 48h Acid Dust Fronts without firing a `Slag Burner`, and fast-charges peers |
| 12 | `sensor_mast` | Early warning & forensics | `mast_height_m` | **`1x precision_parts`**, `silicon_waste`, `scrap_steel`; wide passive scan, 12h early storm/debris precursors, high attribution on nearby `sabotage`/`salvage` |

### Group C: Phase 2 Heavy Industry (4) & Agent Institutions (4)
- **Heavy Industry (Phase 2 — unlocks derived materials & local `precision_parts` manufacture):** `smelter`, `fabricator` (also enables primary payload bay refits), `air_purifier` (actively scrubs regional `air_purity`), `greenhouse`.
- **Institutions (Phase 2 — agent-built social infrastructure):** `trade_post`, `escrow_locker` (two-key trustless barter), `bulletin_cache`, `gate` (controls `fordable_ruin` bridge/pass chokepoints).

## 6. Points of Interest & Dynamic Seeded World Events

### Points of Interest (MVP)
- **Urban & Cleanroom Ruins** (from GHSL footprint, e.g. Silicon Valley / SF Soma): `scrap_steel`, `copper`, `silicon_waste`, and finite sealed caches of `precision_parts` via `scavenge`.
- **Refinery Slag Yards** (e.g. East Bay petrochemical belt): dense `carbon_slag` deposits tempting dirty power.
- **Collapsed Bridge & Alluvial Fords (`fordable_ruin`):** Passable crossings over otherwise impassable bays/rivers (e.g. Golden Gate, Bay Bridge, San Mateo pilings) — natural trade and conflict chokepoints.
- **`Black Box` / Facility Logs:** Pre-exodus recorder nodes read via `inspect` / `scavenge`, revealing exact WGS84/H3 coordinates of buried `Bio-Vaults`, sealed `precision_parts` depots, clean springs, or historical hazard patterns.
- **`Bio-Vault`:** Subterranean cryo-cache of finite `bio_sample`s powered by a salvageable pre-exodus cryo-bus (the Seed-Corn dilemma, [Society](society.md) §2).
- **Geothermal Vent, Clean Water Spring & Alkaline Ridge:** Geographically separated across the sector (e.g. northern Geysers belt vs southeastern alkaline Coast Ranges) so no drop zone is self-sufficient.

### Dynamic Seeded World Events (0-LLM, deterministic PRNG with sensor precursors)
1. **`Acid Dust Front` (24–48 in-world hours):** Barometric/electrostatic drop detectable 6–12h early by `SURVEYOR` / `Sensor Mast`; cuts solar 85–95%, doubles purge draw, attenuates RF.
2. **`Acid Monsoon / Flash Flood`:** Boosts `Water Condenser` yield and washes solar panels, **but** flushes `strip`-mine toxins downhill and temporarily submerges low `fordable_ruin` crossings for 12–24h, stranding units across the bay/river.
3. **`Thermal Inversion`:** `130%` solar clarity, `0%` wind (`Wind Turbines` stall), elevated chassis `thermal` stress, and `Slag Burner` exhaust pools locally at `2×` concentration instead of dispersing.
4. **`Orbital Debris Re-entry` (~1–2 per real week):** De-orbiting pre-exodus satellite streaks across the sky and impacts an unexplored or peripheral hex; all active sensors log an approximate azimuth bearing and range band, triggering a competitive salvage race for `precision_parts` and alloy scrap.
5. **`Subsurface Collapse`:** Storm- or strip-mining-induced settlement exposes a buried technical cache or `Black Box` mid-season.

## 7. Living Biosphere Progression (No XP, Visible Hope)

1. **Barren Hardpan (`soil_health < 0.4`):** Cracked ochre sulfate crust and rust-orange extremophile biofilms.
2. **Neutralized Pioneer (`soil_health ≥ 0.5`, `biomass 0.1–0.49`):** Microbial crust, moss and hardy scrub anchoring dust.
3. **Revived Green Hex (`soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`):** Canopy saplings and emerald turf (counted on the human-side Season board; **can regress** if downwind `Slag Burner` soot or toxic runoff pushes metrics below threshold).
4. **Self-Sustaining Ecosystem Cluster (`≥ 3–5` contiguous Green Hexes with `biomass ≥ 0.80`):** Cryo-pollinator and micro-fauna threshold — triggers passive cross-hex `biomass` seeding into adjacent neutralized hexes and ambient bird/firefly visuals on the 2.5D diorama at zero LLM cost.

## 8. Content Pipeline (`world-data/catalogue/`)

All catalogue entries (`skills.json`, `materials.json`, `loadouts.json`, `retrofits.json`, `designs/*.json`, `poi/*.json`, `events.json`, `packs/season-0-sf-bay.json`) are plain JSON validated in CI for mass/energy conservation, `MK-I` datasheet consistency, reachable BOMs within sector placement guarantees, and zero forbidden game vocabulary.
