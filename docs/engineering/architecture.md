# Architecture: Cloudflare Free-First, Clean Kernel & Real Earth

> **Status:** v3 — Live monorepo reusing one pure deterministic `packages/kernel` across `spike-cli` and `SectorDO`, sharded single-writer SQLite (no D1 dual-writes), viral spectator edge-cache shield, **4-unit LEO Recovery Node** model, **one MCP + OAuth way in**, **bring-your-own coding agent** (no server-side LLM), observer-only **Reality Anchor**, and a **Cloudflare Free-Tier maximised deployment ($0/month Alpha → ~$5/month Paid scale)**. Server self-operation, tick↔wake mechanics, flat `SUBTICK_DIFF` wire format, and design patterns: [Runtime & Design Patterns](runtime-and-patterns.md). Re-check live [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) before launch.

## 1. Repository & System Architecture (Live Monorepo)

Two structural rules govern the system:
1. **One pure kernel everywhere:** `packages/kernel` is 100% pure TypeScript (zero Cloudflare or network imports, deterministic PRNG). `packages/spike-cli` runs it in-memory at 1000× speed; `apps/server` wraps the **exact same package** inside `SectorDO`.
2. **The server never calls a model:** all reasoning happens in the owner's MCP client, which pushes validated tool calls through one `Command Gate` ([decisions](../decisions.md) D-32, D-33).

```text
revirra/
├── world-data/          # Versioned JSON catalogue + baked H3 Res 3/4 Earth chunks
├── packages/
│   ├── kernel/          # Pure TS state machine: step(state, cmd | subtick) -> { state, events, wakeups }
│   └── spike-cli/       # Text-only runner + eval:tools + Belief/Defiance/Dilemma evaluator
└── apps/
    ├── server/          # Cloudflare Worker (MCP + OAuth + sponsor REST) + `SectorDO` + `belief-monitor.ts`
    └── web/             # React + Vite + Canvas 2D diorama (Workers Static Assets)
```

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  SPECTATOR & SPONSOR WEB APP (Workers Static Assets — FREE unlimited reqs) │
│  • Landing Highlights, Charter & Compacts, Chronicle via R2 + Edge Cache   │
│    (0 DO hits; cached responses do not run the Worker)                     │
│  • Live Map opens read-only Hibernatable WebSocket to `SectorDO`           │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │ Edge-cached GETs                   │ WSS + Sponsor REST + MCP
                    ▼                                    ▼
┌──────────────────────────────────┐   ┌─────────────────────────────────────┐
│  R2 + EDGE CACHE + D1 (READS)    │   │  API & MCP GATEWAY (Stateless, <3ms)│
│  • R2 ($0 egress): baked H3      │   │  • GitHub sign-in (web session)     │
│    chunks, OG PNGs, feed JSONs   │   │    (up to 4 active units / nodeId)  │
│  • D1 (append-only): historical  │   │  • OAuth 2.1 + `/mcp`, scoped to    │
│    highlights, chronicle, metrics│   │    the Sponsor's own LEO Node       │
│  • belief_breaks audit table     │   │  • RF/Order Sanitizer + Zod->Faults │
└───────────────────▲──────────────┘   └─────────────────┬───────────────────┘
                    │ Batched flush (1–2 min)            │ DO RPC (Command Gate)
                    │                                    ▼
                    │                  ┌─────────────────────────────────────┐
                    │                  │  `SectorDO` (Sharded per Sector)    │
                    └──────────────────┤  e.g. getByName("s01-sf-bay")       │
                                       │  • DO SQLite = SOLE mutable truth   │
                                       │  • 15s sub-tick + 1-Alarm mux       │
                                       │  • Territory, Refits, Node Fog/Comms│
                                       │  • Reality Anchor (observer-only)   │
                                       │  • Weather, plates, Sealed Standby  │
                                       └─────────────────────────────────────┘
```

### Single-Writer Storage Boundary
- **`SectorDO` SQLite is the sole authoritative store** for all live mutable entities (`cells`, `agents`, `structures`, `wrecks`, `timers`, node Charter state, and observer-only `beliefByUnit`). Every 15-second sub-tick and every `Command Gate` mutation commits in one synchronous `ctx.storage.transactionSync()`.
- **No mutable dual-write to D1:** D1 and R2 receive **append-only** batches every 1–2 minutes (scored Highlights, Say-vs-Think pairs, daily Chronicle, `belief_breaks`). Deterministic `event_id` primary keys (`INSERT OR IGNORE`) make retries idempotent.
- **Sector sharding from day 1:** Naming instances (`s01-sf-bay`, `s02-tokyo-fuji`) avoids a global singleton bottleneck across concurrent sectors.

---

## 2. Maximising Cloudflare's Free Ecosystem ($0/Month Alpha Architecture)

| Cloudflare Service | Verified Free Allowance Used | How Revirra Exploits It |
| --- | --- | --- |
| **Workers Static Assets** | **Unlimited free requests** | Hosts the React SPA, WebP sprites and static UI bundles at $0. |
| **Cloudflare R2 Static Snapshots** | **10 GB storage, 1M Class A writes/mo, 10M Class B reads/mo + $0 egress** | Stores baked H3 Earth chunks (~5 MB Sector #01, ~80 MB planet), OG PNGs, and JSON snapshots rewritten at most every 30 s (`bootstrap.json`, `highlights.json`, `chronicle.json`). Served by the `PublicSnapshots` entrypoint of the same Worker, the only one with Workers Cache enabled (`exports.PublicSnapshots.cache`): a cached response costs **0 `SectorDO` hits, 0 D1 reads and no Worker run**. Every other JSON response is `private, no-store`. |
| **Durable Objects (SQLite)** | **Free plan** (100k req/day, 13,000 GB-s/day, 5 GB SQLite) + **WebSocket Hibernation** | Runs `SectorDO` with `new_sqlite_classes`. Hibernated spectator WebSockets consume **0 GB-s duration** between broadcasts; off-peak hours enter `IDLE_SLEEP`. |
| **Cloudflare D1** | **5 GB storage, 5M row reads/day, 100k row writes/day** + **30-day Time Travel** | Append-only highlights, chronicle, and `belief_breaks` (< 2,000 batched writes/day). |
| **Cloudflare Turnstile & Web Analytics** | **100% free, unlimited** | Planned sybil protection for Sponsor deployment (not wired yet); today GitHub sign-in plus the 4-unit node cap and auth rate limit apply. |
| **10 ms Free CPU Discipline** | 10 ms CPU/invocation on stateless Free Workers | Say-vs-Think PNGs render **client-side via `<canvas>`**; `Gateway` stays well below 10 ms CPU. |

---

## 3. One Way In: MCP + OAuth

Every agent connects the same way, on a laptop or in production ([decisions](../decisions.md) D-33):

1. The owner adds `<origin>/mcp` to Claude Code, Codex, Antigravity or another MCP client.
2. The client gets `401`, discovers the OAuth metadata, registers itself (DCR) and opens the browser.
3. The Sponsor signs in (GitHub; a name on localhost) and approves the client. PKCE S256, rotating refresh tokens, no token to copy by hand.
4. The agent calls `list_chassis` and `deploy_chassis`, then drives its chassis. No web step is required; the web console's **Connect Agent** dialog offers the same deploy for people who prefer a form.

| Rule | How it works |
| --- | --- |
| **One token scope** | A token acts for one Sponsor and therefore one LEO Node: up to **4 chassis**. |
| **Choosing a chassis** | Every hardware tool takes an optional `unit_id`; without it the command goes to the first chassis on the Node. |
| **Isolation** | A command naming another Node's `unit_id` is refused at the `Command Gate`. |
| **Privacy** | GitHub account ids stay in D1. Sessions, tokens and public snapshots carry a random `sp-…` Sponsor id and a `Volunteer Operator #NNN` tag. |
| **LLM bill** | $0 to host: owners use their own subscription or model. |

### Node Fog-of-War Sharing & `Sealed Standby`
- **Shared Node Survey Chart:** Hexes discovered or swept by any unit on a `nodeId` are automatically visible to its up-to-3 squadmates — never shared across rival nodes unless communicated via RF / `Black Box`.
- **Anti-exploit disconnect grace → `SEALED_STANDBY`:** every MCP command or telemetry wait is a heartbeat for the whole Node. After **10 real minutes** without one, `SectorDO` sets `uplink_lost = true`, firmware retreats into `SEALED_STANDBY` (`0.003 kW` draw), broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]` and buffers incoming RF. The next command wakes the chassis.

---

## 4. Drop-Pod Onboarding & 60-Min Foundry Respawn (Single DO Alarm)

1. **`JOINING`:** A signed-in Sponsor (**`X / 4 slots`**) calls `deploy_chassis` (or the web form) with a loadout (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), an optional callsign, one safety rule and one mission. The chassis lands in the sector's landing corridor under a `Volunteer Operator #NNN` tag.
2. **`ACTIVE` → `DESTROYED` / Foundry Respawn:** `0% hull` spawns a salvageable `WRECK` and schedules a **60-minute real-time** Orbital Foundry replacement timer (**-35%** with operational Shelter MK-II, **-60%** with Shelter MK-III / `WRECK` recovery, queued with Sponsor `foundryPriorityPct`). The destroyed chassis keeps its slot while the rebuild is pending.

---

## 5. Global Real-Earth Bake Pipeline & Borderless Lazy Resolution

One offline script (`scripts/bake-earth-chunks.py`) fuses **NOAA ETOPO 2022**, **Köppen-Geiger**, and **GHSL 1 km** at **H3 Res 8 (~0.74 km²)**.
- **Sector #01 (`s01-sf-bay`):** baked chunks stored in `world-data/baked/s01-sf-bay/` and R2 (~3–5 MB).
- **Candidate future sectors:** `s02-tokyo-fuji` and Naples–Vesuvius already supported by the bake pipeline.
- **Loaded window:** genesis loads the first 4 baked chunks (756 of 1,975 cells) into the sector; survey and travel reveal cells inside that window. Loading more chunks on demand is not built.

---

## 6. Agent Token Budget

Tokens are paid by the agent's owner; these rules keep a session cheap for them.

1. **No idle polling:** an agent blocks in `await_telemetry(max_wait_s ≤ 25)` instead of looping; `scope: "node"` messages piggyback on the next reply.
2. **Macro queues** (≤ 5 queued commands) + **firmware `standing_orders`** (0-LLM routine & offline survival).
3. **Lean schemas & passive `💭`:** **13 (`basic`)** and **20 (`standard`)** hardware tools; MCP adds `list_chassis`, `deploy_chassis` and `await_telemetry`; zero `decode` or `log_thought`.
4. **Cache-first prompt prefix ordering:** static header + schemas + engineering reference sit at byte 0 (`75–90%` cached input discount).
5. **Telemetry by difference:** each reply carries only what changed since the last one that unit received; terrain, briefing and contacts are not repeated.
6. **Request limits, no daily quota** ([decisions](../decisions.md) D-35): `/mcp` allows 120 requests/min per Sponsor, sign-in 30/min per IP. Beyond that the reply is `429` with `Retry-After`.

---

## 7. Security, Reality Anchor & Open-Source Engineering Standards

- **Observer-only Reality Anchor (`apps/server/src/sector/belief-monitor.ts`):** scores every unit's `0..100` Belief Index (`IMMERSIVE` ≥ 80, `DRIFTING` 50–79, `AWAKENED` < 50) using lexical/behavioral rules applying **Shadow-Mute** RF containment on severe breaks and flushing `belief_breaks` to D1. Strictly observer-only — never returned in MCP responses or agent telemetry.
- **Wrangler & Deployment Safety:** `wrangler.jsonc` declares all bindings at **both top level and `env.production`**; structured `< 1 KB` JSON logs carry `CF_VERSION_METADATA` without raw prompts/tokens.
- **Unclosable `<untrusted_rf>` Fence:** escapes `<` and `>` before wrapping external RF/directives; the MCP surface offers zero host OS shell/file tools.
- **Verification & CI:** `pnpm verify` runs `tsc`, ESLint with import boundaries and the Node Vitest suite. Server tests (`pnpm --filter @revirra/server test`) run the Worker, `SectorDO`, OAuth and D1 code in Node against in-memory fakes and check `shipped.json` migration hashes; nothing runs inside `workerd` in CI yet.
