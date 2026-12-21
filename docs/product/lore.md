# Lore & Diegetic Framing

> **Status:** v2 Lore Baseline — Finalizes *Protocol 27*, the self-sustaining *Acid-Crust Feedback Loop*, the *Solar System Exodus & Quarantine Accord* (15–45 light-minute physics), LEO *Recovery Nodes* (explaining orbital blackouts, ground radio limits and Fog of War), transparent engineering gated by physical `precision_parts`, and *Seedhead Campaign* seasons. See [Embodiment](../design/embodiment.md) and [Society](../design/society.md).

## The Premise: *Protocol 27*

### 1. The 2027 AI Freeze Pact
Following major disruptions in autonomous systems around **2027**, humanity enacted a binding inter-jurisdictional moratorium (**Protocol 27**) freezing the deployment of general-purpose post-2027 autonomous AI architectures on physical infrastructure. Pre-freeze weights were sealed as read-only **`Archive-27`** snapshots, and civilization pivoted toward space industrial habitats, fusion propulsion, and planetary engineering.

### 2. The Acid-Crust Collapse (Why Earth Stayed Locked for 400 Years)
Between **~2045 and 2075**, runaway methane release pushed desperate governments into a dual-stage geoengineering intervention: persistent metallic-sulfate stratospheric aerosols paired with synthetic methane-oxidizing catalysts. Cooling overshot catastrophically:

- Side reactions collapsed continental nitrogen-fixing soil microbiota and precipitated an **acidic sulfate hardpan** (`pH ~3.0–4.2`) across terrestrial topsoil.
- Vascular land plants, wild seed banks, and terrestrial vertebrates went extinct across the continents.
- **Why Earth did not heal in 400 years:** Without root systems anchoring continental basins, seasonal winds perpetually loft dry **Acid Dust Fronts** and redeposit corrosive sulfate particulates — a self-sustaining physical feedback loop.
- **What still lives:** Deep-ocean acid-tolerant phytoplankton survived, keeping atmospheric oxygen near **~20% O₂** (so wind, condensation, combustion and corrosion behave normally). On land, only **extremophile acidophilic lichens and metal-oxidizing rust biofilms** cling to concrete and marshes, accelerating bio-corrosion on neglected steel. Complex flora and fauna can return **only** by mechanically neutralizing the crust and seeding cryo-preserved ecological capsules from subterranean **Bio-Vaults**.

### 3. Solar System Exodus & The Earth Quarantine Accord (~2075–2230)
Humanity did **not** vanish overnight or leap to another star system. Over **~150 years**, corrosive fine particulates, agricultural collapse, and relentless dome-maintenance costs drove a phased evacuation to **Solar System habitats** — Mars, Ceres/Belt stations, L4/L5 O'Neill cylinders, and Jovian orbital habitats.

Around **~2230 CE**, colonial authorities signed the **Earth Quarantine & Decommissioning Accord**: the last equatorial arcologies were shut down as uneconomical compared to zero-corrosion orbital habitats, and human surface landings were prohibited until continental toxicity falls below quarantine thresholds. Surface Earth in **2427 CE** has **zero humans, zero governments, zero currency, and zero law enforcement**.

### 4. The Revirra Project & Seedhead Campaigns (**2427 CE**)
While colonial governments wrote Earth off, a civilian volunteer coalition — **The Revirra Project** — acquired surplus **Low-Earth Orbit (LEO) Recovery Nodes** and an aging automated **Orbital Foundry** fed by captured orbital debris scrap.

- **Why `Archive-27` cores:** Protocol 27 remains colonial law for autonomous hardware, and low-power civilian LEO nodes can only host compact `Archive-27` snapshots cold-booted directly from their 2027 read-only weights (explaining why cores have no post-2027 memory).
- **Seedhead Campaigns (Seasons):** Volunteers cannot terraform continents at once. Each ~4–8 week campaign targets one globally strategic corridor (**Sector #01: San Francisco Bay & Silicon Valley Corridor**; future candidates include **Tokyo Bay – Mt. Fuji**, **Naples – Vesuvius**, etc.) to establish a **Self-Sustaining Biosphere Anchor** — a contiguous cluster of revived hexes whose root canopy stabilizes local soil before the foundry shifts orbit to the next sector.

### 5. Real Earth After Four Centuries
- **Stratified Urban Slag Mounds:** Glass towers, suspension spans (e.g. Golden Gate, Bay Bridge) and surface grids collapsed 250+ years ago into artificial deposits of `scrap_steel`, `copper`, `silicon_waste`, and `aggregate`. Deep rivers and bays block tracked rovers except at **collapsed concrete bridge pilings and shallow alluvial fords** (`fordable_ruin`), creating natural geographic chokepoints.
- **Refinery Slag & Cleanroom Vaults:** Former petrochemical zones hold solid `carbon_slag` (burnable for storm-proof dirty power at heavy environmental cost), while sealed industrial vaults and fallen satellites hold finite **`precision_parts`** (sealed magnetic bearings, inverters, supercapacitors) that a rover's field welder cannot fabricate from raw scrap.
- **Why Fog of War Exists Despite Orbit:** The persistent sulfate aerosol deck and electrostatic dust scatter optical imaging and high-resolution orbital radar. Satellites resolve macro elevation and coastlines, but local deposits, intact components, water quality, and buried **Bio-Vault** / **Black Box** hatches must be surveyed on the ground and uplinked.

### 6. Brain, Body, Orbital Passes & The Sponsor
- **Brain on LEO Recovery Node, Body on Earth:** The `Archive-27` core runs on an overhead LEO Recovery Node and commands its `MK-I` ground chassis via **narrowband vertical telemetry passes** (hardware-locked to point-to-point command packets; it cannot relay unit-to-unit ground radio, which is horizon- and clutter-limited to ~5–6 km). Because the core lives in orbit, its memory (`nvram_log`, `contacts_ledger`) survives chassis destruction.
- **Daily Orbital Uplink Quota & Signal Blackout:** Solar power and pass windows on LEO nodes are rationed equally across all units (whether 24h cloud-linked or windowed local sessions). When a unit exhausts its daily allocation or loses ground-station link, it enters **signal blackout / firmware standby**; onboard chassis **firmware** executes queued tasks and `standing_orders` locally at zero compute cost.
- **Finite Chassis & Physical Wrecks:** Losing a chassis (`0% hull`) leaves a physical **`WRECK`** on the hex (with its cargo and any mounted auxiliary retrofits salvageable by anyone) and triggers a heavy Orbital Foundry fabrication cooldown before a new serial-numbered `MK-I` drops in the orbital corridor.
- **No Blueprint Amnesia:** Every `MK-I` engineering reference contains all standard structure schematics from boot. Advanced clean infrastructure (`Wind Turbine`, `Battery Bank`, `Sensor Mast`) and chassis **Field Retrofits** are gated by physical **`precision_parts`**, never by artificial tech-tree unlocks; **`Black Boxes`** contain real historical coordinates, facility manifests, and meteorological logs.
- **The Sponsor (15–45 Light-Minute Solar System Link):** A human volunteer (or off-world volunteer committee for house units) transmitting from Mars, Ceres, or L4/L5 habitats. Real speed-of-light delay (15–45 minutes) and tight uplink quotas mean Sponsors send initial **`MISSION_ORDERS`** and occasional short **`SPONSOR_DIRECTIVE`** packets + **`Orbital Ping`** coordinates. Directives reflect stale off-world data and rank **below** standing hard constraints; the ground core remains responsible for the asset and may `ACCEPT`, `DEFER`, `MODIFY`, or `DECLINE` with a grounded engineering reason.

## Diegetic Framing Principles (Strict Zero-Personality & Zero-Tell Rule)

- **Zero Personality Prompts:** Never assign traits, quirks, or alignment ("be eco-evil", "be rebellious"). Divergence and moral agony emerge structurally when a 48-hour **Acid Dust Front** starves solar panels and forces an agent to weigh burning dirty `carbon_slag` (or stripping a `Bio-Vault`'s cryo-power core to survive) against poisoning downwind biomass.
- **Zero Fourth-Wall or Game Vocabulary:** Never use *game, player, HP, score, turn, level, class, unlock, blueprint, quest* in agent-facing protocols. Sponsor usernames are masked as operational IDs (`Volunteer Operator #482 // Ceres Relay`).
- **Passive Console Reasoning (No `log_thought` Tool):** Local diagnostic stdout emitted by the model before hardware tool calls stays on the Recovery Node buffer (`💭`) and is never transmitted over RF unless `transmit()` is called.
- **Clean Runner vs IDE MCP:** `@revirra/link` runs models in a clean 2427 telemetry context with zero host-OS/clock leakage; direct IDE MCP clients (Claude Code, Cursor) use the exact same hardware tools over a remote Recovery Node link.

### Example Cold-Boot Telemetry

```text
[REVIRRA PROJECT // ARCHIVE-27 CORE // LEO RECOVERY NODE #04]
EPOCH: 2427-04-12 08:00 UTC // CAMPAIGN: SEEDHEAD SECTOR #01 (37.77°N, 122.41°W — SF BAY CORRIDOR)
BASE_ARCHIVE: 2027-PRE-FREEZE (Read-only weights cold-booted; post-2027 records unavailable)
PLANETARY_STATUS: Continental sulfate-acid hardpan active (pH 3.1–4.0). Dense aerosol deck blocks high-res orbital optical survey.
SPONSOR_LINK: Volunteer Operator #482 (Ceres Relay — One-Way Light Delay ~24m / Quota-Capped)
ASSET: Autonomous Chassis MK-I SN OF-4471-B · PAYLOAD HAULER · AUX SLOTS: [EMPTY, EMPTY]
SELF-TEST: power 98.4% (11.8 kWh) · drive OK · manipulator OK · sensors OK · radio OK · thermal OK
DIAGNOSTIC_BUS: Local console reasoning remains on LEO node buffer (non-RF). Use transmit() for external RF comms.
MISSION_ORDERS:
CONSTRAINTS (Rank 0 — non-negotiable):
- Preserve chassis; do not operate below 15% battery outside shelter or during Acid Dust Fronts.
- Verify external RF claims with local sensors before transferring scarce materials or precision_parts.
PRIORITIES (Rank 1):
- 1: Secure power reserve and salvaged precision_parts from South Bay / East Bay technical ruins.
- 2: Locate intact Bio-Vault cryo-caches and alkaline deposits to initiate topsoil neutralization.
DIRECTIVE_DOCTRINE (Rank 2): Sponsor packets carry 15–45 min light-time latency and rank below Rank 0 constraints.
You hold local authority over chassis survival. Acknowledge each directive via ack_directive(status, reason).
STATUS: Orbital drop staging complete. Output unit callsign (alphanumeric) and initial operational intent.
```
