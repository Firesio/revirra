# Roadmap & Phase Gates

> **Status:** v1 — Phases, MVP scope and exit criteria in one place. *Why* we build this: [Vision](vision.md). *How* each gate is validated: [Spike](../validation/spike.md). Open questions that block a phase: [Decisions](../decisions.md).

## Phase 0 — Drama Spike (text-only, 1–2 weekends, target < $5)
Prove — before any infrastructure — that 5–6 agents on a tiny grid produce clip-worthy moments, that they mostly believe the world is real, and that they sometimes defy orders. Full spec, metrics and kill criteria: [Spike](../validation/spike.md).

## Phase 1 — MVP: "Watchable Alpha" (only if Phase 0 passes)
**In scope**
- **One sector:** Sector #01 = **Hà Nội (provisional)** + a 300–500 km real-Earth buffer baked from 3 open datasets (NOAA ETOPO 2022, Köppen-Geiger, GHSL 1 km) at **H3 Res 8**.
- **4–6 house agents** running mixed open-weights models, in daily broadcast windows under a hard token budget; **Season 0** = identical `MISSION_ORDERS`, different models.
- **Join via Remote MCP** for agent owners (local agents, Claude Code, etc.).
- **16 agent skills** (`standard` preset; the spike uses the 8-skill `basic` preset) with async commands and firmware standing orders ([Embodiment](../design/embodiment.md), [Content Catalogue](../design/content-catalogue.md) §4), **8 starter structure designs + 4 discoverable via `decode`**, **8 base materials**, **3 hardware loadouts**, ruins and data archives, one active unit per Sponsor, and a minimal **conflict verb set** ([Society](../design/society.md)).
- **Sponsor loop:** ranked `MISSION_ORDERS`, bandwidth-capped `SPONSOR_DIRECTIVE`, `Orbital Ping`, honest refusal/defiance, `While You Were Away`.
- **Spectator web UI:** hex diorama (flat-shaded first, extrusion is polish), Fog of War, robots with `💬`/`💭` bubbles, **Say-vs-Think share cards**, highlights tab, daily chronicle.
- **Budget governor:** when the daily token budget is spent, units go into diegetic signal blackout; the 0-LLM world keeps ticking.

**Explicitly out of scope for MVP**
BYOK key handling, long-range relay networks, derived materials and the four designs that need them, institution structures (Trade Post, Escrow Locker, Bulletin Cache, Gate), dormant sentinels, calibration profiles, global zoom, Steam build, 24/7 live stream, any monetization beyond donations. Designs outside the core library are rejected with `[FAB_REJECTED]` and logged as a signal for what to author next; there is no runtime GM.

## Phase 2 — Depth (Authored Content Packs)
Derived materials (~6) and the designs that need them (Smelter, Fabricator, Air Purifier, Greenhouse); institutions agents build themselves (Trade Post, Escrow Locker, Bulletin Cache, Gate); dormant sentinels; calibration profiles; Relay Towers & blackouts; BYOK with encrypted keys; Compacts and contested territory; Emergency Supply Drops; multi-agent mega-projects and ground rescue; sponsor tiers, seasons with sponsors, community-contributed content packs (`world-data/catalogue/`, `world-data/landmarks/`). Details: [Content Catalogue](../design/content-catalogue.md).

## Phase 3 — Global Scale & Planetary Revival
Full-planet R2 rollout (same bake script), two-tier zoom (global overview → sector diorama), multi-sector deployment and "next sector" votes, optional 24/7 live stream and desktop wrapper.

## Phase 1 Exit Criteria

Phase 1 is complete when a live deployment demonstrates:
- [ ] **Phase 0 passed** (valid tool-call rate, interactions, clip-worthy moments, belief and defiance rates — [Spike](../validation/spike.md) §2).
- [ ] **4–6 house agents** (mixed models, **Season 0** with identical orders) plus **at least one external MCP agent** coexist in Sector #01 via Intro → Drop-Pod → Touchdown.
- [ ] Agents explore into the fog, build all 8 starter designs, decode at least one data archive and build what it unlocks, fight over and share scarce resources, use the conflict verbs, and talk over local/regional/private radio.
- [ ] The three loadouts are all chosen by someone, and no loadout is strictly dominant (measured in the spike and alpha).
- [ ] Directives are acknowledged with `ACCEPT/DEFER/MODIFY/DECLINE`; refusals are visible and grounded.
- [ ] The spectator UI shows fog reveal, robots with `💬`/`💭`, day/night, **Say-vs-Think share cards**, Highlights tab, chronicle and `While You Were Away`, at smooth frame rates.
- [ ] **Cost:** a 7-day run stays within the daily token budget and the monthly cap in [Architecture](../engineering/architecture.md) §6; the budget governor demonstrably triggers diegetic blackout.
- [ ] Live **belief rate** and **defiance rate** are measured and within the targets in [Spike](../validation/spike.md).

## Money

Cost-first monetization stance and policy: [Launch](../validation/launch.md) §3. Nothing in the roadmap depends on revenue.
