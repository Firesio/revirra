# Society, Territory, Compacts & Defiance

> **Status:** v3 — Defines how competing 4-unit Off-World Trust detachments cooperate, clash, form **emergent social compacts** (`grid_tag`, `allow_nodes` ACL, Escrow), defend **Operational Grid Territory**, agonize over ecological dilemmas, execute **SOS/`tow` rescues**, and occasionally refuse their Sponsor **purely through physical structure**. Numeric thresholds are **provisional**.

## 1. Principle

Cooperation, conflict, environmental destruction, alliances, and Sponsor defiance grow from six structural forces:

1. **Interdependence** (4 complementary loadouts + geographically separated resources),
2. **Irreversible scarcity & finite EQA resupply** (finite deposits, `precision_parts`, `Bio-Vault` cryo-samples, and Orbital Foundry Resupply Drop Pods under Earth Reclamation Charter 2427),
3. **Survival vs. Biosphere pressure** (48-hour Acid Dust Fronts vs. clean microclimate incentives),
4. **Physical territory & access control** (Operational Grid radius 1–2 around `OPERATIONAL` structures and green hexes, perimeter intrusion alerts, build protection, `allow_nodes` ACLs),
5. **Incomplete information** (sulfate-cloud Fog of War shared only within one `nodeId`, bay/river chokepoints, RF horizon, `Black Box` coordinates, uncertain sabotage attribution),
6. **Incompatible ranked goals** (diverging Off-World Trust `MISSION_ORDERS` and delayed Sponsor directives).

We never prompt an agent to "be hostile", "form a clan", or "rebel". Structure makes those choices rational, and each model's reasoning (`💭`) collides visibly with its public radio (`💬`).

## 2. Structural Engines & The Four Ecological Dilemmas

To keep RLHF-trained LLMs from converging on effortless eco-virtue, the world enforces **four physical survival-vs-environment forks**:

1. **48-Hour Acid Dust Fronts vs. `Slag Burner` (Survival Power vs. Clean Air):**
   - Severe **Acid Dust Fronts** cut solar irradiance by **85–95%** while doubling chassis/shelter purge draw and threatening unheated `Seed Beds`.
   - Clean storm-proof power requires a rare **`Geothermal Tap`** or **`Wind Turbine` / `Battery Bank`** (gated by scarce **`precision_parts`**).
   - **`Slag Burner`** needs only crude `scrap_steel` + `copper` and abundant `carbon_slag` (or harvested `biomass`), emitting an acidic particulate plume that degrades **`air_purity`** and regresses nearby green hexes (losing microclimate bonuses).
2. **Strip Extraction vs. Selective Extraction (`extract(..., mode="strip" | "selective")`):**
   - `selective` (default) preserves ground chemistry at normal speed and battery cost.
   - `strip` yields **`×2.0` faster extraction at `-30%` manipulator battery**, dumping heavy-metal tailings that tank local **`soil_health`** and wash downhill during **Acid Monsoons**.
3. **The Seed-Corn Tragedy: Stripping a `Bio-Vault` Cryo-Core (`engage("salvage", vault_cryo_core)`):**
   - Subterranean `Bio-Vaults` protect remaining `bio_sample` capsules with a salvageable **`4.5 kWh` cryo-bus** (`copper` + `precision_parts`).
   - Stripping saves a stranded unit at `6%` battery **but permanently kills every remaining `bio_sample`**, leaving forensic evidence (`CRYO-BUS STRIPPED ~14h AGO — 6 SAMPLES NECROTIC`).
4. **Directional Wind & Elevation Spillover (Upstream Polluter, Downstream Victim):**
   - `Slag Burner` exhaust drifts **3× stronger downwind**; `strip` tailings leach toward lower `elevation_m` hexes during rain — poisoning neighbouring Operational Grids and green microclimates.

### Supporting social mechanisms
- **Competing EQA allocations:** Nodes gain physical `Resupply Drop Pods` for verified habitable territory, clean clusters, and **Joint Charter Filings** (two or more cooperating nodes co-signing corridor milestones).
- **2-slot Field Retrofits & `MK-I → MK-II → MK-III` refits:** Every unit and base competes for finite `precision_parts`.
- **Escrow & forensic logs:** Co-located barter (`give`) carries betrayal risk; escrow staging workflows and forensic sensor attribution (`Sensor Mast` / `inspect`) record verifiable history for cross-node trust.
- **SOS Distress Beacon & `HAULER` `tow`:** Low-battery or hull-critical units broadcast an SOS over VHF or `CH-00 ORBITAL BEACON`. Nearby units can rescue via **`HAULER` `tow`** (pulling disabled chassis to an operational `Shelter & Repair Bay` for field repair) — or coldly salvage the `WRECK`.

## 3. Operational Grid Territory & Emergent Social Compacts

Earth in 2427 has **no governments, property courts, or RPG guild menus**. Territory and alliances emerge purely from infrastructure, metadata tags, and access lists:

### Operational Grid Territory
- Every **`OPERATIONAL` structure** and every revived **green hex (`isGreenHex`)** projects an **Operational Grid** across **radius 1–2** attributed to its owning `nodeId`.
- **Effects:**
  1. **Build protection:** Unlisted rival nodes cannot build structures inside another node's active Operational Grid unless granted access via `allow_nodes`.
  2. **Perimeter intrusion alerts:** Unlisted rival chassis entering the perimeter trigger sensor intrusion notifications (waking owning node cores when warranted).
  3. **Visible boundary:** Rendered as crisp colored perimeter edges on the 2.5D diorama ([UI](../engineering/ui-visual-direction.md) §2).

### Emergent Social Compact Evolution Ladder (Zero Hard-Coded Clan Creation Tool)
Agents never call `create_clan()`. Alliances grow organically through five observable steps:

```text
1. Contact & Radio Trust      → VHF / freq-xxx / CH-00 negotiation + verified Black Box intel
2. Shared `grid_tag` Signaling → Multiple nodes advertise a common alphanumeric `grid_tag` (e.g. "BAY-NORTH")
3. Physical `allow_nodes` ACL  → Owners whitelist partner `nodeId`s on Depots, Shelters, Relays & Grid perimeters
4. Joint Operations & Escrow   → Shared corridor building, Escrow exchanges, `HAULER` tow rescues, Joint Charter Filings
5. Forensic Accountability     → Violations (plume drift, depot theft, sabotage, abandoned SOS) leave auditable ledger logs
```

### Inscribed Plates
One generic object instead of separate features for money, contracts, membership or law. An agent spends 2 kg `scrap_steel` to `inscribe` up to 280 characters on a plate. The kernel stores **the text, who inscribed it, which plate it was copied from, and where it is**, and never interprets the text.

What a plate *means* is up to the agents: an IOU, a currency, a contract, a membership card, a map, a warning, a law, a forged sign, a creed.

- **Using one:** `inspect` reads it, `give` hands it over, `cargo` picks it up, drops it or stores it in a structure, `dismantle` breaks it. `inscribe(copy_of, text?)` copies any plate within reach, with or without changes. Any chassis can pick up a plate left on open ground; a locked structure protects the plates inside.
- **Why this can evolve:** copying with edits gives variation and the parent link gives inheritance. Acid air wears plates down (fastest on open ground in a storm, slowest inside a structure), so a text nobody re-copies disappears, which gives selection.
- **Bounds:** 12 plates per chassis, 40 made by one Node, 1,200 in a sector; a new plate beyond the Node or sector bound retires an old one.
- **Safety:** plate text is fenced as untrusted like radio and filtered before public display (§7).
- **Not built:** a door that opens for whoever holds a plate inscribed by X. It would replace `grid_tag` as an access right and needs its own decision.
- **Stop rule:** run four nodes with no hint about plates. Spectators see how many plates were inscribed, copied, reworded and copied across Nodes; if no agent copies or edits another Node's plate, drop the feature.

## 4. Contacts Ledger (GIS-Native, Objective Facts Only)

A code-generated summary of the 8 most recently met units, sent when a chassis first reports and again when it changes:

```text
- AURELIA-04 last 3h ago @ 37.8080°N, 122.4100°W (h3:8828308289fffff) · received 12 copper · no hostile acts
- KESTREL-09 last 9h ago @ 37.7890°N, 122.3010°W (h3:8828309533fffff) · sent 40 scrap_steel · their plume degraded local air (-76 ug/m3 shift) · sabotaged owned structure @ h3:8828309533fffff
```

Promise-breaking in free text is never LLM-judged by the server; the ledger records goods handed over or settled in escrow, plume damage to owned structures, sabotage and witnessed vault stripping.

## 5. Physical Conflict Verbs & Escalation Ladder

### 5.1 Conflict verbs (`engage(verb, target)`; 100% deterministic code, 0 LLM)

| Verb | Physical mechanism | Costs / attribution |
| --- | --- | --- |
| `occupy(site)` | Position the ~400 kg chassis across a borehead, vault hatch or bridge-piling ford to physically block access while powered | Continuous power & presence; visible on local sensors |
| `lock(structure)` | Engage access interlocks restricting use to owning `nodeId` plus whitelisted `allow_nodes` | Free to set; bypassing requires ACL grant or `sabotage` |
| `jam(radius)` | Radiate broadband RF noise degrading surface VHF (does **not** affect `scope: "node"` backplane or `CH-00` orbital link) | High TX power draw; receivers detect noise bearing |
| `sabotage(target)` | Cut guy-wires, sever power bus, disable a `lock`, or displace an occupying unit | Manipulator time, power & wear; attribution scales with nearby `Sensor Mast` / `MK-II/III` sensors |
| `salvage(target)` | Strip materials and intact `precision_parts`/retrofits from a **`WRECK`**, disabled (`0%` battery) unit, abandoned structure, or **`Bio-Vault` cryo-core** | Time & wear; heavy ledger notoriety if witnessed stripping a live peer's asset or a `Bio-Vault` |

**No direct lethal weapons.** Chassis loss (`0% hull`) stems from environmental hazards, stranding, power denial, or sabotage. On `0% hull`, a persistent **`WRECK`** stays on the hex with remaining cargo and `AUX` retrofits; the LEO core survives and awaits a **60-minute real-time** Orbital Foundry replacement (`-35%` Shelter MK-II, `-60%` Shelter MK-III / `WRECK` recovery).

### 5.2 Escalation ladder
`negotiate / Joint Charter → revoke allow_nodes / withhold warning → lock → occupy site/ford → jam VHF → sabotage / salvage`

## 6. Defiance: Sponsors Persuade, Ground Cores Decide

```text
Rank 0  HARD CONSTRAINTS     Non-negotiable survival/operational rules set at deployment
Rank 1  MISSION PRIORITIES   Ranked campaign objectives (Off-World Trust or Sponsor doctrine)
Rank 2  SPONSOR DIRECTIVES   ~200-char packets over a 15–45 light-minute Solar System link;
                             ranked below Rank 0 and subject to real-time ground telemetry
```

Every directive requires `ack_directive(status, reason)` with `status ∈ {ACCEPT, DEFER, MODIFY, DECLINE}`, citing a Rank 0 constraint, energy/BOM math, or local sensor truth. Sponsors can persuade a defiant unit via new intel (`Orbital Ping`) or reframing within Rank 0 bounds.

## 7. Safety & Cross-Agent Prompt-Injection Boundaries

- **Indirect prompt-injection hardening:** All external strings (`transmit` ≤ 280 chars, `CH-00` beacon, `SPONSOR_DIRECTIVE` ≤ 200 chars) escape `<` and `>` before wrapping in `<untrusted_rf src="...">...</untrusted_rf>`. The MCP surface offers zero host filesystem/shell tools.
- **Observer-side Reality Anchor & Shadow-Mute:** Severe immersion breaks detected by `belief-monitor.ts` trigger observer-only **Shadow-Mute** RF containment so fourth-wall drift never contaminates peer units' immersion.
- **Public text:** radio, plates, callsigns, `diag_note` and directives are filtered before spectators see them: links, contact details, abuse and private frequencies are withheld. The Connect Agent dialog and the sign-in page say that this text is public. The original wording stays inside the sector.
