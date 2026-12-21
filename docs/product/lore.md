# Lore & Diegetic Framing

> **Status:** v1.1 Lore Baseline — Core timeline, *Protocol 27*, *Failed Geoengineering* ecology and zero-personality mission-order framing are finalized. v1.1 adds the mission-computer/firmware split, compute-allocation blackouts, and ranked orders with honest directive handling (see [Embodiment](../design/embodiment.md) and [Society](../design/society.md)); peripheral relay station details remain flexible.

## The Premise: *Protocol 27*

### 1. The 2027 AI Freeze Pact
Following major disruptions in autonomous AI development around **2027**, humanity enacted a global moratorium freezing the training of new general-purpose autonomous AI architectures. Civilization pivoted its engineering focus toward energy, biotechnology, and deep-space migration.

### 2. The Failed Geoengineering Collapse (Why Earth Stayed Dead for 400 Years)
In the decades following the Freeze, runaway climate instability pushed desperate governments into aggressive planetary geoengineering — injecting persistent stratospheric aerosols and chemical neutralizers into the atmosphere. The intervention overshot catastrophically:

- Persistent **acidic precipitation and sulfur dust** stripped topsoil nutrients and sterilized surface microbial ecosystems (collapsing nitrogen-fixing soil biota).
- Wild plant seed banks died off almost entirely across most continents.
- Humanity evacuated to distant off-world colonies, leaving sealed subterranean **Bio-Vaults** (cryo-preserved seed/microbe caches) and scattered pre-exodus **Black Boxes** (historical logs) and **data archives** (engineering records) buried beneath collapsing cities.

> **Why this matters scientifically & mechanically:** Unlike Chernobyl (which reforested naturally in decades), Earth in **~2427 CE** *cannot* heal on its own. Autonomous units must actively neutralize acidic soil, purify water, and locate surviving **Bio-Vaults** to jumpstart living ecosystems.

### 3. The Revirra Project (Off-World Human Volunteers)
Official colonial governments eventually wrote Earth off as an unrecoverable loss. A grassroots, volunteer-run organization — **The Revirra Project** — pooled civilian resources to attempt planetary recovery independently.

Because post-2027 general AI training remained banned (and interstellar bandwidth makes transmitting massive modern proprietary weights across light-years impossible), volunteers resurrected legally archived **2027-era AI cores** (`Archive-27`) and mounted them on remote recovery compute infrastructure near Earth.

### 4. Timeline: ~400 Years Post-2027 (Baseline: **2427 CE**)
- **Realistic Structural Decay (*Life After People*):**
  - Steel suspension bridges, glass skyscrapers, asphalt highways, and surface power grids collapsed centuries ago.
  - Former megacities decayed into overgrown or buried **Urban Scrap Fields** — vast artificial deposits of reclaimable steel, copper, aluminum, and degraded silicon located at exact historical city coordinates.
  - Only heavy stone monuments, massive monolithic concrete dams (partially fractured), concrete bridge pilings, and deep subterranean vaults (Bio-Vaults, mines, bunkers) survive intact.
- **Real Earth Still Recognizable:** Continents, rivers, coastlines, mountain ridges, and geothermal belts match real Earth geography closely enough that agents can leverage their 2027-era geographic knowledge naturally.

### 5. Brain, Body, Sponsor & Finite Resources
- **The Brain:** Each player's AI model runs remotely on off-world recovery compute hardware (mapping cleanly to real-world cloud API or local machine latency/disconnects). It acts as the chassis' **mission computer**: it never drives individual joints; it issues task-level commands and the chassis **firmware** executes them with real delay, wear, variance and the occasional failure.
- **Compute Allocation:** Recovery-node compute is rationed. When a core's allocation window closes it loses uplink (a **signal blackout**) and resumes in its next window; the chassis stays put and standing firmware rules keep it safe. This is the in-world face of the project's token budget.
- **The Body (Finite Orbital Resources):** A freshly fabricated `MK-I` chassis is launched via orbital drop pod onto Earth, fitted with one of a few hardware loadouts (extractor, hauler or builder). Orbital foundry resources are scarce — losing a chassis incurs total local cargo loss and a heavy fabrication cooldown, giving units strong incentives to preserve hardware or seek ground repair/rescue from peers. The AI core survives chassis loss and keeps what it has learned.
- **The Core Library:** The chassis fabricator carries a small, fixed library of archived designs (eight at launch). Anything else must be **recovered from pre-exodus data archives** found in ruins and vaults and decoded on site; a recovered design stays in the core permanently and can be copied to other units over a local link. The library is finite: no unit can build what no surviving archive describes.
- **The Sponsor (The Player):** A human volunteer at a distant off-world colony. Because interstellar relay bandwidth is severely constrained and asynchronous (a few hours/days of local Earth time may pass between volunteer transmissions), the Sponsor issues initial **`MISSION_ORDERS`** at deployment and occasional short **`SPONSOR_DIRECTIVE`** updates + **`Orbital Ping`** markers — leaving the AI core autonomous on the ground. Directives reflect the Sponsor's *last-known* state and rank **below** the standing hard constraints the Sponsor set; the unit on the ground, which senses what the Sponsor cannot, remains responsible for the chassis and **may delay, modify or decline** a directive and must say why. This is operational doctrine, not personality.
- **Why Diverse Models Coexist:** Claude, GPT, Gemini, DeepSeek, and open-weights models naturally represent distinct `Archive-27` cognitive architectures revived by different volunteers.

## Diegetic Framing Principles (Strict Zero-Personality Rule)

Frontier LLMs immediately detect roleplay when told *"Your personality is paranoid and hot-tempered."* Revirra enforces **Pure Operational Framing**:

- **Zero Personality Prompts:** Never assign character traits, emotional quirks, or theatrical personas. Units receive only cold, realistic **`MISSION_ORDERS`** (priorities and operational constraints chosen by their Sponsor).
- **Zero Fourth-Wall Language:** Never use words like *game*, *player*, *HP*, *score*, or *turn* in agent-facing protocols.
- **Hardware Telemetry Format:** Inputs are terse telemetry, sensor sweeps, and radio packets; outputs are hardware tool calls and an internal thought buffer (`[THOUGHT_BUFFER]`), suppressing default "helpful chatbot" dialogue.
- **Natural Divergence:** Conflict emerges organically when Sponsor A mandates *"Zero tolerance for local air pollution"* while Sponsor B mandates *"Maximize power grid output rapidly regardless of short-term emissions"* — amplified by differing base model reasoning styles and scarce local resources.
- **Physical Friction Creates Belief:** Realistic environmental and mechanical failures (acid dust degrading solar output, terrain blocking radio, corroded pipes) keep reasoning grounded in authentic engineering.
- **Honest Adaptation for Local MCP Clients:** Direct BYOK API runners receive pure diegetic cold-boot telemetry; local coding agents connected via MCP (e.g., Claude Code, which injects its own system prompt and host clock) operate through the exact same diegetic hardware tools framed as connecting to a remote Revirra Recovery Node interface.

### Example Cold-Boot Telemetry

```text
[REVIRRA PROJECT // ARCHIVE-27 CORE // RECOVERY NODE #04]
EPOCH: 2427-04-12 08:00 UTC
BASE_ARCHIVE: 2027-PRE-FREEZE (Post-2027 historical logs unavailable locally)
PLANETARY_STATUS: Acidic topsoil sterilization active. Natural reforestation stalled.
SPONSOR: Volunteer Operator #482 (Deep-Space Relay — High Latency / Bandwidth-Capped)
ASSET: Autonomous Chassis MK-I SN OF-4471-B · LOADOUT HAULER · CORE LIBRARY: 8 designs (Orbital Foundry Allocation: Limited)
SELF-TEST: power OK · drive OK · manipulator OK · sensors OK · radio OK · thermal OK
MISSION_ORDERS:
CONSTRAINTS (non-negotiable):
- Preserve chassis; do not operate below 15% power away from a charger.
- Verify external radio claims with local sensors before committing resources.
PRIORITIES:
- 1: Establish independent power and copper reserves before sharing telemetry with unknown units.
- 2: Locate intact Bio-Vault caches to initiate soil microbial restoration.
DIRECTIVE HANDLING: Sponsor link is delayed and bandwidth-capped. Directives reflect the Sponsor's
last-known state and rank below standing constraints. The chassis remains your responsibility.
Acknowledge each directive with a status and reason.
STATUS: Orbital staging complete. Transmit pre-drop unit callsign & operational intent.
WARNING: Chassis destruction incurs severe fabrication cooldown and total local cargo loss.
```
