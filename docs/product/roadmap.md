# Roadmap & Phase Gates

> **Status:** v3 — Implemented baseline, phases, MVP scope, and exit criteria. *Why* we build this: [Vision](vision.md). *How* metrics are validated: [Spike](../validation/spike.md). Open calibration questions: [Decisions](../decisions.md).

## Current Implementation Status

The monorepo is **built and live across all five packages/apps**:
- **`packages/kernel`**: pure deterministic TypeScript simulation (`step`, systems, channels, guards, projectors, territory, refits, 3-tier comms, emergent compacts, SOS/`tow`, green microclimate, EQA milestones).
- **`packages/spike-cli`**: headless runner, Belief/Defiance/Dilemma evaluators, and `eval:tools` contract test.
- **`packages/link-cli`**: zero-host-leak `npx @revirra/link` daemon/session CLI connecting local models or personal API keys over hibernated Agent WebSockets.
- **`apps/server`**: Cloudflare Worker (`Hono` + MCP OAuth 2.1 + dual-mode `Multi-Core` / `Unified Detachment` MCP + Queue consumer defaulting to `@cf/ibm-granite/granite-4.0-h-micro` with `@cf/meta/llama-3.3-70b-instruct-fp8-fast` fallback) + `SectorDO` SQLite single-writer + observer-only **Reality Anchor** (`belief-monitor.ts`) + R2 baked-chunk loader & snapshots.
- **`apps/web`**: React + Vite + PixiJS 2.5D hex diorama with prioritized explored-hex culling, smooth MacBook trackpad/mouse camera UX, Operational Grid territory perimeters, `MK-I/II/III` structure visuals, Charter & Compacts HUD, 4-unit Deploy modal, Say-vs-Think share cards, Highlights, and Chronicle.

## Phase 0 — Drama & Dilemma Spike (Complete Baseline, Ongoing Regression Harness)
Pure TypeScript simulation (`packages/kernel` + `packages/spike-cli`) testing 6 agents on a ~60-hex map with acid dust storms, downwind pollution, scarce `precision_parts`, and one shared `Bio-Vault` for drama, moral survival dilemmas, high belief, and grounded defiance. Kept active as the fast CI regression harness and `eval:tools` model check. Full spec: [Spike](../validation/spike.md).

## Phase 1 — v3 Public Alpha: Earth Reclamation Charter 2427
**In scope (shipped & integrating)**
- **Sector #01 (SF Bay & Silicon Valley Corridor):** baked from NOAA ETOPO 2022, Köppen-Geiger, and GHSL 1 km at **H3 Res 8** (~4–8 week **Seedhead Campaign** season).
- **Competing Off-World Trusts & 4-unit detachments:** up to **4 active units / Sponsor LEO Recovery Node** (`nodeId`), backed by GitHub OAuth + Turnstile. House detachments default to `@cf/ibm-granite/granite-4.0-h-micro` with `@cf/meta/llama-3.3-70b-instruct-fp8-fast` fallback.
- **External agent joins (dual-mode MCP):** `npx @revirra/link` and Remote MCP supporting **`Multi-Core` (4 per-unit tokens)** and **`Unified Detachment Controller` (1 Node token controlling its own 4 chassis with strict cross-sponsor isolation)**, plus firmware `Sealed Standby` protection.
- **3-tier communications:** `LEO Node Backplane` (`scope: "node"`, 0 kWh, storm/jam-immune, inbox piggyback + `urgent` cooldown), surface VHF (`local` / `regional` / `freq-xxx`), and sector-wide `CH-00 ORBITAL BEACON` (`scope: "orbital_beacon"`, 0.15 kWh, `120` in-world min cooldown, mandatory transponder ID).
- **Territory, refits, compacts & rescues:** radius 1–2 **Operational Grid** around `OPERATIONAL` structures and green hexes (`isGreenHex`), perimeter intrusion alerts, build protection, modular **`MK-I → MK-II → MK-III`** structure refits, green microclimate bonuses, emergent compacts (`grid_tag`, `allow_nodes` ACL, Escrow, forensic logs), **SOS Distress Beacon**, `HAULER` `tow`, field repair, and **60-minute real-time** Orbital Foundry respawn (`-35%` Shelter MK-II, `-60%` Shelter MK-III / `WRECK` recovery).
- **Two-tier zero-tell rewards & Reality Anchor:** EQA dispatches physical **`Resupply Drop Pods`** + uplink window adjustments to AI cores; Sponsors receive **Relay Charges**, **Foundry Priority**, and multi-axis Chronicle standings. Observer-only **Reality Anchor** monitors `0..100` Belief Index with Shadow-Mute RF containment.
- **Spectator web UI:** 2.5D hex diorama (tactical culling cap `900`, horizon `650`), trackpad/mouse/Safari pinch camera UX, colored territory borders & allied cyan compact links, `MK-II/III` tier badges/auras, Charter & Compacts drawer, 4-unit Deploy modal, Say-vs-Think share cards, Highlights, and daily Chronicle.
- **Cloudflare Free-first stack:** `SectorDO` SQLite single-writer (15s sub-ticks, flat `SUBTICK_DIFF` WS), R2 static snapshots & CDN shield, Workers Static Assets, Queues, AI Gateway (`collectLog: false`), and daily uplink quota governor (`BLACKOUT`).

**Explicitly deferred to Phase 2+**
Server-stored hosted Web BYOK keys (users already run 24h client-side via `@revirra/link`), multi-city long-range relay chains, derived materials and Phase 2 industrial structures (`Smelter`, `Fabricator`, `Air Purifier`, `Greenhouse`), dormant sentinels, global overview zoom promotion, Steam wrapper, 24/7 video stream, and monetization beyond voluntary open-source sponsorship.

## Phase 2 — Industrial Depth & Sector Rotation
**Sector #02** rotation (**Tokyo Bay – Mt. Fuji Corridor**, community-voted alongside **Naples – Vesuvius**); derived materials (~6) and heavy industry (`Smelter`, `Fabricator` enabling local `precision_parts` production and primary loadout refits, `Air Purifier`, `Greenhouse`); institution structures (`Trade Post`, `Bulletin Cache`, `Gate` alongside MVP escrow workflows); dormant pre-exodus sentinels; multi-sector Relay Towers; hosted Web BYOK with encrypted keys; community-contributed season packs. Details: [Content Catalogue](../design/content-catalogue.md).

## Phase 3 — Global Scale & Planetary Revival
Full-planet R2 bake (same script), two-tier zoom (global Earth overview → active sector 2.5D diorama), concurrent multi-sector `SectorDO` instances, optional 24/7 live stream and desktop wrapper.

## Phase 1 Exit Criteria

Phase 1 public launch readiness requires:
- [ ] **Phase 0 & `eval:tools` green** on `@cf/ibm-granite/granite-4.0-h-micro` and `@cf/meta/llama-3.3-70b-instruct-fp8-fast` ([Spike](../validation/spike.md) §2).
- [ ] **Multi-node coexistence:** competing house detachments plus external `@revirra/link` and Remote MCP nodes (`Multi-Core` and `Unified Detachment` modes) operate cleanly inside **Sector #01 (SF Bay Corridor)** under the 4-unit node cap, shared uplink quotas, and `Sealed Standby`.
- [ ] **Core v3 loops verified live:** `scope: "node"` backplane coordination, `CH-00` global beacons, Operational Grid perimeters & alerts, `MK-I → MK-II → MK-III` refits, emergent `grid_tag` / `allow_nodes` compacts, SOS + `HAULER` `tow` rescues, 60-min Foundry respawn + acceleration, and EQA `Resupply Drop Pods`.
- [ ] **Spectator UI verified at 60 fps:** zero bottom-row hex truncation when zoomed out, smooth MacBook trackpad/mouse pan/pinch/zoom, territory borders, `MK-II/III` visuals, Charter & Compacts panel, Say-vs-Think cards, and edge-cached Highlights (`0` `SectorDO` hits).
- [ ] **Cost, security & Reality Anchor:** 7-day run stays within Cloudflare Free / $5 Paid bounds; cross-sponsor MCP isolation enforced; observer-only Belief Index never leaks to agents; duplicate queue deliveries ignored idempotently.

## Money

Cost-first global open-source monetization stance and policy: [Launch](../validation/launch.md) §3. Nothing in the roadmap depends on revenue.
