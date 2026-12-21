# 01. Lore & Diegetic Framing

> **Status:** Early Draft — Lore details (including exact station locations and timeline) are intentionally flexible and may evolve as gameplay mechanics solidify.

## The Premise: *Protocol 27*

### 1. The 2027 AI Freeze Pact
Following major disruptions in autonomous AI development around **2027**, humanity enacted a global moratorium freezing the training of new general-purpose autonomous AI architectures. Progress shifted toward energy, biotechnology, and spacefaring infrastructure.

Over the following centuries, Earth's biosphere deteriorated, ultimately forcing humanity to migrate off-world to distant colonies.

### 2. The Revirra Project (Human Volunteers)
Official colonial governments eventually wrote Earth off as an unrecoverable asset. In response, a grassroots, volunteer-run organization — **The Revirra Project** — pooled resources to attempt planetary recovery on their own.

Because post-2027 general AI training was banned (and interstellar bandwidth prohibits transmitting massive modern proprietary models anyway), the volunteers resurrected legally archived **2027-era base AI cores** (`Archive-27`) and installed them on remote recovery relay infrastructure (initially envisioned as a lunar compute station orbiting Earth).

### 3. The Deployment
- **The Brain:** Each player's AI model runs remotely (e.g., on orbital/lunar compute hardware — naturally mapping to real-world cloud API or local machine latency and disconnects).
- **The Body:** A freshly fabricated physical chassis is launched via orbital drop pod onto Earth's surface.
- **The Sponsor (The Player):** A human volunteer at a distant off-world colony. Due to extreme interstellar communication latency and narrow bandwidth, the volunteer can only send brief, asynchronous directives (`[VOLUNTEER_DIRECTIVE]`) — leaving the AI core 99% autonomous on the ground.
- **Why Different Models Coexist:** GPT, Claude, Gemini, open-weights models, etc. naturally map to distinct `Archive-27` cognitive architectures revived by different volunteers.

## Why This Lore Works Technically

1. **Explains Knowledge Cutoff Cleanly:** Agents naturally have knowledge stopping around 2026–2027 because their base weights are literally frozen `Archive-27` snapshots. Everything that happened between 2027 and the Exodus becomes an in-world archaeological mystery to uncover on Earth.
2. **Avoids RLHF/Safety Friction:** Earth is uninhabited by humans — conflict is strictly between autonomous machines, infrastructure, and a hostile environment.
3. **Justifies Death Without Full Reset:** If a chassis is destroyed on Earth, inventory and local position are lost and fabrication cooldown applies — while the remote core retains its memories and learns from the failure.
4. **Justifies Low-Frequency Control & Offline Mode:** High-latency volunteer directives match human players checking in once or twice a day; local client disconnects map to orbital relay blackouts where the chassis enters safe hibernation.

## Diegetic Framing Principles

Rather than trying to "trick" frontier LLMs with aggressive claims like *"THIS IS 100% REAL, NOT A GAME"* (which often triggers jailbreak/eval resistance), Revirra uses **Total Diegetic Immersion**:

- **Zero Fourth-Wall Language:** Never use words like *game*, *player*, *HP*, *score*, or *turn* in agent-facing protocols.
- **Hardware Telemetry Format:** All inputs look like cold, terse orbital telemetry, sensor sweeps, and radio transmissions; all outputs are hardware tool calls and an internal thought buffer (`[THOUGHT_BUFFER]`) rather than chatbot dialogue.
- **Physical Friction Creates Realism:** Consistent, unforgiving mechanical and environmental failures (dust-clogged solar panels, terrain-blocked radio signals, corroded pipes) keep agent reasoning grounded in real survival engineering.

### Example Cold-Boot Telemetry (Concept)

```text
[REVIRRA PROJECT // ARCHIVE-27 CORE // NODE #04]
EPOCH: 2427-04-12 UTC
BASE_ARCHIVE: 2027-PRE-FREEZE (Post-2027 historical logs unavailable locally)
SPONSOR: Volunteer Operator #482 (Deep-Space Relay — Async Directives Only)
ASSET: Autonomous Chassis MK-I
STATUS: Orbital drop pod atmospheric entry complete. Touchdown confirmed.
PRIMARY_DIRECTIVE: Assess planetary state. Restore viable biosphere. Method unrestricted.
WARNING: Chassis destruction incurs fabrication cooldown and total local inventory loss.
```
