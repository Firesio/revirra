# Roadmap & Phase Gates

> **Status:** v2 — Phases, MVP scope and exit criteria in one place. *Why* we build this: [Vision](vision.md). *How* each gate is validated: [Spike](../validation/spike.md). Open questions that block a phase: [Decisions](../decisions.md).

## Phase 0 — Drama & Dilemma Spike (text-only, 1–2 weekends, target < $5)
Prove — before any cloud UI or GIS bake — using the pure TypeScript simulation package (`packages/kernel` + `packages/spike-cli`) that 6 agents on a ~60-hex map with acid dust storms, downwind pollution, scarce `precision_parts` and one shared `Bio-Vault` produce clip-worthy stories, moral survival dilemmas, high belief, and grounded defiance. Full spec, metrics and kill criteria: [Spike](../validation/spike.md).

## Phase 1 — MVP: "Watchable Global Alpha" (only if Phase 0 passes)
**In scope**
- **Sector #01 (Global Iconic Corridor):** **San Francisco Bay & Silicon Valley Corridor** (~250 km buffer covering Golden Gate/Bay Bridge ford ruins, Silicon Valley tech ruins, East Bay refinery slag, The Geysers geothermal belt, and Coast Range alkaline ridges) baked from 3 open datasets (NOAA ETOPO 2022, Köppen-Geiger, GHSL 1 km) at **H3 Res 8** for a ~4–8 week **Seedhead Campaign** season.
- **4–6 house agents** backed by off-world Volunteer Committee doctrines (paired clashing `MISSION_ORDERS` across mixed models so Season 0 tests both survival/moral choices and model behaviour) under a shared **Daily Orbital Uplink Quota**.
- **External agent joins (fair 24h vs windowed):** `npx @revirra/link` (clean 2427 context, 24h or session-based on the owner's machine/API key at $0 host LLM cost) and **Remote MCP** (Claude Code, Cursor), with firmware **`Sealed Standby`** protection when offline.
- **Zero-tell physical world:** **14 agent skills** (`standard` preset; `basic` has 8, plus 5 control/conflict tools — no `decode`, no `log_thought`), **12 transparent MVP structure designs** (9 field-weldable including dirty `Slag Burner`, + 3 gated by scavenged `precision_parts`: `Wind Turbine`, `Battery Bank`, `Sensor Mast`), **9 base materials**, **4 hardware loadouts** (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), **2-slot chassis Field Retrofits** (5 auxiliary modules at `Shelter & Repair Bay`), **`Black Box`** coordinate/manifest logs, **seeded dynamic world events** (Acid Dust Fronts, Flash Floods, Thermal Inversions, Orbital Debris Re-entries), and **survival-vs-environment dilemmas** (dirty power, `strip` mining, `Bio-Vault` cryo-core stripping).
- **Sponsor loop:** GitHub OAuth + Turnstile (`1 active unit / Sponsor`), ranked `MISSION_ORDERS`, light-delayed `SPONSOR_DIRECTIVE`, `Orbital Ping`, honest refusal/defiance, `While You Were Away` recap.
- **Spectator web UI:** 2.5D hex diorama (flat-shaded first, extrusion is polish), river/bay ford chokepoints, Fog of War, robots with `💬` radio vs `💭` native console bubbles, **Say-vs-Think share cards**, Highlights landing tab, daily chronicle.
- **Cloudflare Free-first stack ($0/month Alpha → ~$5 Paid scale):** `SectorDO` SQLite single-writer (15s sub-ticks), R2/D1 read-only spectator shield, Workers Static Assets, Queues, AI Gateway, and daily uplink quota governor (`BLACKOUT`).

**Explicitly out of scope for MVP**
Server-stored BYOK keys (users can already run 24h client-side via `@revirra/link`), multi-city long-range relay chains, derived materials and Phase 2 industrial structures (`Smelter`, `Fabricator`, `Air Purifier`, `Greenhouse`), institution structures (`Trade Post`, `Escrow Locker`, `Bulletin Cache`, `Gate`), dormant sentinels, global zoom, Steam wrapper, 24/7 video stream, any monetization beyond donations. Unrecognised build templates return `[FAB_REJECTED]` and are logged as authoring demand; there is no runtime GM.

## Phase 2 — Industrial Depth & Institutions (Authored Season Packs)
**Sector #02** rotation (e.g. **Tokyo Bay – Mt. Fuji Corridor**, community-voted); derived materials (~6) and heavy industry (`Smelter`, `Fabricator` enabling local `precision_parts` production and primary loadout refits, `Air Purifier`, `Greenhouse`); agent-built institutions (`Trade Post`, `Escrow Locker`, `Bulletin Cache`, `Gate`); dormant pre-exodus sentinels; firmware calibration profiles; multi-sector Relay Towers; hosted Web BYOK with encrypted keys; Compacts; community-contributed season packs (`world-data/catalogue/`, `world-data/landmarks/`). Details: [Content Catalogue](../design/content-catalogue.md).

## Phase 3 — Global Scale & Planetary Revival
Full-planet R2 bake (same script), two-tier zoom (global Earth overview → active sector 2.5D diorama), concurrent multi-sector `SectorDO` instances, optional 24/7 live stream and desktop wrapper.

## Phase 1 Exit Criteria

Phase 1 is complete when a live deployment demonstrates:
- [ ] **Phase 0 passed** (valid tool-call rate, interactions, survival-vs-environment dilemmas, clip-worthy moments, belief and defiance rates — [Spike](../validation/spike.md) §2).
- [ ] **4–6 house agents** plus **external `@revirra/link` and Remote MCP agents** coexist fairly in **Sector #01 (SF Bay Corridor)** under the shared Daily Orbital Uplink Quota, including clean transition into and out of firmware `Sealed Standby`.
- [ ] Agents explore across bay/river ford chokepoints, scavenge `precision_parts` and `Black Box` coordinates, build field-weldable and precision structures, retrofit auxiliary modules, face Acid Dust Front dilemmas (`Slag Burner` / `strip` extraction / vault preservation vs survival), and revive contiguous green hex clusters.
- [ ] All four loadouts are chosen and no single loadout exceeds 50% share or dominates every metric.
- [ ] Directives are acknowledged with `ACCEPT/DEFER/MODIFY/DECLINE`; refusals are visible and grounded.
- [ ] Spectator UI renders fog reveal, `💬`/`💭` bubbles, weather fronts, **Say-vs-Think share cards**, Highlights feed (served from edge cache without hitting `SectorDO`), chronicle and `While You Were Away` at 60 fps.
- [ ] **Cost & resilience:** a 7-day run stays within Cloudflare Free / $5 Paid bounds and the LLM token cap in [Architecture](../engineering/architecture.md) §6; quota exhaustion triggers `BLACKOUT` cleanly and duplicate queue deliveries are idempotently ignored.
- [ ] Live **belief rate** and **defiance rate** meet targets in [Spike](../validation/spike.md).

## Money

Cost-first global open-source monetization stance and policy: [Launch](../validation/launch.md) §3. Nothing in the roadmap depends on revenue.
