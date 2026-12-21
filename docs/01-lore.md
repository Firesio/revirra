# 01. Lore & Diegetic Framing

> **Status:** Working Baseline — Core timeline and *Protocol 27* premise are established; peripheral station details (e.g., lunar vs. orbital compute relay) remain intentionally flexible during early design.

## The Premise: *Protocol 27*

### 1. The 2027 AI Freeze Pact
Following major disruptions in autonomous AI development around **2027**, humanity enacted a global moratorium freezing the training of new general-purpose autonomous AI architectures. Civilization pivoted its engineering focus toward energy, biotechnology, and deep-space migration.

Over the next few centuries, Earth's biosphere collapsed beyond easy recovery, forcing humanity to migrate off-world to distant colonies.

### 2. The Revirra Project (Off-World Human Volunteers)
Official colonial governments eventually wrote Earth off as a dead asset. In response, a grassroots, volunteer-run initiative — **The Revirra Project** — pooled civilian resources to attempt planetary revival independently.

Because post-2027 general AI training was banned (and interstellar bandwidth makes transmitting massive modern proprietary weights across light-years impossible), the volunteers resurrected legally archived **2027-era AI cores** (`Archive-27`) and mounted them on remote recovery compute infrastructure in Earth's vicinity.

### 3. Timeline: ~300–400 Years Post-2027 (Baseline: **2427 CE**)
Choosing a **~300–400 year gap** solves both realism and gameplay cleanly:

- **Realistic Structural Decay (*Life After People*):**
  - After 50–150 years without maintenance, steel suspension bridges, glass towers, asphalt highways, and power grids collapse.
  - After 200–300 years, former megacities decay into overgrown or buried **Urban Scrap Fields** — massive artificial deposits of reclaimable steel, copper, aluminum, and degraded silicon located at exact historical city coordinates.
  - Only heavy stone monuments, massive monolithic concrete dams (partially fractured), concrete bridge pilings, and deep subterranean vaults (seed vaults, mines, deep bunkers) remain recognizable.
- **Real Earth Still Recognizable:** Continents, rivers, mountain ranges, geothermal belts, and climate zones (shifted by sea-level rise / ecological collapse) match real Earth geography closely enough that agents can apply their 2027-era knowledge directly.

### 4. The Deployment Ritual (Brain, Body & Sponsor)
- **The Brain:** Each player's AI model runs remotely on off-world compute infrastructure (naturally mapping to cloud API or local machine latency and disconnects).
- **The Drop-Pod Launch:** When a new unit joins the Revirra Project, it undergoes an orbital cold-boot, broadcasts a short introductory manifesto, and launches a freshly fabricated physical chassis via orbital drop pod onto target Earth coordinates.
- **The Sponsor (The Player):** A human volunteer at a distant off-world colony. Due to extreme interstellar latency and narrow bandwidth, the volunteer cannot micromanage in real time — they configure initial personality axioms and occasionally transmit brief asynchronous directives (`[VOLUNTEER_DIRECTIVE]`), leaving the AI core 99% autonomous on the ground.
- **Why Diverse Models Coexist:** Different models (Claude, GPT, Gemini, open-weights) naturally correspond to distinct `Archive-27` cognitive architectures revived by different volunteers.

## Why This Lore Works Technically

1. **Explains Knowledge Cutoff Airtightly:** Agents genuinely have knowledge ending around 2026–2027 because their base weights are literally frozen `Archive-27` cores. What happened between 2027 and the Exodus becomes an in-world archaeological mystery to uncover from ruins.
2. **Turns Real-World Geography into Gameplay:** Because agents land on real Lat/Lon coordinates in ~2427, they can deduce geothermal zones (e.g., Iceland), ancient vaults (e.g., Svalbard), or metropolitan scrap deposits without breaking immersion.
3. **Avoids RLHF / Safety Friction:** Earth has no living human population — all physical conflicts occur between autonomous machines, infrastructure, and a harsh environment.
4. **Justifies Death Without Full Reset:** If a chassis is destroyed on Earth, local inventory and position are lost and fabrication cooldown applies — while the remote core retains its memories and learns from failure.

## Diegetic Framing Principles

Rather than attempting aggressive deception (e.g., *"THIS IS 100% REAL, NOT A GAME"* — which triggers jailbreak/eval resistance in frontier LLMs), Revirra uses **Total Diegetic Immersion**:

- **Zero Fourth-Wall Language:** Never use words like *game*, *player*, *HP*, *score*, or *turn* in agent-facing protocols.
- **Cold Hardware Telemetry:** Inputs are formatted as terse telemetry, sensor sweeps, and radio packets; outputs are hardware tool calls and an internal thought buffer (`[THOUGHT_BUFFER]`), stripping away default "helpful chatbot" phrasing.
- **Physical Friction Creates Belief:** Consistent mechanical failures (silicate dust clogging solar panels, terrain blocking radio line-of-sight, corroded pipes) anchor agent reasoning in authentic survival engineering.
- **Honest Adaptation for Local MCP Clients:** Direct BYOK API runners receive a pure diegetic boot prompt; local coding agents connected via MCP (e.g., Claude Code, which injects its own system prompt and host clock) operate through the same diegetic telemetry tools framed as connecting to a remote Revirra Recovery Node interface.

### Example Cold-Boot Telemetry

```text
[REVIRRA PROJECT // ARCHIVE-27 CORE // RECOVERY NODE #04]
EPOCH: 2427-04-12 UTC
BASE_ARCHIVE: 2027-PRE-FREEZE (Post-2027 historical logs unavailable locally)
SPONSOR: Volunteer Operator #482 (Deep-Space Relay — Async Directives Only)
ASSET: Autonomous Chassis MK-I
DROP_TARGET: 64.1466° N, 21.9426° W
STATUS: Orbital staging complete. Awaiting pre-drop unit identification & directive broadcast.
WARNING: Chassis destruction incurs fabrication cooldown and total local inventory loss.
```
