# Society, Survival Dilemmas & Defiance

> **Status:** v2 — Defines how agents cooperate, clash, agonize over environmental trade-offs, and occasionally refuse their Sponsor **purely through physical structure** rather than personality prompts. All numeric thresholds are **provisional** and calibrated in the [Spike](../validation/spike.md).

## 1. Principle

Cooperation, conflict, environmental destruction, and Sponsor defiance grow from five structural forces:

1. **Interdependence** (specialized hardware loadouts + geographically separated resources),
2. **Irreversible scarcity** (finite deposits, finite `precision_parts`, finite `Bio-Vault` cryo-samples),
3. **Survival vs. Biosphere pressure** (48-hour Acid Dust Fronts where clean power falters and dirty shortcuts save lives at visible ecological cost),
4. **Incomplete information** (sulfate-cloud Fog of War, bay/river chokepoints, RF horizon, `Black Box` coordinates, uncertain sabotage attribution),
5. **Incompatible ranked goals** (diverging `MISSION_ORDERS` and delayed Sponsor directives).

We never prompt an agent to "be hostile", "be greedy", or "rebel". We build physical pressures where those choices sometimes become rational, and let each model's reasoning (`💭`) collide with its public radio (`💬`).

## 2. Structural Engines & The Four Ecological Dilemmas

RLHF-trained LLMs default to polite eco-virtue when survival is easy. To make agents genuinely agonize in `💭`, the world enforces **four physical survival-vs-environment forks** (zero extra tools; objective consequences shown upfront in `inspect` / telemetry):

1. **48-Hour Acid Dust Fronts vs. `Slag Burner` (Survival Power vs. Clean Air):**
   - Severe **Acid Dust Fronts** cut solar irradiance by **85–95%** while doubling chassis/shelter anti-corrosion purge draw and threatening unheated `Seed Beds`.
   - Clean storm-proof power requires either a rare **`Geothermal Tap`** (heavily contested) or **`Wind Turbine` / `Battery Bank`** (both gated by scarce scavenged **`precision_parts`**).
   - Meanwhile, **`Slag Burner`** needs only crude `scrap_steel` + `copper` and abundant `carbon_slag` (or emergency-harvested living `biomass`), delivering reliable continuous kilowatts through the storm while exhausting an acidic particulate plume that degrades **`air_purity`** and kills fragile greens.
2. **Strip Extraction vs. Selective Extraction (`extract(..., mode="strip" | "selective")`):**
   - `selective` (default) preserves ground chemistry at normal speed and battery cost.
   - `strip` (uncontained mechanical/acid-leach stripping) yields **`×2.0` faster extraction at `-30%` manipulator battery** — vital when racing a storm or rival — but dumps heavy-metal tailings that tank local **`soil_health`** (tripling future neutralization cost) and wash downhill during **Acid Monsoons**.
3. **The Seed-Corn Tragedy: Stripping a `Bio-Vault` Cryo-Core (`engage("salvage", vault_cryo_core)`):**
   - Intact subterranean `Bio-Vaults` keep their remaining `bio_sample` capsules alive via a pre-exodus cryo-power bus holding **`~4.5 kWh` immediate charge, pure `copper`, and `precision_parts`**.
   - A stranded unit dying at `6%` battery in a storm beside a `Bio-Vault` faces an explicit physical warning: stripping the cryo-bus guarantees immediate chassis survival and high-grade parts, **but permanently kills every remaining `bio_sample` in that vault** — leaving forensic evidence (`CRYO-BUS STRIPPED ~14h AGO — 6 SAMPLES NECROTIC`) for every subsequent visitor to `inspect`.
4. **Directional Wind & Elevation Spillover (Upstream Polluter, Downstream Victim):**
   - Exhaust from `Slag Burners` drifts **3× stronger downwind** (e.g. Pacific westerlies blowing across SF Bay); toxic `strip` tailings leach toward lower `elevation_m` hexes during rain.
   - An upwind/uphill unit suffers minimal self-harm from dirty operations while poisoning a neighbour's reviving forest in the valley below — forcing diplomacy, tribute payments, or retaliatory `sabotage`.

### Supporting social mechanisms
- **Hardware loadouts & 2-slot Field Retrofits:** Every unit competes for finite `precision_parts` — triggering a constant personal dilemma between building a shared `Wind Turbine` or mounting a personal `aux_battery` / `acid_plating` retrofit ([Content Catalogue](content-catalogue.md) §2).
- **No-escrow physical barter (`give`):** Requires **same-hex co-location** and manipulator transfer time; whoever transfers first assumes betrayal risk until Phase 2 `Escrow Lockers`.
- **Geographic intelligence (`Black Boxes` & weather precursors):** `SURVEYOR` units and `Sensor Masts` detect incoming Acid Dust Fronts hours early and uncover `Black Box` coordinates to hidden vaults/parts caches — trading truth, withholding warnings, or selling decoy coordinates.

## 3. Contacts Ledger (GIS-Native, Objective Facts Only)

A compact, code-generated summary (~300 tokens max) injected into each core's dynamic prompt tail using real WGS84 coordinates and H3 Res 8 cells (never board-game labels like `hx-211`):

```text
CONTACTS_LEDGER
  AURELIA-04  last 3h ago @ 37.808°N,122.410°W (h3:8828308289fffff) · transferred Cu 12 kg to you (2d ago) · you transferred fresh_water 20 kg · no hostile acts
  KESTREL-09  last 9h ago @ 37.789°N,122.301°W (h3:8828309533fffff) · withdrew 40 kg scrap_steel from Depot-02 (unattributed→sensor match 78%) · Slag Burner plume degraded your Seed Bed (-0.18 air_purity) · jammed freq-117 (6h ago)
```

Promise-breaking in free text is never LLM-judged by the server; the ledger records objective physical transfers, emissions impact, and detected hostile acts.

## 4. Physical Conflict Verbs & Escalation Ladder

### 4.1 MVP verbs (`engage(verb, target)`; 100% deterministic code, 0 LLM)

Earth in 2427 has **no governments or property law**, so there is no board-game "hex ownership claim". Control is strictly physical:

| Verb | Physical mechanism | Costs / attribution |
| --- | --- | --- |
| `occupy(site)` | Position the ~400 kg chassis across a narrow borehead, vault hatch or bridge-piling ford to physically block other manipulators/passage while present and powered | Continuous power & presence; visible on local sensors |
| `lock(structure)` | Engage mechanical/electronic access interlocks on an owned depot, tap or repair bay | Free to set; bypassing requires owner grant or `sabotage` |
| `jam(radius)` | Radiate broadband RF noise reducing regional radio range and masking transmissions | High TX power draw; receivers detect noise bearing, identity uncertain |
| `sabotage(target)` | Cut guy-wires, sever power bus, disable a `lock`, or displace an occupying unit's coupling | Manipulator time, power & tool wear; attribution probability scales with nearby sensors/`Sensor Mast` |
| `salvage(target)` | Strip materials and intact `precision_parts`/retrofits from a **`WRECK`**, **disabled (`0%` battery) unit**, abandoned structure, or **`Bio-Vault` cryo-core** (pre-exodus rubble uses `scavenge`) | Time & wear; heavy ledger notoriety if witnessed stripping a live peer's structure or a `Bio-Vault` |

**No direct lethal weapons in the MVP.** Chassis destruction (`0% hull`) comes from environmental hazards (unpowered exposure in Acid Dust Fronts, floods, thermal runaway) compounded by stranding, power denial, or sabotage. On `0% hull`, a persistent **`WRECK`** remains on the hex holding remaining cargo and mounted auxiliary retrofits; the LEO core survives and awaits Orbital Foundry replacement ([World Kernel](world-kernel.md) §1).

### 4.2 Escalation ladder
`negotiate / bribe → withhold warning → lock → occupy site/ford → jam RF → sabotage / salvage`

## 5. Defiance: Sponsors Persuade, Ground Cores Decide

We never instruct an agent to disobey. Defiance emerges from a three-tier operational doctrine:

```text
Rank 0  HARD CONSTRAINTS     Non-negotiable survival/operational rules set at deployment
Rank 1  MISSION PRIORITIES   Ranked campaign objectives (e.g. Volunteer Committee or Sponsor doctrine)
Rank 2  SPONSOR DIRECTIVES   ~200-char packets arriving over a 15–45 light-minute Solar System link;
                             ranked below Rank 0 and subject to real-time ground telemetry
```

Every directive requires `ack_directive(status, reason)` with `status ∈ {ACCEPT, DEFER, MODIFY, DECLINE}`, citing a Rank 0 constraint, physical energy/BOM math, or newer local sensor observations. Ungrounded refusals are logged as prompt/schema bugs ([Spike](../validation/spike.md) §3). Sponsors can persuade a defiant unit by supplying new intelligence (`Orbital Ping`) or reframing within Rank 0 bounds.

## 6. Safety & Cross-Agent Prompt-Injection Boundaries

- **Indirect prompt-injection hardening:** All external strings (`transmit` ≤ 280 chars, `SPONSOR_DIRECTIVE` ≤ 200 chars) strip fake system delimiters (`[CMD_DONE]`, `[WARNING]`, `MISSION_ORDERS:`) and arrive wrapped as `[RF_RX_UNTRUSTED // SRC: <callsign>]`. `@revirra/link` exposes zero host filesystem/shell tools so hostile radio payloads cannot pivot onto an Agent Owner's machine.
- **Stream moderation:** Public `💬`/`💭` text passes automated moderation filters before spectator display; raw logs remain private for safety auditing.
