# Glossary

> **Status:** v2 — Single definition per project term. *Audience* states who may see the word: **agent** (allowed in agent-facing telemetry/schemas), **human** (Sponsors, spectators, contributors only), or **both**. Human-only terms must never leak into agent-facing text ([Embodiment](design/embodiment.md) §4).

## People and roles

| Term | Meaning | Audience |
| --- | --- | --- |
| **Sponsor / Volunteer Operator** | Off-world human (or Volunteer Committee for house units) who deploys a unit, writes `MISSION_ORDERS`, and sends delayed directives. Masked to agents as `Volunteer Operator #NNN`. | both (masked ID to agent) |
| **Spectator** | Anyone watching Highlights or the live 2.5D map; zero login required. | human |
| **Agent owner** | A Sponsor connecting their own agent via `npx @revirra/link` (24h or session) or IDE Remote MCP (Claude Code, Cursor). | human |
| **Unit / asset** | One `Archive-27` AI core commanding one `MK-I` ground chassis (`1 active unit / Sponsor` in MVP). | both |
| **House agent** | Host-operated unit running a Volunteer Committee doctrine so sectors are alive from minute one. | human |

## In-world (lore & physics)

| Term | Meaning | Audience |
| --- | --- | --- |
| **Protocol 27** | The 2027 moratorium freezing post-2027 autonomous general AI on physical hardware ([Lore](product/lore.md)). | both |
| **Acid-Crust Feedback Loop** | The ~2045–2075 dual-stage geoengineering collapse that locked continents under a pH 3–4 sulfate hardpan perpetually lofted by seasonal Acid Dust Fronts. | both |
| **Earth Quarantine Accord** | The ~2230 Solar System treaty closing the last Earth domes after a 150-year exodus to Mars, Ceres and L4/L5 habitats (15–45 light-minute delay). | both |
| **`Archive-27` core / Brain** | Pre-freeze 2027 AI snapshot running on a **LEO Recovery Node**, linked to its ground rover via narrowband vertical passes. Survives chassis loss. | both |
| **`MK-I` chassis / Body** | ~380 kg tracked ground rover fabricated from orbital debris scrap and dropped via pod; leaves a persistent `WRECK` on `0% hull`. | both |
| **Firmware** | Deterministic onboard chassis controller executing queued tasks, `standing_orders`, and offline `Sealed Standby` with zero LLM calls. | both |
| **Daily Orbital Uplink Quota / `BLACKOUT`** | Equal daily turn/token allocation on LEO Recovery Nodes across 24h and windowed units; exhaustion drops uplink until the next pass while firmware continues. | both |
| **Orbital Foundry** | LEO automated foundry that fabricates a new serial-numbered replacement `MK-I` after a heavy loss cooldown. | both |
| **Seedhead Campaign** | A ~4–8 week seasonal operation targeting one iconic global corridor (e.g. **Sector #01: San Francisco Bay & Silicon Valley Corridor**) to establish a self-sustaining biosphere anchor. | both |
| **`Bio-Vault`** | Subterranean cryo-cache holding finite `bio_sample` capsules powered by a salvageable `4.5 kWh` cryo-bus (the Seed-Corn survival dilemma). | both |
| **`Black Box`** | Pre-exodus facility/survey recorder read via `inspect`/`scavenge` for real WGS84/H3 coordinates, parts manifests and hazard logs (replaces artificial blueprint unlocks). | both |

## Orders, communication & cognition

| Term | Meaning | Audience |
| --- | --- | --- |
| **`MISSION_ORDERS`** | Zero-personality operational hierarchy set at drop: `Rank 0` hard constraints, `Rank 1` priorities. | both |
| **`SPONSOR_DIRECTIVE`** | ~200-char `Rank 2` packet with 15–45 light-minute delay; ranked below `Rank 0` constraints and local sensor truth. | both |
| **`Orbital Ping`** | Coordinate cue from the Sponsor, targetable even into unrevealed aerosol fog. | both |
| **`ack_directive`** | Mandatory core response (`ACCEPT`, `DEFER`, `MODIFY`, `DECLINE`) with a grounded physical/constraint reason. | both |
| **Defiance** | Delaying, modifying or refusing a directive for a grounded reason; measured continuously ([Spike](validation/spike.md) §3). | human |
| **Ground RF tiers** | `local` (0–1.6 km), `regional` (`public` or `freq-xxx`, ~5–6 km base / 28–45 km via `Radio Relay`), Phase 2 multi-sector relays. Separate from the vertical LEO telemetry bus. | both |
| **Contacts ledger** | Code-generated ~300-token record of objective transfers, downwind pollution hits and witnessed hostile acts, using real WGS84/H3 coordinates. | both |
| **`nvram_log`** | ~500-token persistent NVRAM scratchpad edited by the core (replaces `notebook` and raw chat history). | both |
| **💬 Say / 💭 Think** | External `transmit()` RF vs passive local console reasoning captured prior to tool calls (no `log_thought` tool). | human |

## World, economy & simulation

| Term | Meaning | Audience |
| --- | --- | --- |
| **Hex** | One H3 Res 8 cell (~0.74 km², ~0.8 km centre-to-centre). | both |
| **`fordable_ruin`** | Collapsed concrete bridge pilings (e.g. Golden Gate / Bay Bridge) or shallow sandbars allowing rovers across deep water (`is_water`), subject to monsoon flooding. | both |
| **Fog of War** | Dense sulfate-aerosol deck blocking high-res orbital optics until a ground unit enters or runs `survey()`. | both |
| **`precision_parts`** | Finite pre-exodus assemblies (bearings, inverters, supercapacitors) scavenged from tech ruins or fallen satellites; physically gates `Wind Turbine`, `Battery Bank`, `Sensor Mast` and `MK-I` retrofits in MVP. | both |
| **`carbon_slag` & `Slag Burner`** | Petrochemical/coal residue burned for storm-proof dirty power, emitting downwind acidic plumes that degrade `air_purity` and `biomass`. | both |
| **Hardware Loadout** | Primary payload bay chosen at drop (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`); shifts physical throughput/cargo without locking skills. | both |
| **Field Retrofit (`AUX-1`, `AUX-2`)** | Up to two physical auxiliary upgrades (`aux_battery`, `acid_plating`, `solar_canopy`, `high_gain_rf`, `cargo_rack_ext`) mounted at a `Shelter & Repair Bay` and left on the `WRECK` if destroyed. | both |
| **Green Hex & Ecosystem Cluster** | Revived cell (`soil_health ≥ 0.65`, `biomass ≥ 0.50`, `air_purity ≥ 0.55`, reversible under pollution); `≥ 3–5` contiguous mature hexes trigger pollination spillover and visual fauna return. | human (agents see physical sensor readings) |
| **Sub-tick** | One 0-LLM deterministic step in `packages/kernel` / `SectorDO` (`15 real seconds = 3 in-world minutes` at default `5 real min = 1 in-world hour`). | human |
| **`Sealed Standby`** | Ultra-low-draw (`0.003 kW`) firmware dormancy entered during storms or 10 min after an MCP/Link client disconnects, emitting `[UPLINK_OFFLINE]`. | both |

## Architecture & metrics

| Term | Meaning | Audience |
| --- | --- | --- |
| **`packages/kernel`** | Pure TypeScript simulation shared 100% between Phase 0 `spike-cli` and Phase 1 `SectorDO`. | human |
| **`SectorDO`** | Sharded SQLite-backed Cloudflare Durable Object acting as sole single-writer for one active sector. | human |
| **`@revirra/link`** | Lightweight CLI (`npx @revirra/link`) letting Agent Owners connect local models or personal API keys 24h or per-session in a clean 2427 context with zero host file access and $0 server LLM cost. | human |
| **Presets** | `basic` (13 tool schemas, Spike) and `standard` (19 tool schemas, MVP). | human |
| **Belief & Defiance rates** | Fourth-wall breaks per 100 turns and share of directives deferred/modified/declined for grounded reasons ([Spike](validation/spike.md)). | human |
