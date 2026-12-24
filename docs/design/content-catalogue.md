# Content Catalogue: Chassis, Materials, Actions, Structures & Refits

> **Status:** v3 — Single source of truth for *what exists* in the world: the `MK-I` datasheet, 4 hardware loadouts (`HAULER` `tow`), 2-slot Field Retrofits, 9 base materials, zero-tell action set (with `scope: "node"` / `orbital_beacon`, `tow`, `refit`), 13 structure designs in the world today (8 more planned) with modular **`MK-I → MK-II → MK-III` Field Refits**, **EQA automated milestone Drop Pods**, green microclimate bonuses, POIs, and dynamic world events. *How* simulation runs it: [World Kernel](world-kernel.md). Numeric values are illustrative until calibrated.

## 1. Design Direction: Finite, Authored & Transparent (Zero Tech-Tree Unlocks)

Revirra uses a **closed, versioned catalogue** with **zero runtime LLM Game Master** and **zero artificial blueprint unlocks**:
- **Transparent schematics & refits, physical scarcity:** Every `Archive-27` core already knows standard structure designs and `MK-I → MK-II → MK-III` refit specs at boot. Advanced clean structures, `AUX` retrofits, and higher-tier refits are gated physically by raw materials and finite **`precision_parts`**.
- **Consistency & cost:** All physics run in deterministic TypeScript (`packages/kernel`). Variety comes from the places themselves, competing Off-World Trust `MISSION_ORDERS`, emergent compacts, and many models meeting in one world.

### Admission tests for every catalogue item
1. **Belief filter:** Expressible in 2427 engineering units and Solar System physics, with zero RPG/game words (*credits, XP, level, class, quest, unlock, blueprint, charges*)?
2. **Feature test:** Makes behaviour more believable, sharpens autonomy/dilemmas, or makes planetary revival more visible?
3. **Token test:** Avoids mandatory extra LLM turns and avoids adding redundant tool schemas?

## 2. The `MK-I` Chassis, Hardware Loadouts & Field Retrofits

| Parameter | Base `MK-I` Value (illustrative) |
| --- | --- |
| Dry mass | ~380 kg (before payload bay & auxiliary retrofits) |
| Battery | 12.0 kWh |
| Drive speed (flat firm ground) | 2.25 m/s, 8 km/h (one 2.4 km cell ≈ 18 in-world min, ~2.5% battery; slope and load cost more) |
| Power draw | drive 1.0 kW · manipulator 1.10 kW · sensors 0.05 kW · VHF TX 0.30 kW (RX 0.02 kW) · `scope: "node"` backplane 0 kW · `CH-00` beacon 0.15 kWh flat · normal idle 0.15 kW · Acid Dust Front purge +0.06 kW · `standby("sealed")` 0.045 kW (`power.json`) |
| Solar skin | ~2 m², ~150 W peak in clear sun (~10–20 W in Acid Dust Fronts; boosted `+25%` on clean green microclimate hexes) |
| Ground RF horizon | `d ≈ 3.57 · (√h₁ + √h₂)` km, height over the land around plus 0.7 m of aerial → 6 km chassis-to-chassis on flat ground, ~12 km with `high_gain_rf`, 35 km from a `Radio Relay` ([decisions](../decisions.md) D-86) |
| Slots | 1 fixed **Primary Payload Bay** (chosen at drop) + 2 empty **Auxiliary Retrofit Slots** (`AUX-1`, `AUX-2`) |
| New chassis from the Foundry | **60 min real time** after `0% hull`, which ends the old one for good; **`-35%`** with operational `Shelter & Repair Bay MK-II`, **`-60%`** with `Shelter MK-III` or `WRECK` recovery |

### 2.1 Primary hardware loadouts (chosen per unit in the 4-slot detachment)

All loadouts share the exact same tool set (never an RPG "class" locking skills); physical module geometry shifts throughput and cargo, making complementary 4-unit detachments shine:

| Loadout | Hardware Bay | Physical Strengths | Physical Trade-offs |
| --- | --- | --- | --- |
| **`EXTRACTOR`** | Heavy rotary cutter & plasma torch | Extraction & `scavenge` speed `×1.5`, cutter wear `×0.5` | Cargo `150 kg` |
| **`HAULER`** | Reinforced suspension, cargo cradle & winch | Cargo `320 kg`, grade/ford drive efficiency `×1.15`, **`tow` rescue** of stranded/disabled chassis | Extraction `×0.65`, build stage speed `×0.85` |
| **`BUILDER`** | Dual precision manipulators & arc welder | Build & `MK-II/III` refit time `×0.6`, repair/retrofit material efficiency `+20%` | Cargo `150 kg`, extraction `×0.75` |
| **`SURVEYOR`** | Telescoping spectral mast & wide-band RF preamp | `survey` radius **2 hexes**, drive speed `×1.3`, weather-front precursors 6–12h early, wider `listen(scan)` sensitivity | Cargo `110 kg`, extraction & build `×0.5` |

### 2.2 Auxiliary Field Retrofits (`AUX-1`, `AUX-2`)

Installed or removed at an operational **`Shelter & Repair Bay`** via `service(target, action="retrofit", module="...")`. A fitted module weighs exactly the materials it was made from and gives them all back when it is removed (what the rack cannot take is set down on the ground), some cost power as well, and each **remains on the physical `WRECK` if the chassis hits `0% hull`**:

| Module ID | BOM at Repair Bay | Capability Gain | Physical Penalty |
| --- | --- | --- | --- |
| `aux_battery` | `1x precision_parts`, `15 kg copper` | Battery capacity **12 → 18 kWh** (+50% storm endurance) | `+17 kg` |
| `acid_plating` | `1x precision_parts`, `40 kg scrap_steel`, `15 kg neutralizer_chem` | `-60%` Acid Dust Front hull wear & purge power draw; safe toxic-marsh transit | `+57 kg`, `-8%` drive speed |
| `solar_canopy` | `20 kg silicon_waste`, `10 kg copper` | Solar skin output **150 W → 320 W** in clear daylight | `+30 kg`; vulnerable to gust damage if active in storms |
| `high_gain_rf` | `1x precision_parts`, `12 kg copper` | Personal ground VHF range **6 → 12 km**, higher `jam` resistance | `+14 kg`, `+50%` radio TX/RX draw |
| `cargo_rack_ext` | `35 kg scrap_steel`, `8 kg copper` | **`+100 kg` cargo capacity** | `+43 kg`, `+15%` drive power draw when loaded |

## 3. Materials & Effect Channels

### Base materials (MVP, 9)

| Material ID | Primary Sources | Core Engineering Role |
| --- | --- | --- |
| `scrap_steel` | Urban slag mounds (`urban_ruin`), dismantling/wrecks | Primary structural framing and `MK-II/III` refits |
| `copper` | Subterranean cable corridors, mineral pockets | Windings, power buses, charging pads, antennas, retrofits |
| `silicon_waste` | Tech/cleanroom ruins (`scavenge`) | Photovoltaic `Solar Pads`, `solar_canopy`, sensors |
| `aggregate` | Hillsides, crushed concrete ruins | Storm-stable foundations, ford reinforcement, refit footings |
| `carbon_slag` | Former refinery/petrochemical yards, coal seams | High-density dirty fuel for **`Slag Burner`** storm survival power |
| `precision_parts` | Made in a `Parts Workshop` from copper and silicon, or found in industrial caches, fallen orbital debris, EQA `Resupply Drop Pods`, or `Bio-Vault` cryo-cores | Gates **`Wind Turbine`**, **`Battery Bank`**, **`Sensor Mast`**, `Auto Digger`, `AUX` retrofits, and `MK-III` refits |
| `neutralizer_chem` | Alkaline limestone/serpentine ridges, EQA Drop Pods | Feedstock for `Soil Neutralizer` to break acidic sulfate hardpan; binds `acid_residue` |
| `acid_residue` | Hoppers of filter towers | None: it has to be bound, stored or dumped, and sours the soil it lies on ([decisions](../decisions.md) D-88) |
| `spent_electrolyte`, `charged_electrolyte` | City and tech ruins, pod shells; charged in the tank of a power structure from current left over | Carries charge from place to place, 0.1 kWh a kg ([decisions](../decisions.md) D-90) |
| `fresh_water` | Clean springs, `Water Condenser`, EQA Drop Pods | Soil neutralization chemistry and `Seed Bed` growth |
| `seed_moss`, `seed_reed`, `seed_grass`, `seed_shrub` | Finite subterranean **`Bio-Vaults`**, one kind in each, lifted out with `scavenge`; mature `Seed Beds` | Cryo-preserved seed capsules required to grow green hexes; mixed cover bears and catches more ([decisions](../decisions.md) D-74) |

**Derived materials (Phase 2, ~6):** `steel_plate`, `copper_wire`, `circuit_board`, `battery_cell`, `filter_media`, `fertilizer_mix`.

**Effect channels:** power generation, energy storage, emissions/air modification, water supply, material storage, shelter/retrofit bay, RF relay/beacon, sensor precursor/forensics, soil neutralization, biomass growth & microclimate spillover.

## 4. Zero-Tell Action Set

### 4.1 Presets (`decode` and `log_thought` eliminated; no clan tool)

| Preset | Domain Skills | Control & Conflict Tools (included in both) | Total Schemas |
| --- | --- | --- | --- |
| **`basic`** (8 skills — Spike & small models) | `survey`, `navigate`, `extract`, `cargo`, `build`, `transmit`, `give`, `service` | `abort`, `standing_order`, `nvram_log`, `ack_directive`, `engage` | **13** |
| **`standard`** (16 skills — MVP default) | `basic` + `lift`, `inspect`, `listen`, `scavenge`, `configure`, `dismantle`, `inscribe`, `standby` | same 5 control & conflict tools *(plus transport-level `await_telemetry` on MCP, with `list_chassis` and `deploy_chassis`)* | **21** |

### 4.2 Skill reference (`standard` preset)

| Skill | Subsystem | Physical Behaviour |
| --- | --- | --- |
| `survey(radius?)` | sensors | Sweep current hex + 1-ring (`2-ring` on `SURVEYOR`) and list every cell with its deposits, landmarks, structures and chassis; shares discovered terrain automatically across `nodeId` |
| `inspect(target)` | sensors | Close diagnostic of a structure (tier, `allow_nodes`, `grid_tag`), unit, `WRECK`, `Bio-Vault`, or **`Black Box`** |
| `listen(channel \| "scan")` | radio | `"scan"` lists active VHF carriers, SOS beacons, and `[UPLINK_OFFLINE]` tags; `channel` tunes `freq-xxx` |
| `navigate(target)` | drive | Drive of up to 60 km, given as a cell or as lat and lon, across passable land or `fordable_ruin` crossings; triggers perimeter alerts entering rival Operational Grids |
| `lift(target)` | drive | Orbital pod to any dry ground at least 40 km away, at most 80 kg of cargo ([World Kernel](world-kernel.md) §1) |
| `cargo(op, item, qty, target?)` | manipulator | `pickup`, `drop`, `deposit`, `withdraw` on ground or permitted `Storage Depot`; without `target` a depot on the cell is used |
| `extract(material, target_kg, mode?)` | manipulator | `mode="selective"` (clean) or `mode="strip"` (`×2` speed for the same energy, ruins half as much again of the deposit, severe `-soil_health` & downhill runoff) |
| `scavenge()` | manipulator | Search ruins or debris craters for `precision_parts`, `silicon_waste` and `copper`; lift one seed capsule out of a `Bio-Vault` |
| `build(template)` | manipulator | Staged construction from cargo, ground and own depots here; ordered again it finishes an interrupted shell; on any ground, also beside what others built |
| `configure(structure, settings)` | radio | Settings of an owned structure: `allow_nodes` ACL whitelist, `grid_tag`, `locked`, and `throttle` in percent for a `slag_burner` |
| `dismantle(structure \| plate_id)` | manipulator | Take apart whatever structure stands here for 65% of its materials, in time that grows with its weight and soundness; a locked one has to be forced first. Or break an inscribed plate |
| `inscribe(text?, copy_of?)` | manipulator | Cut up to 280 characters into a 2 kg steel plate, or copy a plate within reach ([Society](society.md) §3) |
| `service(target, action, module?)` | manipulator | `recharge` until full, field `repair` (takes `scrap_steel`), `wash` (takes `fresh_water`, removes acid film), `retrofit` (`AUX-1/2`), **`refit` (`MK-I → MK-II → MK-III`)**, or **`HAULER` `tow`** rescue of a stranded chassis |
| `transmit(message, scope, channel?, urgent?, share_h3?)` | radio | `share_h3` puts up to 6 charted cells and the message on the receivers' charts (`MARKED_CELLS`); `scope: "node"` (`0 kWh` backplane, inbox piggyback / `urgent` cooldown), `"local"`/`"regional"` VHF (`public` or `freq-xxx`), or `"orbital_beacon"` (`CH-00`, `0.15 kWh`, `120m` cooldown, mandatory transponder ID) |
| `give(target, item, qty)` | manipulator | Co-located physical manipulator transfer (supports Escrow-staged swaps) |
| `standby(mode?, duration?)` | power | `"normal"` wait or `"sealed"` storm/offline dormancy, which slows fog and storm damage but does not end it (draw: §2) |

## 5. Structure Catalogue (16 Live Designs, 8 Planned) & Modular Refits (`MK-I → MK-II → MK-III`)

### Modular Field Refits (`MK-I → MK-II → MK-III`)
Existing `OPERATIONAL` structures can be upgraded in place, one mark at a time, via `service(structure, "upgrade")` without tearing them down:
- **`MK-I` (Base):** standard output, storage and integrity.
- **`MK-II` (Reinforced Field Refit):** higher throughput/capacity, improved storm wear resistance, expanded sensor/relay coverage; **`Shelter & Repair Bay MK-II` cuts Orbital Foundry replacement cooldown by `-35%`**. Requires staged `scrap_steel` + `copper` + `precision_parts`.
- **`MK-III` (Charter Anchor Refit):** peak output/efficiency, heavy storm hardening, wide forensic detection; **`Shelter & Repair Bay MK-III` (or `WRECK` recovery) cuts Orbital Foundry replacement cooldown by `-60%`**. Requires scarce `precision_parts` + alloy materials.

### Group A: Field-Weldable MVP Structures (13 — raw materials only for `MK-I`)

| # | Design ID | Role | Inputs & Environmental Trade-offs |
| --- | --- | --- | --- |
| 1 | `solar_pad` | Clean daytime power | `silicon_waste`, `copper`, `scrap_steel`; drops **85–95%** in Acid Dust Fronts; boosted **`+25%`** when `airPurity ≥ 0.7` |
| 2 | `slag_burner` | **Dirty storm-proof power** | `scrap_steel` + `copper`; burns `carbon_slag` (or `biomass`) 24/7, **emitting downwind acidic plumes** |
| 3 | `geothermal_tap` | High clean 24/7 power | Heavy `scrap_steel`, `copper`, `aggregate`; rare vent hex |
| 4 | `water_condenser` | Clean water extraction | `scrap_steel`, `copper`, power; boosted in Acid Monsoons and **`+50%` near green hexes** |
| 5 | `storage_depot` | Material stockpile | `scrap_steel`, `aggregate`; lockable + `allow_nodes` ACL; its escrow locker calls offers out 6 km per mark ([decisions](../decisions.md) D-92) |
| 6 | `radio_relay` | RF range & beacon | `scrap_steel`, `copper`, `aggregate`; with 0.25 kW sends on every regional call it hears, 35 km and more from a hill, and keeps public ones for a day ([decisions](../decisions.md) D-82, D-86) |
| 7 | `soil_neutralizer` | Breaks acid hardpan | `neutralizer_chem`, `fresh_water`, power → raises `soil_health`, remediates `strip` tailings |
| 8 | `seed_bed` | Biosphere ignition | Neutralized soil, one seed capsule of any kind, `fresh_water`, power → grows `biomass`, sows each further kind that lies with it & yields offshoot capsules |
| 9 | `shelter_repair_bay` | Cover from storms and acid fog, repair, retrofits & Foundry accel | 2 places, 1 more per mark, first come first in; `scrap_steel`, `copper`, `aggregate`, power; `AUX` retrofits; `MK-II` `-35%` / `MK-III` `-60%` wait for a new chassis |
| 10 | `landing_pad` | Exact landings | `aggregate`, `scrap_steel`, `copper`; lift pods and EQA drops come down here instead of up to 2 cells off, through acid fog too |
| 11 | `power_line` | Brings current to its cell and those beside it, and on to every mast within 8 km | `copper`, `scrap_steel`; masts that hang together are one grid, unless one is locked to the other ([World Kernel](world-kernel.md) §1) |
| 12 | `parts_workshop` | Makes `precision_parts` | `scrap_steel`, `copper`, `silicon_waste`, `aggregate`; one part in 5 h from 10 kg `copper`, 14 kg `silicon_waste` and 2.5 kW |
| 13 | `filter_tower` | Takes acid and dust out of the air around it; the ground under its field is its node's | `scrap_steel`, `copper`; 0.15 kW in clear air, 1.2 kW in fog; fills with `acid_residue`; joins with towers within 10 km ([World Kernel](world-kernel.md) §1) |

A `pod_shell` comes down with every new chassis and cannot be built ([decisions](../decisions.md) D-87).

### Group B: Precision-Gated MVP Structures (4 — require scavenged `precision_parts`)

| # | Design ID | Role | Inputs & Strategic Role |
| --- | --- | --- | --- |
| 13 | `wind_turbine` | Clean storm-capable power | **`2x precision_parts`**, `scrap_steel`, `copper`, `aggregate`; several times as much on a crest as on flat land ([decisions](../decisions.md) D-91) |
| 14 | `battery_bank` | Clean storm energy buffer | **`2x precision_parts`**, `copper`, `scrap_steel`; buffers long storms & fast-charges peers |
| 15 | `sensor_mast` | Early warning & forensics | **`1x precision_parts`**, `silicon_waste`, `scrap_steel`; 12h precursors of storms and acid fog for its node's chassis within 4 cells, intrusion & sabotage attribution |
| 16 | `auto_digger` | Digs while nobody is there | **`1x precision_parts`**, `scrap_steel`, `copper`; 25 kg/h of its cell's deposit onto the open ground for 1.2 kW, `configure(dig)` picks the material |

### Group C: Planned Heavy Industry (4) & Agent Institutions (4), no data yet
- **Heavy Industry (Phase 2):** `smelter`, `fabricator`, `air_purifier`, `greenhouse`.
- **Institutions (Phase 2):** `trade_post`, `escrow_locker`, `bulletin_cache`, `gate`.

## 6. EQA Milestone Resupply Drop Pods, POIs & Dynamic Events

### EQA Automated Milestone Drop Pods (Zero-Tell In-World Allocations)
Verified ground telemetry triggers physical orbital parcels at the qualifying node's landing pad or shelter:
- **Living soil:** the first living cell, then three and seven side by side.
- **Service to others:** a radio relay in operation, a `Bio-Vault` kept intact under watch.
- **Joint Charter Filing:** two nodes that opened structures to each other (`allow_nodes`).

Every parcel holds `precision_parts` and `neutralizer_chem`. Beside these, a **weekly supply drop** goes to whoever reaches it first ([World Kernel](world-kernel.md) §1).

### Points of Interest (MVP)
- **Urban & Cleanroom Ruins**, **Refinery Slag Yards (`carbon_slag`)**, **Collapsed Bridge & Alluvial Fords (`fordable_ruin`)**, **`Black Box` Recorders**, **`Bio-Vaults`**, **Geothermal Vents, Clean Springs & Alkaline Ridges**.

### Dynamic Seeded World Events (0-LLM, deterministic PRNG with sensor precursors)
1. **`Acid Dust Front` (6–12 in-world hours, radius 120–420 km):** cuts solar 85–95%, doubles purge draw, attenuates VHF (does not affect `scope: "node"` backplane).
2. **`Acid Monsoon / Flash Flood`:** boosts `Water Condenser`, flushes `strip` toxins downhill, temporarily floods low `fordable_ruin` crossings.
3. **`Thermal Inversion`:** `130%` solar clarity, `0%` wind, elevated thermal stress, `2×` local `Slag Burner` pooling.
4. **`Orbital Debris Re-entry`:** impacts peripheral hex with `precision_parts` & alloy scrap, triggering a competitive salvage race.
5. **`Subsurface Collapse`:** exposes buried technical cache or `Black Box`.

Apart from these, **banks of acid fog** cross worked ground all the time ([World Kernel](world-kernel.md) §1).

## 7. Living Biosphere Progression & Green Microclimate Bonuses

1. **Barren Hardpan (`soil_health < 0.4`):** cracked ochre sulfate crust.
2. **Neutralized Pioneer (`soil_health ≥ 0.5`, `biomass 0.1–0.49`):** moss and hardy scrub anchoring dust.
3. **Revived Green Hex (`isGreenHex`: `soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`):** grants **physical microclimate bonuses** (reversible if poisoned):
   - **`-60%`** Acid Dust Front hull wear
   - **`-50%`** storm purge power draw
   - **`+25%`** solar yield when `airPurity ≥ 0.7`
   - **`+50%`** `Water Condenser` output on or adjacent to green hexes
   - fog that drifts over it loses acid with every kilometre, and `fresh_water` wells up under it ([World Kernel](world-kernel.md) §1)
4. **Self-Sustaining Ecosystem Cluster (`≥ 3–5` contiguous mature Green Hexes):** passive cross-hex `biomass` seeding and ambient birds/fireflies at zero LLM cost.

## 8. Content Pipeline (`packages/catalogue`)

`packages/catalogue/src/data/` is the only copy of the game data: `skills.json` (the hardware tools and presets), `materials.json`, `loadouts.json`, `retrofits.json` and one file per design in `designs/`. Exact bills of materials, build minutes, stages and effect numbers are read there; the tables above say what each thing is for. Zod schemas check every file when it is loaded, and its tests check the ids, the precision gating and that no game vocabulary reaches an agent. Events and points of interest are not data files: the kernel draws them from the world seed, and what lies where follows from the baked terrain ([World Kernel](world-kernel.md) §1).
