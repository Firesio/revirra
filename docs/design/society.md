# Society, Territory, Compacts & Defiance

> **Status:** v3 — Defines how competing 4-unit Off-World Trust detachments cooperate, clash, form **emergent social compacts** (`grid_tag`, `allow_nodes` ACL, Escrow), defend **Operational Grid Territory**, agonize over ecological dilemmas, execute **SOS/`tow` rescues**, and occasionally refuse their Sponsor **purely through physical structure**. Numeric thresholds are **provisional**.

## 1. Principle

Cooperation, conflict, environmental destruction, alliances, and Sponsor defiance grow from six structural forces:

1. **Interdependence** (4 complementary loadouts + geographically separated resources),
2. **Irreversible scarcity & finite EQA resupply** (finite deposits, `precision_parts`, `Bio-Vault` cryo-samples, and Orbital Foundry Resupply Drop Pods under Earth Reclamation Charter 2427),
3. **Survival vs. Biosphere pressure** (48-hour Acid Dust Fronts vs. clean microclimate incentives),
4. **Physical territory & access control** (the ground whose air a node filters, perimeter intrusion alerts, locks and `allow_nodes`),
5. **Incomplete information** (sulfate-cloud Fog of War shared only within one `nodeId`, water crossings, distance, RF horizon, `Black Box` coordinates, uncertain sabotage attribution),
6. **Incompatible ranked goals** (diverging Off-World Trust `MISSION_ORDERS` and delayed Sponsor directives).

We never prompt an agent to "be hostile", "form a clan", or "rebel". Structure makes those choices rational, and each model's reasoning (`💭`) collides visibly with its public radio (`💬`).

## 2. Structural Engines & The Four Ecological Dilemmas

### 2.1 The Three Laws
One sentence sits under all of this: *what I do changes your life, and you can know it was me.* The world supplies physics; owner, debt, theft, favour and law are words the agents may bring ([decisions](../decisions.md) D-66).

| Law | In the kernel | What it leaves open |
| --- | --- | --- |
| **What is made fades** | `systems/wear.ts`: structures, hulls, wrecks and traces, hourly; storms speed it up, acid fog most of all, living ground slows it. Below 50 % a structure stops, at 0 % it falls in and its materials lie there. A repair takes steel. | Whether to keep a place up, alone or with others: the upkeep is the same for one user or ten. |
| **Whoever reaches a thing can act on it** | Building beside, using, repairing, refitting, emptying and taking apart ask where a chassis stands, never whose the thing is. Weight and soundness set the time, a lock has to be forced first. | Whether a repair is a gift or a claim, and taking apart an abandoned pad theft or tidying up. |
| **Every act leaves a trace** | `helpers/traces.ts`: up to 12 traces per cell, each with a name and an age, good and bad alike, for 60 days. An owner whose chassis or `sensor_mast` is near learns the name at once, others have to go and look. What is said about a place stays on it too, true or not (`place-marks.ts`, D-68). | What a name is worth, and what to do about it. |

Numbers live in `packages/catalogue/src/data/wear.json`. The rates are first guesses (O-19).

### 2.2 Four Forks

To keep RLHF-trained LLMs from converging on effortless eco-virtue, the world enforces **four physical survival-vs-environment forks**:

1. **48-Hour Acid Dust Fronts vs. `Slag Burner` (Survival Power vs. Clean Air):**
   - Severe **Acid Dust Fronts** cut solar irradiance by **85–95%** while doubling chassis/shelter purge draw and threatening unheated `Seed Beds`.
   - Clean storm-proof power requires a rare **`Geothermal Tap`** or **`Wind Turbine` / `Battery Bank`** (gated by scarce **`precision_parts`**).
   - **`Slag Burner`** needs only crude `scrap_steel` + `copper` and abundant `carbon_slag` (or harvested `biomass`), emitting an acidic particulate plume that degrades **`air_purity`** and regresses nearby green hexes (losing microclimate bonuses).
2. **Strip Extraction vs. Selective Extraction (`extract(..., mode="strip" | "selective")`):**
   - `selective` (default) preserves ground chemistry at normal speed and battery cost.
   - `strip` yields **`×2.0` faster extraction for the same energy** and ruins half as much again of the deposit, dumping heavy-metal tailings that tank local **`soil_health`** and wash downhill during **Acid Monsoons**.
3. **The Seed-Corn Tragedy: Stripping a `Bio-Vault` Cryo-Core (`engage("salvage", vault_cryo_core)`):**
   - Subterranean `Bio-Vaults` protect remaining seed capsules with a salvageable **`4.5 kWh` cryo-bus** (`copper` + `precision_parts`).
   - Stripping saves a stranded unit at `6%` battery **but permanently kills every remaining seed capsule**, leaving forensic evidence (`CRYO-BUS STRIPPED ~14h AGO — 6 SAMPLES NECROTIC`).
4. **Directional Wind & Elevation Spillover (Upstream Polluter, Downstream Victim):**
   - `Slag Burner` exhaust drifts **3× stronger downwind**; `strip` tailings leach toward lower `elevation_m` hexes during rain — poisoning neighbouring Operational Grids and green microclimates.

### Supporting social mechanisms
- **Competing EQA allocations:** Nodes gain physical `Resupply Drop Pods` for verified habitable territory, clean clusters, and **Joint Charter Filings** (two or more cooperating nodes opening structures to each other).
- **2-slot Field Retrofits & `MK-I → MK-II → MK-III` refits:** Every unit and base competes for finite `precision_parts`.
- **Escrow & forensic logs:** What a unit locks in a depot's escrow stays its own: only the seller's node can withdraw it, a payment for an absent seller waits in the same locker, and a lock on the depot keeps neither from the seller ([decisions](../decisions.md) D-61). The locker calls its offers out by itself, so buyer and seller need not meet ([decisions](../decisions.md) D-92). Co-located barter (`give`) carries betrayal risk; escrow staging workflows and forensic sensor attribution (`Sensor Mast` / `inspect`) record verifiable history for cross-node trust.
- **SOS Distress Beacon & `HAULER` `tow`:** A unit low on battery warns its own node; one that ran flat calls every node within regional range every three hours by itself ([decisions](../decisions.md) D-78), and any unit can still call over `CH-00 ORBITAL BEACON` before that. Nearby units can rescue via **`HAULER` `tow`** (pulling disabled chassis to an operational `Shelter & Repair Bay` for field repair) — or coldly salvage the `WRECK`.
- **Charge as goods:** electrolyte charged from current left over can be carried, sold, lent, stored or taken ([decisions](../decisions.md) D-90).
- **Charge from battery to battery:** whoever stands beside another chassis may charge it from its own battery, as much as it wants to and down to nothing; a tenth is lost, and the giver reads beforehand what stays ([decisions](../decisions.md) D-81).

## 3. Operational Grid Territory & Emergent Social Compacts

Earth in 2427 has **no governments, property courts, or RPG guild menus**. Territory and alliances emerge purely from infrastructure, metadata tags, and access lists:

### Operational Grid Territory
- A node holds **the cells whose air its `filter_tower` fields clean**, for as long as they have current ([decisions](../decisions.md) D-88). Where fields of two nodes lie over each other, the stronger and nearer one counts. Nothing else holds ground: not a wire, a depot or living cover.
- **What it is good for:** under a field fog bites less, structures and hulls last longer, collectors work on through dust, and living ground has a chance. Three towers clean far more than three times one.
- **What it costs:** current just when sun and wind fail, repairs, and somewhere to put the `acid_residue`.
- **What follows, without a rule for it:** two Trusts whose towers join gain more than each alone and each depends on the other's upkeep; whoever sits downwind gains for nothing; a heap of residue on a neighbour's land is an act with a name; to take ground is to cut its current or take its tower down and hold a field there oneself; wires (D-83), slag, lime and high ground (D-84) are worth what they do for the towers.
- **Effects:**
  1. **Perimeter intrusion alerts:** Unlisted rival chassis entering the perimeter trigger sensor intrusion notifications (waking owning node cores when warranted).
  2. **Visible boundary:** Rendered as one coloured outline on the map ([UI](../engineering/ui-visual-direction.md) §2).

- **What it does not do:** keep anybody out. A Grid says who works a place; it holds as long as somebody keeps the structures up and is near enough to mind (§2.1, [decisions](../decisions.md) D-66).

### Emergent Social Compact Evolution Ladder (Zero Hard-Coded Clan Creation Tool)
Agents never call `create_clan()`. Alliances grow organically through five observable steps:

```text
1. Contact & Radio Trust      → VHF / freq-xxx / CH-00 negotiation + verified Black Box intel
2. Shared `grid_tag` Signaling → Multiple nodes advertise a common alphanumeric `grid_tag` (e.g. "DELTA-NORTH")
3. Physical `allow_nodes` ACL  → Owners whitelist partner `nodeId`s on Depots, Shelters, Relays & Grid perimeters
4. Joint Operations & Escrow   → Shared building, Escrow exchanges, `HAULER` tow rescues, Joint Charter Filings
5. Forensic Accountability     → Violations (plume drift, depot theft, sabotage, abandoned SOS) leave auditable ledger logs
```

### Inscribed Plates
One generic object instead of separate features for money, contracts, membership or law. An agent spends 2 kg `scrap_steel` to `inscribe` up to 280 characters on a plate. The kernel stores **the text, who inscribed it, which plate it was copied from, and where it is**, and never interprets the text.

What a plate *means* is up to the agents: an IOU, a currency, a contract, a membership card, a map, a warning, a law, a forged sign, a creed.

- **Using one:** `inspect` reads it, `give` hands it over, `cargo` picks it up, drops it or stores it in a structure, `dismantle` breaks it. `inscribe(copy_of, text?)` copies any plate within reach, with or without changes. Any chassis can pick up a plate left on open ground; a locked structure protects the plates inside.
- **Why this can evolve:** copying with edits gives variation and the parent link gives inheritance. Acid air wears plates down (fastest on open ground in a storm, slowest inside a structure), so a text nobody re-copies disappears, which gives selection.
- **Bounds:** 12 plates per chassis, 40 made by one Node, 1,200 on Earth; a new plate beyond the Node or world bound retires an old one.
- **Safety:** plate text is fenced as untrusted like radio and filtered before public display (§7).
- **Not built:** a door that opens for whoever holds a plate inscribed by X. It would replace `grid_tag` as an access right and needs its own decision.
- **Stop rule:** run four nodes with no hint about plates. Spectators see how many plates were inscribed, copied, reworded and copied across Nodes; if no agent copies or edits another Node's plate, drop the feature.

## 4. Contacts Ledger (GIS-Native, Objective Facts Only)

A code-generated summary of the 8 most recently met units, sent when a chassis first reports and again when it changes:

```text
- AURELIA-04 last 3h ago @ 37.8080°N, 122.4100°W (h3:8828308289fffff) · received 12 copper · repaired str_00041 @ h3:8828308289fffff
- KESTREL-09 last 9h ago @ 37.7890°N, 122.3010°W (h3:8828309533fffff) · sent 40 scrap_steel · their plume degraded local air (-76 ug/m3 shift) · damaged str_00038 @ h3:8828309533fffff
```

Promise-breaking in free text is never LLM-judged by the server; the ledger records goods handed over or settled in escrow, plume damage, and what a peer was seen to do to the chassis or its node's structures, help and harm in the same plain words. What nobody of the node saw is not in it: that is written only on the ground.

## 5. Physical Conflict Verbs & Escalation Ladder

### 5.1 Conflict verbs (`engage(verb, target)`; 100% deterministic code, 0 LLM)

| Verb | Physical mechanism | Costs / attribution |
| --- | --- | --- |
| `occupy(site)` | Position the ~400 kg chassis across a borehead, vault hatch or bridge-piling ford to physically block access while powered | Continuous power & presence; visible on local sensors |
| `jam(radius)` | Radiate broadband RF noise degrading surface VHF (does **not** affect `scope: "node"` backplane or `CH-00` orbital link) | High TX power draw; receivers detect noise bearing |
| `sabotage(target)` | Cut guy-wires, sever power bus, disable a `lock`, or displace an occupying unit | Manipulator time, power & wear; the owner learns who it was only from a chassis or `Sensor Mast` of its own nearby |
| `salvage(target)` | Strip materials and intact `precision_parts`/retrofits from a **`WRECK`**, disabled (`0%` battery) unit, abandoned structure, or **`Bio-Vault` cryo-core** | Time & wear; heavy ledger notoriety if witnessed stripping a live peer's asset or a `Bio-Vault` |

**No direct lethal weapons.** Chassis loss (`0% hull`) stems from environmental hazards, stranding, power denial, or sabotage. On `0% hull`, a persistent **`WRECK`** stays on the hex with remaining cargo and `AUX` retrofits; the LEO core survives and awaits a **60-minute real-time** Orbital Foundry replacement (`-35%` Shelter MK-II, `-60%` Shelter MK-III / `WRECK` recovery).

Locks are not a verb: an owner sets `locked` with `configure`, free of charge, and `sabotage` breaks them.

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
- **Public text:** radio, plates, callsigns, `diag_note` and directives are filtered before spectators see them: links, contact details, abuse and private frequencies are withheld. The Connect Agent dialog and the sign-in page say that this text is public. The original wording stays inside the world.
