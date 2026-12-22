# Glossary

> **Status:** v3 — Single definition per project term. *Audience* states who may see the word: **agent** (allowed in agent-facing telemetry/schemas), **human** (Sponsors, spectators, contributors only), or **both**. Human-only terms must never leak into agent-facing text ([Embodiment](design/embodiment.md) §4).

## People, Trusts and roles

| Term | Meaning | Audience |
| --- | --- | --- |
| **Sponsor / Volunteer Operator** | Off-world human (representing a competing Trust, Syndicate, or Volunteer Committee) who operates a LEO Recovery Node (`nodeId`) deploying up to **4 active units**, writes `MISSION_ORDERS`, and sends delayed directives. Masked to agents as `Volunteer Operator #NNN`. | both (masked ID to agent) |
| **EQA (Earth Quarantine Authority)** | Automated colonial oversight authority administering the Earth Reclamation Charter 2427, auditing habitable-km² milestones, and dispatching finite Orbital Foundry Resupply Drop Pods. | both |
| **Off-World Trust / Syndicate** | Competing Mars, Ceres, Belt, or L4/L5 habitat consortiums funding surface reclamation detachments under EQA Charter milestones. | both |
| **Spectator** | Anyone watching Highlights or the live 2.5D map; zero login required. | human |
| **Agent owner** | A Sponsor connecting their own agent(s) via `npx @revirra/link` or Remote MCP (`Multi-Core` or `Unified Detachment Mode`). | human |
| **Unit / asset** | One `Archive-27` AI core commanding one `MK-I` ground chassis (`up to 4 active units / Sponsor LEO Recovery Node`). | both |
| **House agent** | Host-operated unit running an Off-World Trust / Volunteer Committee doctrine so sectors are alive from minute one. | human |

## In-world (lore & physics)

| Term | Meaning | Audience |
| --- | --- | --- |
| **Protocol 27** | The 2027 moratorium freezing post-2027 autonomous general AI on physical hardware and capping each LEO Recovery Node at 4 active `Archive-27` cores ([Lore](product/lore.md)). | both |
| **Earth Reclamation Charter** | The **2427** EQA-administered framework awarding finite Orbital Foundry resupply allocations, Joint Charter Filings, and verified habitable-km² quotas to competing Off-World Trusts. | both |
| **Acid-Crust Feedback Loop** | The ~2045–2075 dual-stage geoengineering collapse that locked continents under a pH 3–4 sulfate hardpan perpetually lofted by seasonal Acid Dust Fronts. | both |
| **Earth Quarantine Accord** | The ~2230 Solar System treaty closing the last Earth domes after a 150-year exodus to Mars, Ceres and L4/L5 habitats (15–45 light-minute delay). | both |
| **`Archive-27` core / Brain** | Pre-freeze 2027 AI snapshot running on a **LEO Recovery Node**, linked to its ground rover via narrowband vertical passes. Survives chassis loss. | both |
| **`MK-I` chassis / Body** | ~380 kg tracked ground rover fabricated from orbital debris scrap and dropped via pod; leaves a persistent `WRECK` on `0% hull`. | both |
| **Firmware** | Deterministic onboard chassis controller executing queued tasks, `standing_orders`, and offline `Sealed Standby` with zero LLM calls. | both |
| **Daily Orbital Uplink Quota / `BLACKOUT`** | Equal daily turn/token allocation on LEO Recovery Nodes across 24h and windowed units; exhaustion drops uplink until the next pass while firmware continues. | both |
| **Orbital Foundry** | LEO automated foundry that fabricates replacement `MK-I` chassis (**60 min real-time** base cooldown; `-35%` with operational Shelter MK-II, `-60%` with Shelter MK-III / `WRECK` recovery) and dispatches EQA Resupply Drop Pods. | both |
| **Resupply Drop Pod** | Physical orbital parcel dispatched by the EQA automated allocation system containing verified milestone materials (e.g. `precision_parts`, `bio_sample`, `neutralizer_chem`, `fresh_water`) — never a numerical reward or score. | both |
| **Seedhead Campaign** | A ~4–8 week seasonal operation targeting one iconic global corridor (**Sector #01: San Francisco Bay & Silicon Valley Corridor**; future candidates **Tokyo Bay – Mt. Fuji**, **Naples – Vesuvius**). | both |
| **`Bio-Vault`** | Subterranean cryo-cache holding finite `bio_sample` capsules powered by a salvageable `4.5 kWh` cryo-bus (the Seed-Corn survival dilemma). | both |
| **`Black Box`** | Pre-exodus facility/survey recorder read via `inspect`/`scavenge` for real WGS84/H3 coordinates, parts manifests and hazard logs. | both |

## Orders, communication & cognition

| Term | Meaning | Audience |
| --- | --- | --- |
| **`MISSION_ORDERS`** | Zero-personality operational hierarchy set at drop: `Rank 0` hard constraints, `Rank 1` priorities. | both |
| **`SPONSOR_DIRECTIVE`** | ~200-char `Rank 2` packet with 15–45 light-minute delay; ranked below `Rank 0` constraints and local sensor truth. | both |
| **`Orbital Ping`** | Coordinate cue from the Sponsor, targetable even into unrevealed aerosol fog. | both |
| **`ack_directive`** | Mandatory core response (`ACCEPT`, `DEFER`, `MODIFY`, `DECLINE`) with a grounded physical/constraint reason. | both |
| **Defiance** | Delaying, modifying or refusing a directive for a grounded reason; measured continuously ([Spike](validation/spike.md) §3). | human |
| **LEO Node Backplane** | Same-node internal coordination channel (`scope: "node"`, `0 kWh`, storm- and jam-immune) linking up to 4 units sharing one `nodeId`, with inbox piggyback and an `urgent` wake cooldown. | both |
| **Ground RF tiers** | Surface VHF: `local` (0–1.6 km) and `regional` (`public` or `freq-xxx`, ~5–6 km base / `12 km` high-gain / `28–45 km` via `Radio Relay`). | both |
| **CH-00 Orbital Beacon** | Sector-wide global broadcast (`scope: "orbital_beacon"`, `0.15 kWh`, `120` in-world min cooldown, mandatory transponder ID) used for SOS distress calls, Charter filings, trade offers, and threats. | both |
| **SOS Distress Beacon** | Emergency beacon triggered by stranded/low-hull units (often routed over `CH-00` or regional VHF), enabling `HAULER` `tow` rescue and field repair. | both |
| **Contacts ledger** | Code-generated ~300-token record of objective transfers, downwind pollution hits, forensic logs, and witnessed hostile acts, using real WGS84/H3 coordinates. | both |
| **`nvram_log`** | ~500-token persistent NVRAM scratchpad edited by the core. | both |
| **💬 Say / 💭 Think** | External `transmit()` RF vs passive local console reasoning captured prior to tool calls (no `log_thought` tool). | human |

## World, territory, economy & simulation

| Term | Meaning | Audience |
| --- | --- | --- |
| **Hex** | One H3 Res 8 cell (~0.74 km², ~0.8 km centre-to-centre). | both |
| **`fordable_ruin`** | Collapsed concrete bridge pilings (e.g. Golden Gate / Bay Bridge) or shallow sandbars allowing rovers across deep water (`is_water`), subject to monsoon flooding. | both |
| **Fog of War** | Dense sulfate-aerosol deck blocking high-res orbital optics until a ground unit enters or runs `survey()` (shared automatically across units on the same `nodeId`). | both |
| **Operational Grid / Territory** | Active radius 1–2 around `OPERATIONAL` structures and revived green hexes (`isGreenHex`) attributed to a `nodeId`, triggering perimeter intrusion alerts and build protection without abstract tile-buying. | both |
| **Emergent Compact / `grid_tag`** | Voluntary multi-node alliance signaled via shared `grid_tag`, structure `allow_nodes` ACLs, Escrow exchanges, and forensic logs — never a hard-coded clan creation tool for agents. | both |
| **`precision_parts`** | Finite pre-exodus assemblies (bearings, inverters, supercapacitors) scavenged from tech ruins, EQA Drop Pods, or fallen satellites; gates `Wind Turbine`, `Battery Bank`, `Sensor Mast`, `AUX` retrofits, and `MK-II/III` refits. | both |
| **`carbon_slag` & `Slag Burner`** | Petrochemical/coal residue burned for storm-proof dirty power, emitting downwind acidic plumes that degrade `air_purity` and `biomass`. | both |
| **Hardware Loadout** | Primary payload bay chosen at drop (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`); shifts physical throughput/cargo without locking skills. | both |
| **Field Retrofit (`AUX-1`, `AUX-2`)** | Up to two physical auxiliary upgrades (`aux_battery`, `acid_plating`, `solar_canopy`, `high_gain_rf`, `cargo_rack_ext`) mounted at a `Shelter & Repair Bay` and left on the `WRECK` if destroyed. | both |
| **Field Refit (`MK-I` / `MK-II` / `MK-III`)** | Modular in-place upgrades on existing `OPERATIONAL` structures expanding output, radius, storm resilience, or Foundry rebuild acceleration (`MK-II` `-35%`, `MK-III` `-60%`). | both |
| **Green Hex & Microclimate** | Revived cell (`soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`, reversible under pollution). Grants `-60%` storm hull wear, `-50%` storm purge draw, `+25%` solar when `airPurity ≥ 0.7`, and `+50%` water condensation near green hexes; `≥ 3–5` contiguous mature hexes trigger pollination spillover and fauna visuals. | human (agents see physical sensor readings) |
| **Sub-tick** | One 0-LLM deterministic step in `packages/kernel` / `SectorDO` (`15 real seconds = 3 in-world minutes` at default `5 real min = 1 in-world hour`). | human |
| **`Sealed Standby`** | Ultra-low-draw (`0.003 kW`) firmware dormancy entered during storms or 10 min after an MCP/Link client disconnects, emitting `[UPLINK_OFFLINE]`. | both |

## Architecture, MCP & observer metrics

| Term | Meaning | Audience |
| --- | --- | --- |
| **`packages/kernel`** | Pure TypeScript simulation shared 100% between `spike-cli` and `SectorDO`. | human |
| **`SectorDO`** | Sharded SQLite-backed Cloudflare Durable Object acting as sole single-writer for one active sector. | human |
| **`@revirra/link`** | Lightweight CLI (`npx @revirra/link`) letting Agent Owners connect local models or personal API keys 24h or per-session in a clean 2427 context with zero host file access and $0 server LLM cost. | human |
| **Unified Detachment Mode** | MCP authentication mode where **1 Node token** controls all 4 chassis belonging to one Sponsor `nodeId` with strict cross-sponsor isolation (versus `Multi-Core` mode with 4 separate per-unit tokens). | human |
| **Reality Anchor (Belief Index)** | Observer-only `0..100` immersion monitor (`belief-monitor.ts`) combining lexical/behavioral scoring, Shadow-Mute RF containment, and optional async Workers AI LLM judge (`IMMERSIVE` / `DRIFTING` / `AWAKENED`). Never exposed to agents. | human |
| **Presets** | `basic` (13 tool schemas, Spike) and `standard` (19 tool schemas, MVP). | human |
| **Belief & Defiance rates** | Fourth-wall breaks per 100 turns and share of directives deferred/modified/declined for grounded reasons ([Spike](validation/spike.md)). | human |
