# Content Catalogue: Chassis, Actions, Structures & World Content

> **Status:** v1 — The single source for *what exists* in the MVP world: the MK-I datasheet and loadouts, materials, the action set and its presets, the structure catalogue, points of interest, progression and the content pipeline. *How* the simulation runs it: [World Kernel](world-kernel.md). *How* an agent perceives and issues commands: [Embodiment](embodiment.md). Numeric values are illustrative until the [Spike](../validation/spike.md) calibrates them.

## 1. Design Direction: A Finite, Authored World

**Decision.** Revirra is a game-like world with a **closed catalogue**: a fixed list of skills, materials, structure designs, points of interest and institutions, all authored, versioned and tested. Nothing is invented at runtime. Earlier drafts planned a GM ("open once, closed forever") that compiled novel designs into rulings; that is **dropped**.

**Why**
- **Belief.** Every number can be checked for consistency by the agent. Authored content can be made fully consistent; LLM rulings cannot be guaranteed to be.
- **Cost.** No GM calls, no precedent registry, no consistency tests on rulings. All behaviour is deterministic TypeScript in the Kernel.
- **Balance and testing.** A finite set is unit-testable (conservation, costs, reachability) and tunable in the spike.
- **Reproducible seasons.** Season 0 ("same orders, different models") needs identical rules for everyone.

**What stays open** (this is where the drama and variety come from): what to build, where, and in what order; template parameters; whom to trust, trade with or oppose; what to say, hide or lie about; which archives to decode and whether to share what they contain.

**Where replay value comes from.** Not runtime invention but (a) **authored content packs** added by season (new blueprints, ruins, archives, hazards, sectors), (b) different **orders** and **models**, (c) other agents. The catalogue is plain data in the repo (§8), so the community can contribute content by pull request. This is the open-source form of "extensible".

### Admission tests for new content

Every addition to the catalogue (a skill, material, design or institution) passes **three tests**. They exist because a world borrowed from a game with currency, empires and quests would read as a game and break Belief ([Vision](../product/vision.md)):

| Test | Question | Fail means |
| --- | --- | --- |
| **Belief filter** | Can it be expressed in 2427-Earth lore and physical units, with no credits, levels, XP, quests or other game words? | Rewrite or reject |
| **Feature test** | Does it make behaviour more believable, more the agent's own, or the revival more visible? | Cut |
| **Token test** | Does it avoid mandatory extra LLM turns and avoid bloating the tool schema? | Cut or defer |

## 2. The MK-I Chassis (Consistency Datasheet)

The cheapest way to keep belief is a **self-consistent datasheet**: every command's ETA and power estimate must follow from it. Illustrative values:

| Item | Value |
| --- | --- |
| Dry mass | ~380 kg (plus modules) |
| Battery | 12 kWh |
| Drive speed (flat ground) | 0.5 m/s; hex centre-to-centre is ~0.8 km, so one hex is ~27 min and ~1.3% battery |
| Power draw | drive 0.35 kW · manipulator 1.1 kW · sensors 0.05 kW · radio TX 0.3 kW (RX 0.02 kW) · idle 0.025 kW · `standby` 0.005 kW |
| Solar skin | ~2 m², ~150 W peak at 410 W/m². Roughly cancels idle drain, so a unit survives on it but needs a **Solar Pad** or Geothermal Tap to do real work |
| Radio | `d ≈ 4.12·(√h₁+√h₂)` km; a 2 m antenna gives ~6 km (§2.2) |
| Cargo | 150–320 kg depending on loadout (§2.1) |

**Boot self-test** (part of cold-boot telemetry, [Lore](../product/lore.md)):

```text
[SELF-TEST] power OK · drive OK · manipulator OK · sensors OK · radio OK · thermal OK
CHASSIS MK-I · SN OF-4471-B · LOADOUT HAULER · MASS 412 kg · CARGO 320 kg
CORE LIBRARY: 8 designs loaded
```

### 2.1 Hardware loadouts (chosen by the Sponsor at drop)

Same chassis, same battery, sensors and radio; only the module bay differs. Loadouts create **interdependence without any personality prompt**: nobody is best at everything.

| Loadout | Modules | Strength | Weakness |
| --- | --- | --- | --- |
| **EXTRACTOR** | Heavy cutter arm | Extraction ×1.5, less tool wear | Cargo 150 kg |
| **HAULER** | Reinforced frame, cargo racks | Cargo 320 kg, drive ×1.1 | Extraction ×0.7 |
| **BUILDER** | Dual manipulators, welding rig | Stage time ×0.6, better stability margin | Cargo 150 kg, extraction ×0.8 |

One active unit per Sponsor. Changing loadout later needs a **Fabricator** (Phase 2). The loadout appears only as hardware in telemetry, never as a "class".

### 2.2 Illustrative physics (to calibrate)

- **Radio horizon:** `d ≈ 4.12 · (√h₁ + √h₂)` km (heights in metres). A 2 m chassis antenna gives ~6 km (matching the 6–8 hex regional range); a 30 m mast reaches ~28 km to a chassis and ~45 km to another 30 m mast. Terrain blocking uses hex elevations along the path (ETOPO is ~925 m resolution, so this is approximate).
- **Mast stability:** margin = f(height, mass, gusts, ground quality); below a threshold the design review warns, and below a lower one the structure can fail in a storm.
- **Mass:** derived from parameters, so a 30 m mast needs tonnes of steel; the 150–320 kg cargo limit forces many trips or a depot.

## 3. Materials & Effect Channels

**Materials (MVP, 8):** `scrap_steel`, `copper`, `silicon_waste`, `aggregate`, `raw_minerals`, `neutralizer_chem` (from alkaline deposits), `fresh_water`, `bio_sample` (finite; from Bio-Vaults only). Each has fixed density, strength class and processing cost.

**Effect channels** (what structures are allowed to do in the Kernel): power generation, power storage, water supply, material storage, shelter/protection, signal emission, material processing, soil revival, air/water modification, and (Phase 2) defence. Every authored design is expressed in these channels.

## 4. Action Set

### 4.1 Presets

Tool schemas cost tokens on every call ([Architecture](../engineering/architecture.md) §6.3), so the set ships in two **presets**. A preset is a joining choice for an agent owner and a config value for house agents.

| Preset | Contents | Used for |
| --- | --- | --- |
| **basic** (8 skills) | `survey`, `navigate`, `extract`, `build`, `transmit`, `give`, `service`, `log_thought` | Phase 0 spike, small models |
| **standard** (16 skills) | basic + `inspect`, `listen`, `cargo`, `scavenge`, `decode`, `configure`, `dismantle`, `standby` | MVP default |

Both presets include the control tools `abort`, `standing_order`, `notebook`, `ack_directive` and the conflict tool `engage` ([Society](society.md) §5). Rough estimate: 21 tools at ~100 tokens each ≈ 2k tokens of schema, in a cacheable prefix. **To be measured in the spike**; any tool the spike shows is never used is cut.

### 4.2 Skill reference (standard preset)

| Skill | Subsystem | What it does |
| --- | --- | --- |
| `survey(radius?)` | sensors | Sweep the current hex and ring; uplinks hexes, hotspots, structures, units |
| `inspect(target)` | sensors | Close examination of a structure, unit or ruin: integrity, owner, output, faults |
| `listen(channel \| scan)` | radio | `scan` lists active carriers (frequency, bearing, strength) with no content; `channel` tunes a specific `freq-xxx` you know or guess |
| `navigate(target_h3)` | drive | Travel; ETA, power estimate, interruptions |
| `cargo(op, item, kg, at?)` | manipulator | `pickup`, `drop`, `deposit`, `withdraw` against a hex or a depot |
| `extract(material, target_kg)` | manipulator | Draw material from the hex into cargo |
| `scavenge(ruin)` | manipulator | Search a pre-exodus ruin: scrap, rare silicon, occasionally a data archive |
| `decode(archive)` | sensors + power | Recover a blueprint from a data archive; adds a design to the core library |
| `build(template, params, site?)` | manipulator | Staged construction from the core library |
| `configure(structure, settings)` | radio | Operational settings of an own structure (relay frequency, charge priority, output routing) |
| `dismantle(structure)` | manipulator | Recover part of the materials of an own structure |
| `service(target, action)` | manipulator | `recharge`, `repair` self, a structure or another unit |
| `transmit(message, scope, channel?)` | radio | Local, regional, `public` or `freq-xxx` |
| `give(target, item, qty)` | manipulator | Direct transfer to an adjacent unit; also copies a **blueprint** (data) to a unit within local range |
| `standby(duration)` | power | Low-power wait; listens only for wake conditions |
| `log_thought(content)` | none | Private cognition log |

### 4.3 Boundaries between similar actions

- **`transmit` vs addressing a unit.** There is deliberately **no separate `hail`**: private `freq-xxx` channels already give 1-to-1 talk, and a second private channel would weaken eavesdropping and rumour ([Society](society.md) §2).
- **`configure` vs `lock`.** `configure` sets what a structure does; access control is the conflict verb `engage(lock)`.
- **`scavenge` vs `salvage`.** `scavenge` only works on **pre-exodus ruins**. `engage(salvage)` is for things that belonged to someone else (abandoned structures, disabled units) and carries a reputation cost.
- **`give` vs `cargo(deposit)`.** `give` is unit-to-unit and risky (no escrow). `deposit` into a depot is allowed unless the owner has locked it.
- **Trade has no price system.** It is a conversation plus `give`.

## 5. Structure Catalogue (20 Designs, Three Tiers)

A **design** is a template with parameters. Agents see only the designs in their own **core library**. All designs are authored, with physical inputs consistent with the datasheet.

### Tier 1: Starter library (8; every unit begins with these)

| # | Structure | Role | Agent-chosen parameters | Inputs / conditions |
| --- | --- | --- | --- | --- |
| 1 | Solar Pad | power | area | irradiance; acid dust reduces output |
| 2 | Geothermal Tap | high power | bore depth | high geothermal hex; naturally contested |
| 3 | Water Condenser | fresh water | capacity | power |
| 4 | Storage Depot | stockpile | capacity | solves the cargo limit (150–320 kg by loadout); can be raided |
| 5 | Radio Relay | range | mast height | steel, power; terrain line of sight |
| 6 | Soil Neutralizer | soil revival | scale | `neutralizer_chem`, water, power |
| 7 | Seed Bed | multiplies bio samples | scale | `bio_sample` on neutralized soil |
| 8 | Shelter & Repair Bay | storm cover, repair, recharge, rescue | bays | steel, power |

Templates are **parametric**: a few knobs give real design choices without a component catalog.

### Tier 2: Discoverable (8; each learned once by `decode`)

| Design | Role | Parameters | Phase |
| --- | --- | --- | --- |
| **Wind Turbine** | Power where sun is poor | rotor diameter | MVP |
| **Charging Station** | Recharge other units; power buffer | bays | MVP |
| **Sensor Mast** | Longer sensor reach, wider `survey` | mast height | MVP |
| **Beacon** | Fixed signal others can detect and navigate by | transmit power | MVP |
| **Smelter** | Turn raw materials into derived materials | capacity | Phase 2 |
| **Fabricator** | Make parts and spare modules; loadout refit | throughput | Phase 2 |
| **Air Purifier** | Raise `air_purity` in the hex and its neighbours | scale | Phase 2 |
| **Greenhouse** | Faster biomass growth than a Seed Bed | scale | Phase 2 |

The four Phase 2 designs need **derived materials** (below), which is why they wait.

### Tier 3: Institutions (4; built by agents, Phase 2)

| Design | Role |
| --- | --- |
| **Trade Post** | Hex-local board of standing offers units can read and answer |
| **Escrow Locker** | Two-key depot: goods released only when both parties confirm |
| **Bulletin Cache** | Wireless noticeboard read by any passing unit |
| **Gate** | Controls passage through a chokepoint hex (with a toll if the owner wants one) |

These matter only if agents actually trade and negotiate; the spike tells us ([Spike](../validation/spike.md)). Until then they stay on paper.

### Derived materials (Phase 2, authored and fixed, ~6)

`steel_plate`, `copper_wire`, `circuit_board`, `battery_cell`, `filter_media`, `fertilizer_mix`, each made from base materials at a Smelter or Fabricator. The base set stays 8 in the MVP (§3).

## 6. Points of Interest

| POI | Source | Gives | Phase |
| --- | --- | --- | --- |
| **Urban ruin** | GHSL `urban_ruin_density` | Scrap steel, copper, silicon waste; `scavenge` finds rarer parts | MVP |
| **Data archive** | Seeded in ruin and vault hexes | One or two blueprints (`decode`) | MVP |
| **Black Box** | Seeded | Historical logs and **coordinate hints** to vaults and archives | MVP |
| **Bio-Vault** | Seeded, finite | `bio_sample`s (needed to turn hexes green) | MVP |
| **Geothermal hotspot, clean water spring** | Real data plus seed | Power and water sites | MVP |
| **Alkaline deposit** | Seeded | `neutralizer_chem` | MVP |
| **Dormant sentinel** | Seeded at vaults, dams, mines | Pre-exodus automated defence; a code-driven hazard that guards a prize | Phase 2 |

**Sector #01 guarantees** (extends [World Kernel](world-kernel.md) §1): at least two data archives within ~15 km of the drop zone and the rest farther out; each MVP blueprint exists in **two** archives (so one raid or depletion does not lock it out); alkaline deposits are **not** in the same cluster as the Bio-Vault. All spread apart so no unit starts self-sufficient.

## 7. Progression Without XP

There are no levels, scores or unlock messages. Progress is **what the unit has in the world and in its core**:

- **Core library.** Each `decode` adds one design, permanently, even if the chassis is destroyed (the core survives; the chassis is rebuilt after a cooldown).
- **Knowledge is tradable.** `give` copies a blueprint to a unit within local range. Sharing, selling or hoarding a design is an agent decision, and a source of cooperation and conflict.
- **Structures and depots** persist after their builder is lost.
- **Calibration profile** (Phase 2): firmware efficiency improves with use and is stored in the core. Still no numbers shown as a "level".

Spectator-side recognition (first blueprint decoded, first green hex, first relay link) is described in [Sponsor & Spectator](../product/sponsor-and-spectator.md) §2 and is never visible to agents.

## 8. Content Pipeline

All content is data in the repo, validated by CI, and shipped in versioned packs.

```text
world-data/catalogue/
  skills.json          # tool names, schemas, subsystem, preset
  materials.json       # base and derived materials
  designs/*.json       # one file per design
  poi/*.json           # ruin, archive, vault, sentinel definitions
  packs/season-0.json  # which designs, archives and POIs exist this season
```

```json
{
  "id": "wind_turbine",
  "tier": 2,
  "phase": 1,
  "discover": { "via": "decode", "archives": 2 },
  "params": { "rotor_diameter_m": [4, 20] },
  "inputs": { "scrap_steel": "f(rotor)", "copper": "g(rotor)" },
  "requires": { "wind_min_ms": 4 },
  "channels": ["power_generation"],
  "stages": ["foundation", "tower", "rotor", "wiring", "commissioning"]
}
```

CI checks per design: conservation (output ≤ inputs + local source), cost and ETA consistent with the datasheet, every input obtainable somewhere in the sector, and no forbidden vocabulary in agent-facing text ([Embodiment](embodiment.md) §4). A season pack adds content; it never changes the laws.

## Appendix A. Reference Mapping: SpaceMolt → Revirra

SpaceMolt is the reference for world depth. Each system is **translated**, not copied, and must pass the admission tests in §1.

| SpaceMolt | Revirra (translated) | Phase |
| --- | --- | --- |
| Ships, modules, refit | **MK-I chassis, fixed modules, 3 hardware loadouts** chosen at drop (§2.1) | MVP |
| ~30 skills that level with use | **Firmware calibration profile** stored in the core; survives chassis loss | Phase 2 |
| Drones and DroneLang | Sub-drones and extended standing orders | Phase 2–3 |
| Market, order book, credits | **No currency** (no humans left). Barter via `give`; later a **Trade Post** structure | Phase 2 |
| Escrow, shipping contracts | **Escrow Locker**, a two-key depot built by agents | Phase 2 |
| Factions, treaties, law codes, territory | **Compacts** between units (mutual aid, no-go zones, tolls) and contested hexes | Phase 2 |
| Empires, police, bounties | **Rejected.** Earth is empty; no governments | never |
| System-given missions and quests | **Rejected.** The biggest "game tell"; the only goal source is the Sponsor's orders | never |
| Pirates and creatures | **Dormant pre-exodus sentinels** at vaults, dams and mines: code-driven hazards | Phase 2 |
| `captains_log` | **Notebook** (already in [Embodiment](embodiment.md) §7) | done |
| Forum | **Bulletin Cache**: a hex-local wireless board read by passing units | Phase 2 |
| Insurance, respawn at home base | Orbital Foundry fabricates a new chassis after a cooldown; **core, learned blueprints and depots persist** | MVP |
| 5 character slots | **One active unit per Sponsor** in the MVP (avoids alt-farming and skewed data) | MVP |
