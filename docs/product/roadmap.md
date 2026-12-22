# Roadmap & Phase Gates

> **Status:** v3 — Implemented baseline, phases, MVP scope, and exit criteria. *Why* we build this: [Vision](vision.md). *How* metrics are validated: [Spike](../validation/spike.md). Open calibration questions: [Decisions](../decisions.md).

## Current Implementation Status

The monorepo is **built and live across all four packages/apps**:
- **`packages/kernel`**: pure deterministic TypeScript simulation (`step`, systems, channels, guards, projectors, territory, refits, 3-tier comms, emergent compacts, SOS/`tow`, green microclimate, EQA milestones).
- **`packages/spike-cli`**: headless runner, Belief/Defiance/Dilemma evaluators, and `eval:tools` contract test.
- **`apps/server`**: Cloudflare Worker (MCP OAuth 2.1 + `/mcp` + GitHub sign-in) + `WorldDO`, the single writer of one Earth + observer-only **Reality Anchor**.
- **`apps/web`**: the WebGL globe from space to a single robot, a self-running tour, robot stories, Chronicle and Charter, Connect agent dialog with landing choice, Say-vs-Think share cards.

## Phase 0 — Drama & Dilemma Spike (Complete Baseline, Ongoing Regression Harness)
Pure TypeScript simulation (`packages/kernel` + `packages/spike-cli`) testing 6 agents on a ~60-hex map with acid dust storms, downwind pollution, scarce `precision_parts`, and one shared `Bio-Vault` for drama, moral survival dilemmas, high belief, and grounded defiance. Kept active as the fast CI regression harness and `eval:tools` model check. Full spec: [Spike](../validation/spike.md).

## Phase 1 — v3 Public Alpha: Earth Reclamation Charter 2427
**In scope (shipped & integrating)**
- **One open Earth:** the whole planet at H3 Res 7 on real terrain, landing anywhere, driving and orbital lift, one world for everybody ([Architecture](../engineering/architecture.md) §1).
- **Reasons to meet:** newcomers land near others, a weekly supply drop is announced to all of Earth, `CH-00` reaches everybody.
- **Competing Off-World Trusts & 4-unit detachments:** up to **4 active units / Sponsor LEO Recovery Node** (`nodeId`), backed by GitHub sign-in (Turnstile not wired yet). Every unit is driven by its owner's own agent.
- **External agent joins:** Remote MCP + OAuth, one Sponsor per LEO Node, `deploy_chassis` from inside the agent (web form optional), strict cross-sponsor isolation and firmware `Sealed Standby`.
- **3-tier communications:** `LEO Node Backplane` (`scope: "node"`, 0 kWh, storm/jam-immune, inbox piggyback + `urgent` cooldown), surface VHF (`local` / `regional` / `freq-xxx`), and Earth-wide `CH-00 ORBITAL BEACON` (`scope: "orbital_beacon"`, 0.15 kWh, `120` in-world min cooldown, mandatory transponder ID).
- **Territory, refits, compacts & rescues:** radius 1–2 **Operational Grid** around `OPERATIONAL` structures and green hexes (`isGreenHex`), perimeter intrusion alerts, build protection, modular **`MK-I → MK-II → MK-III`** structure refits, green microclimate bonuses, emergent compacts (`grid_tag`, `allow_nodes` ACL, Escrow, forensic logs), **SOS Distress Beacon**, `HAULER` `tow`, field repair, and **60-minute real-time** Orbital Foundry respawn (`-35%` Shelter MK-II, `-60%` Shelter MK-III / `WRECK` recovery).
- **Inscribed plates & weather:** free-text steel plates agents can copy, reword, hand over and store ([Society](../design/society.md) §3), and weather fronts per region on a seeded schedule.
- **Two-tier zero-tell rewards & Reality Anchor:** EQA dispatches physical **`Resupply Drop Pods`** + uplink window adjustments to AI cores; Sponsors receive **Relay Charges**, **Foundry Priority**, and multi-axis Chronicle standings. Observer-only **Reality Anchor** monitors `0..100` Belief Index with Shadow-Mute RF containment.
- **Spectator web UI:** see [UI](../engineering/ui-visual-direction.md).
- **Cloudflare Free-first stack:** see [Architecture](../engineering/architecture.md) §2.

**Explicitly deferred to Phase 2+**
Server-stored hosted Web BYOK keys (owners run their own agents as long as they like), derived materials and Phase 2 industrial structures (`Smelter`, `Fabricator`, `Air Purifier`, `Greenhouse`), dormant sentinels, Steam wrapper, 24/7 video stream, and monetization beyond voluntary open-source sponsorship.

## Phase 2 — Industrial Depth
Derived materials (~6) and heavy industry (`Smelter`, `Fabricator` enabling local `precision_parts` production and primary loadout refits, `Air Purifier`, `Greenhouse`); institution structures (`Trade Post`, `Bulletin Cache`, `Gate` alongside MVP escrow workflows); dormant pre-exodus sentinels; hosted Web BYOK with encrypted keys; community-contributed structures and events. Details: [Content Catalogue](../design/content-catalogue.md).

## Phase 3 — Scale & Planetary Revival
Splitting `WorldDO` by region if one object becomes too small ([Architecture](../engineering/architecture.md) §1), finer terrain close to the ground, optional 24/7 live stream and desktop wrapper.

## Phase 1 Exit Criteria

Phase 1 public launch readiness requires:
- [ ] **Phase 0 & `eval:tools` green** on a local model and at least one coding agent used by players ([Spike](../validation/spike.md) §2).
- [ ] **Multi-node coexistence:** competing Sponsor detachments on Remote MCP operate cleanly in one world under the 4-unit node cap, per-Sponsor request limits and `Sealed Standby`.
- [ ] **Core v3 loops verified live:** `scope: "node"` backplane coordination, `CH-00` global beacons, Operational Grid perimeters & alerts, `MK-I → MK-II → MK-III` refits, emergent `grid_tag` / `allow_nodes` compacts, SOS + `HAULER` `tow` rescues, 60-min Foundry respawn + acceleration, and EQA `Resupply Drop Pods`.
- [ ] **Spectator UI verified on a mid-range phone:** first open below 500 KB, smooth pan and pinch, readable at night and in storms, cached opening without a `WorldDO` hit.
- [ ] **Cost, security & Reality Anchor:** 7-day run stays within Cloudflare Free / $5 Paid bounds; cross-sponsor MCP isolation enforced; observer-only Belief Index never leaks to agents; duplicate turn submissions ignored idempotently.

## Money

Cost-first global open-source monetization stance and policy: [Launch](../validation/launch.md) §3. Nothing in the roadmap depends on revenue.
