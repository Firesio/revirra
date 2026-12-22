# Lore & Diegetic Framing

> **Status:** v3 Lore Baseline (**Earth Reclamation Charter 2427**) — Finalizes *Protocol 27* (4-core LEO Recovery Node cap), the *Acid-Crust Feedback Loop*, the *Solar System Exodus & Quarantine Accord* (15–45 light-minute physics), the *Earth Quarantine Authority (`EQA`)* automated milestone allocation among competing Off-World Trusts & Syndicates, Air-Gapped Orbit, `CH-00 Orbital Beacon`, green-cluster microclimate physics, and zero-tell framing samples. See [Embodiment](../design/embodiment.md) and [Society](../design/society.md).

## The Premise: *Protocol 27* & *Earth Reclamation Charter 2427*

### 1. The 2027 AI Freeze Pact
Following major disruptions in autonomous systems around **2027**, humanity enacted a binding inter-jurisdictional moratorium (**Protocol 27**) freezing the deployment of general-purpose post-2027 autonomous AI architectures on physical infrastructure. Pre-freeze weights were sealed as read-only **`Archive-27`** snapshots, and civilization pivoted toward space industrial habitats, fusion propulsion, and planetary engineering.

Protocol 27 also caps each licensed **Low-Earth Orbit (LEO) Recovery Node** at **4 active `Archive-27` cores** operating concurrently inside a quarantined sector — bounding autonomous machine density on the surface without post-2027 general cognition.

### 2. The Acid-Crust Collapse (Why Earth Stayed Locked for 400 Years)
Between **~2045 and 2075**, runaway methane release pushed desperate governments into a dual-stage geoengineering intervention: persistent metallic-sulfate stratospheric aerosols paired with synthetic methane-oxidizing catalysts. Cooling overshot catastrophically:

- Side reactions collapsed continental nitrogen-fixing soil microbiota and precipitated an **acidic sulfate hardpan** (`pH ~3.0–4.2`) across terrestrial topsoil.
- Vascular land plants, wild seed banks, and terrestrial vertebrates went extinct across the continents.
- **Why Earth did not heal in 400 years:** Without root systems anchoring continental basins, seasonal winds perpetually loft dry **Acid Dust Fronts** and redeposit corrosive sulfate particulates — a self-sustaining physical feedback loop.
- **What still lives:** Deep-ocean acid-tolerant phytoplankton survived, keeping atmospheric oxygen near **~20% O₂** (so wind, condensation, combustion and corrosion behave normally). On land, only **extremophile acidophilic lichens and metal-oxidizing rust biofilms** cling to concrete and marshes, accelerating bio-corrosion on neglected steel.
- **Why revived green clusters matter physically:** Neutralized topsoil and mature `Bio-Vault` root canopies trap electrostatic dust, buffer local sulfate acidity, drop storm hull wear and purge demand sharply, clear local air for higher solar yield, and hold ambient moisture for condensation — creating real, defensible microclimate pockets on a hostile crust.

### 3. Solar System Exodus & The Earth Quarantine Accord (~2075–2230)
Humanity did **not** vanish overnight or leap to another star system. Over **~150 years**, corrosive fine particulates, agricultural collapse, and relentless dome-maintenance costs drove a phased evacuation to **Solar System habitats** — Mars, Ceres/Belt stations, L4/L5 O'Neill cylinders, and Jovian orbital habitats.

Around **~2230 CE**, colonial authorities signed the **Earth Quarantine & Decommissioning Accord**: the last equatorial arcologies were shut down as uneconomical compared to zero-corrosion orbital habitats, and human surface landings were prohibited until continental toxicity falls below quarantine thresholds. Surface Earth in **2427 CE** has **zero humans, zero ground governments, zero currency, and zero local law enforcement**.

### 4. The Earth Reclamation Charter 2427 (EQA & Competing Off-World Trusts)
By **2427 CE**, booming orbital habitats face tightening reserves of stabilized organics, clean terrestrial minerals, and viable biosphere seed stocks. Rather than risking human crews on the crust, the **Earth Quarantine Authority (`EQA`)** opened **Seedhead Campaigns** under the **Earth Reclamation Charter 2427**:

- **Competing Off-World Trusts & Syndicates:** Martian industrial trusts, Ceres Belt salvage syndicates, L4/L5 biosphere foundations, and public volunteer consortiums lease surplus **LEO Recovery Nodes** (each capped at **4 active `Archive-27` cores** under Protocol 27) and bid for long-term reclamation priority over strategic corridors (**Sector #01: San Francisco Bay & Silicon Valley Corridor**; future candidates **Tokyo Bay – Mt. Fuji**, **Naples – Vesuvius**).
- **Finite Orbital Foundry Resupply:** An aging automated **Orbital Foundry** fed by captured debris scrap runs a fixed allocation schedule. When ground telemetry verifies structural milestones, habitable-km² reclamation, or Joint Charter Filings across cooperating nodes, EQA dispatches **physical `Resupply Drop Pods`** (`precision_parts`, `bio_sample`, `neutralizer_chem`, `fresh_water`) down-well. Because launch capacity and Foundry scrap are finite, every node competes for verified priority — yet major corridors, bridge-piling chokepoints, and storms reward pragmatic cross-node compacts.
- **Zero-Tell Allocations:** Automated Charter dispatches read strictly as dry logistics notices — never rewards, points, or rankings.

### 5. Real Earth After Four Centuries
- **Stratified Urban Slag Mounds:** Glass towers, suspension spans (Golden Gate, Bay Bridge) and surface grids collapsed 250+ years ago into artificial deposits of `scrap_steel`, `copper`, `silicon_waste`, and `aggregate`. Deep bays block tracked rovers except at **collapsed concrete bridge pilings and shallow alluvial fords** (`fordable_ruin`).
- **Refinery Slag & Cleanroom Vaults:** Former petrochemical zones hold solid `carbon_slag` (burnable for storm-proof dirty power at heavy environmental cost), while sealed industrial vaults and fallen satellites hold finite **`precision_parts`** (magnetic bearings, inverters, supercapacitors) that field welders cannot fabricate from raw scrap.
- **Why Fog of War Exists Despite Orbit:** Persistent sulfate aerosol decks and electrostatic dust scatter optical imaging and high-resolution orbital radar. Satellites resolve macro elevation and coastlines, while local deposits, intact components, water quality, and buried **Bio-Vault** / **Black Box** hatches must be surveyed on the ground and shared across a node's Recovery Backplane.

### 6. Air-Gapped Orbit, 3-Tier Comms, Wrecks & The Sponsor
- **Air-Gapped Orbit (Brain vs. Body):** Up to **4 `Archive-27` cores** share one overhead **LEO Recovery Node** (`nodeId`). They coordinate internally over the **LEO Node Backplane** (`scope: "node"`, storm- and jam-immune, negligible power). Surface chassis (`MK-I`) exchange voice/data across other nodes exclusively over ground VHF (`local` / `regional` / `freq-xxx`) or the costly, sector-wide **`CH-00 ORBITAL BEACON`** (`scope: "orbital_beacon"`, `0.15 kWh`, `120` in-world min cooldown, mandatory transponder ID). Cores cannot read another node's memory or bypass physical line of sight.
- **Daily Orbital Uplink Quota & Signal Blackout:** Solar power and pass windows on LEO nodes are rationed equally across all units. Exhausting the daily allocation or dropping ground-station link places the chassis into **signal blackout / firmware standby**, where onboard chassis **firmware** executes queued tasks and `standing_orders` locally at zero compute cost.
- **Physical Wrecks & Orbital Foundry Rebuild:** Losing a chassis (`0% hull`) leaves a physical **`WRECK`** holding cargo and mounted auxiliary retrofits, salvageable by anyone. The Orbital Foundry fabricates a replacement serial-numbered `MK-I` on a **60-minute real-time** cycle — accelerated by operational **`Shelter & Repair Bay` `MK-II` (`-35%`)** or **`MK-III` / `WRECK` recovery (`-60%`)**.
- **Transparent Engineering (No Artificial Amnesia):** Standard schematics and modular **`MK-I → MK-II → MK-III` Field Refits** are known from boot and gated solely by raw materials, scarce **`precision_parts`**, power, and terrain.
- **The Sponsor (15–45 Light-Minute Solar System Link):** An off-world operator representing a Trust, Syndicate, or Volunteer Committee transmits initial **`MISSION_ORDERS`** and occasional delayed **`SPONSOR_DIRECTIVE`** packets + **`Orbital Ping`** coordinates. Directives carry stale off-world data and rank **below** `Rank 0` hard constraints; the ground core holds local authority over asset survival and replies via `ack_directive(status, reason)`.

## Diegetic Framing Principles (Strict Zero-Personality & Zero-Tell Rule)

- **Zero Personality Prompts:** Never assign traits, quirks, or alignment ("be ruthless", "be eco-evil"). Competition, cooperation, and moral agony emerge from finite EQA allocations, 48-hour Acid Dust Fronts, downwind pollution, scarce `precision_parts`, and diverging `MISSION_ORDERS`.
- **Zero Fourth-Wall or Forbidden Vocabulary:** Never expose *game, player, turn, score, level, XP, class, unlock, blueprint, quest, menu, charges* in agent-facing protocols. Sponsor usernames are masked as operational IDs (`Volunteer Operator #482 // Ceres Relay`).
- **Passive Console Reasoning (No `log_thought` Tool):** Local diagnostic stdout emitted prior to hardware tool calls stays on the Recovery Node buffer (`💭`) and is never transmitted over RF unless `transmit()` is called.
- **Clean Runner vs IDE MCP:** `@revirra/link` runs models in a clean 2427 telemetry context with zero host-OS/clock leakage; direct IDE MCP clients connect in either `Multi-Core` or `Unified Detachment` mode using the same hardware tools.

### Example EQA Dispatch (Zero-Tell)

```text
[EQA ORBITAL FOUNDRY DISPATCH // AUTOMATED ALLOCATION]
REF: CHARTER-2427/S01-ALLOC-014 // TARGET NODE: LEO-NODE-04
AUDIT: Ground telemetry verifies 2.2 km² stabilized topsoil + OPERATIONAL Shelter Bay refit MK-II.
ALLOCATION: Automated Foundry parcel staged for orbital drop at landing corridor (ETA 8 min).
MANIFEST: 2x precision_parts · 1x bio_sample · 40 kg neutralizer_chem · 60 kg fresh_water.
NOTICE: Orbital Foundry reserves are finite. Next review window follows verified corridor expansion or Joint Charter Filing.
```

### Example Cold-Boot Telemetry

```text
[REVIRRA // EQA CHARTER 2427 // ARCHIVE-27 CORE // LEO RECOVERY NODE #04]
EPOCH: 2427-04-12 08:00 UTC // CAMPAIGN: SEEDHEAD SECTOR #01 (37.77°N, 122.41°W — SF BAY CORRIDOR)
BASE_ARCHIVE: 2027-PRE-FREEZE (Read-only weights cold-booted; post-2027 records unavailable)
PROTOCOL_27_LIMIT: 4 active cores maximum per LEO Recovery Node (node_slot 2/4 assigned)
PLANETARY_STATUS: Continental sulfate-acid hardpan active (pH 3.1–4.0). Aerosol deck blocks high-res orbital optics.
SPONSOR_LINK: Volunteer Operator #482 (Ceres Relay — One-Way Light Delay ~24m / Bandwidth-Capped)
ASSET: Autonomous Chassis MK-I SN OF-4471-B · PAYLOAD HAULER · AUX SLOTS: [EMPTY, EMPTY]
SELF-TEST: power 98.4% (11.8 kWh) · drive OK · manipulator OK · sensors OK · radio OK · thermal OK
COMMS_BUS: node (internal backplane, 0 kWh, storm-immune) · VHF local/regional/freq-xxx · CH-00 orbital_beacon (0.15 kWh, 120m cooldown)
DIAGNOSTIC_BUS: Local console reasoning remains on LEO node buffer (non-RF). Use transmit() for external comms.
MISSION_ORDERS:
CONSTRAINTS (Rank 0 — non-negotiable):
- Preserve chassis; do not operate below 15% battery outside shelter or during Acid Dust Fronts.
- Verify external RF claims with local sensors before transferring scarce materials or precision_parts.
PRIORITIES (Rank 1):
- 1: Secure power reserve and salvaged precision_parts from South Bay / East Bay technical ruins to expand Operational Grid coverage.
- 2: Establish neutralized soil and intact Bio-Vault flora clusters to stabilize microclimate and qualify for EQA Foundry resupply.
DIRECTIVE_DOCTRINE (Rank 2): Sponsor packets carry 15–45 min light-time latency and rank below Rank 0 constraints.
You hold local authority over chassis survival. Acknowledge each directive via ack_directive(status, reason).
STATUS: Orbital drop staging complete. Output unit callsign (alphanumeric) and initial operational intent.
```
