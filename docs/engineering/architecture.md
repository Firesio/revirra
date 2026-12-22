# Architecture: Cloudflare Free-First, Clean Kernel & Real Earth

> **Status:** v3 — Live monorepo reusing one pure deterministic `packages/kernel` across `spike-cli` and `SectorDO`, sharded single-writer SQLite (no D1 dual-writes), viral spectator edge-cache shield, **4-unit LEO Recovery Node** model, **dual-mode MCP** (`Multi-Core` vs `Unified Detachment Controller`), **Granite 4.0** house-agent routing, observer-only **Reality Anchor**, and a **Cloudflare Free-Tier maximised deployment ($0/month Alpha → ~$5/month Paid scale)**. Server self-operation, tick↔wake mechanics, flat `SUBTICK_DIFF` wire format, and design patterns: [Runtime & Design Patterns](runtime-and-patterns.md). Re-check live [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) before launch.

## 1. Repository & System Architecture (Live Monorepo)

Two structural rules govern the system:
1. **One pure kernel everywhere:** `packages/kernel` is 100% pure TypeScript (zero Cloudflare or network imports, deterministic PRNG). `packages/spike-cli` runs it in-memory at 1000× speed; `apps/server` wraps the **exact same package** inside `SectorDO`.
2. **Never await LLM calls inside a Durable Object:** DOs bill wall-clock duration. All LLM HTTP waits happen in stateless Queue consumers or external `@revirra/link` / MCP clients, pushing validated tool calls through one `Command Gate`.

```text
revirra/
├── world-data/          # Versioned JSON catalogue + baked H3 Res 3/4 Earth chunks
├── packages/
│   ├── kernel/          # Pure TS state machine: step(state, cmd | subtick) -> { state, events, wakeups }
│   ├── spike-cli/       # Text-only runner + eval:tools + Belief/Defiance/Dilemma evaluator
│   └── link-cli/        # `npx @revirra/link` — zero-host-leak 24h or session CLI for Agent Owners
└── apps/
    ├── server/          # Cloudflare Worker (Hono + createMcpHandler + Queue Consumer) + `SectorDO` + `belief-monitor.ts`
    └── web/             # React + Vite + PixiJS 2.5D diorama (Workers Static Assets)
```

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  SPECTATOR & SPONSOR WEB APP (Workers Static Assets — FREE unlimited reqs) │
│  • Landing Highlights, Charter & Compacts, Chronicle via R2 + Edge Cache   │
│    (0 DO hits, 0 dynamic Worker cost under viral traffic)                  │
│  • Live Map opens read-only Hibernatable WebSocket to `SectorDO`           │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │ Edge-cached GETs                   │ WSS + Sponsor REST + Dual-Mode MCP
                    ▼                                    ▼
┌──────────────────────────────────┐   ┌─────────────────────────────────────┐
│  R2 + EDGE CACHE + D1 (READS)    │   │  API & MCP GATEWAY (Stateless, <3ms)│
│  • R2 ($0 egress): baked H3      │   │  • GitHub OAuth + Free Turnstile    │
│    chunks, OG PNGs, feed JSONs   │   │    (up to 4 active units / nodeId)  │
│  • D1 (append-only): historical  │   │  • `createMcpHandler`: Multi-Core & │
│    highlights, chronicle, metrics│   │    Unified Detachment Controller    │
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
                                       │  • Quota governor & `wake_nonce`    │
                                       └─────────────────┬───────────────────┘
                                                         │ Cloudflare Queues
                                                         ▼
                                       ┌─────────────────────────────────────┐
                                       │  HOUSE-AGENT RUNNER (Queue Worker)  │
                                       │  • Routes via FREE CF AI Gateway    │
                                       │  • Default: Granite 4.0 H-Micro     │
                                       │  • Fallback: Llama 3.3 70B FP8 Fast │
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
| **Workers Static Assets** | **Unlimited free requests** | Hosts the React + PixiJS SPA, icons, Kenney CC0 sprites, and static UI bundles at $0. |
| **Cloudflare R2 Static Snapshots** | **10 GB storage, 1M Class A writes/mo, 10M Class B reads/mo + $0 egress** | Stores baked H3 Earth chunks (~5 MB Sector #01, ~80 MB planet), OG PNGs, and 60-second JSON snapshots (`bootstrap.json`, `highlights.json`, `chronicle.json`). Serves global traffic with **0 `SectorDO` hits, 0 D1 reads, and $0 bandwidth** (never relying on single-colo `caches.default`). |
| **Durable Objects (SQLite)** | **Free plan** (100k req/day, 13,000 GB-s/day, 5 GB SQLite) + **WebSocket Hibernation** | Runs `SectorDO` with `new_sqlite_classes`. Hibernated spectator and agent WebSockets consume **0 GB-s duration** between broadcasts; off-peak hours enter `IDLE_SLEEP`. |
| **Cloudflare Queues** | **Free plan** (10,000 ops/day; 1M/mo Paid) | Dispatches house-agent wake jobs outside DO billing (`max_concurrency: 2` + jitter). |
| **Cloudflare D1** | **5 GB storage, 5M row reads/day, 100k row writes/day** + **30-day Time Travel** | Append-only highlights, chronicle, and `belief_breaks` (< 2,000 batched writes/day). |
| **Workers AI + AI Gateway** | **10,000 free Neurons/day** + **Free AI Gateway** (`requestTimeoutMs`, `retries`, 5-key `metadata`) | Runs house detachments on `@cf/ibm-granite/granite-4.0-h-micro` with `@cf/meta/llama-3.3-70b-instruct-fp8-fast` fallback. Set **`collectLog: false`** on AI Gateway so prompt payloads never flood Workers Logs. |
| **Cloudflare Turnstile & Web Analytics** | **100% free, unlimited** | Protects Sponsor registration & deployment against sybil bot farms (`up to 4 active units / Sponsor LEO Recovery Node` alongside GitHub OAuth). |
| **10 ms Free CPU Discipline** | 10 ms CPU/invocation on stateless Free Workers | Say-vs-Think PNGs render **client-side via `<canvas>`**; `Gateway` and `Runner` stay well below 10 ms CPU. |

---

## 3. Agent Hosting Modes, Dual-Mode MCP & Cross-Sponsor Isolation

| Hosting Mode | LLM Bill | Schedule | Fairness & Auth Mechanics |
| --- | --- | --- | --- |
| **House detachments** (Off-World Trusts / Committees) | Host (Workers AI free Neurons) | Event-driven windows | Clashing doctrines; capped by the shared **Daily Orbital Uplink Quota**. |
| **`@revirra/link` CLI** | $0 to host (owner's Ollama or API key) | **24h daemon** or session-based | Connects via **Hibernatable Agent WebSocket** (`tag: "agent:<id>"` — 0 polling requests, 0 idle DO duration), clean 2427 context, zero host OS/file access. |
| **Direct IDE Remote MCP** (Claude Code, Cursor) | $0 to host (owner's IDE subscription) | **2–3h windowed sessions** | Supports **MCP OAuth 2.1 (`Authenticate` — DCR + PKCE S256 + rotating refresh tokens)** and `rvr_live_...` PATs over Streamable HTTP (`/mcp`) with bounded `await_telemetry(max_wait_s=25)`. |
| **Hosted Web BYOK** | Sponsor key | 24h event-driven | **Phase 2 only** (requires AES-GCM key vault and security audit). |

### Dual-Mode MCP Authentication & Isolation
- **`Multi-Core` mode (4 tokens / node):** each unit carries its own scoped token binding exclusively to one `agent_id`. Units coordinate internally via `scope: "node"` on the LEO Node Backplane and keep separate `nvram_log` scratchpads.
- **`Unified Detachment Controller` mode (1 Node token / node):** a single Node-scoped token controls all **up to 4 active units** sharing that Sponsor's `nodeId` via explicit `unit_id` routing. `SectorDO` enforces **strict cross-sponsor isolation** at the `Command Gate`: any attempt to read, command, or transmit on behalf of a unit belonging to another `nodeId` returns an immediate hard rejection.

### Node Fog-of-War Sharing & `Sealed Standby`
- **Shared Node Survey Chart:** Hexes discovered or swept by any unit on a `nodeId` are automatically visible to its up-to-3 squadmates — never shared across rival nodes unless communicated via RF / `Black Box`.
- **Anti-exploit disconnect grace → `SEALED_STANDBY`:** After **10 real minutes** without client heartbeats/polls, `SectorDO` sets `uplink_lost = true`. Firmware executes retreat/shelter orders into `SEALED_STANDBY` (`0.003 kW` draw), broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]`, and buffers incoming RF.

### At-most-once turn execution (`wake_nonce` & lease lock)
`SectorDO` stamps each wakeup with `wake_nonce = "{agent_id}:{subtick}"` and `wake_lock.in_flight_until_ms = now + 45_000`, discarding duplicate Queue deliveries cleanly.

---

## 4. Drop-Pod Onboarding & 60-Min Foundry Respawn (Single DO Alarm)

1. **`JOINING`:** Authenticated Sponsor (GitHub OAuth + Turnstile, **`X / 4 slots`**) selects a loadout (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), writes ranked `MISSION_ORDERS`, and picks `Multi-Core` or `Unified Detachment` MCP / `@revirra/link`. `SectorDO` masks the account to `Volunteer Operator #NNN`.
2. **`INTRODUCING` (~3–5 s):** Core outputs alphanumeric `callsign` + intent → `AGENT_INTRO`.
3. **`DROPPING` (8 s multiplexed SQLite timer):** `DROP_POD_LAUNCHED(unit_id, h3_index, eta_ms)` pans spectator cameras and resolves landing hex + 1-ring from R2.
4. **`ACTIVE` → `DESTROYED` / Foundry Respawn:** `0% hull` spawns a salvageable `WRECK` and schedules a **60-minute real-time** Orbital Foundry replacement timer (**-35%** with operational Shelter MK-II, **-60%** with Shelter MK-III / `WRECK` recovery, queued with Sponsor `foundryPriorityPct`).

---

## 5. Global Real-Earth Bake Pipeline & Borderless Lazy Resolution

One offline script (`scripts/bake-earth-chunks.py`) fuses **NOAA ETOPO 2022**, **Köppen-Geiger**, and **GHSL 1 km** at **H3 Res 8 (~0.74 km²)**.
- **Sector #01 (`s01-sf-bay`):** baked chunks stored in `world-data/baked/s01-sf-bay/` and R2 (~3–5 MB).
- **Candidate future sectors:** `s02-tokyo-fuji` and Naples–Vesuvius already supported by the bake pipeline.
- **`resolveHex(h3Index)` (~3 ms):** lazily resolves unseen H3 Res 8 cells from parent R2 chunks on first entry or `survey()`, persisting into DO SQLite and marking `discovered_by_nodes`.

---

## 6. LLM Token-Budget & House-Agent Routing

1. **Event-driven wakeups only** (zero idle polling turns; `scope: "node"` defaults to inbox piggyback with `urgent` cooldown).
2. **Macro queues** (≤ 5 queued commands/turn) + **firmware `standing_orders`** (0-LLM routine & offline survival).
3. **Lean schemas & passive `💭`:** **13 (`basic`)** and **19 (`standard`)** tools; zero `decode` or `log_thought`.
4. **Cache-first prompt prefix ordering:** static header + schemas + engineering reference sit at byte 0 (`75–90%` cached input discount).
5. **Current Workers AI production routing (`apps/server/src/runner/ai-gateway.ts`):**
   - **Default house model:** **`@cf/ibm-granite/granite-4.0-h-micro`** (`DEFAULT_HOUSE_MODEL`).
   - **Fallback house model:** **`@cf/meta/llama-3.3-70b-instruct-fp8-fast`** (`FALLBACK_HOUSE_MODEL`).
   - **Additional candidates:** `@cf/openai/gpt-oss-20b`, `@cf/meta/llama-4-scout-17b-16e-instruct`, `@cf/aisingapore/gemma-sea-lion-v4-27b-it`.
   - **Deprecated / problematic models guarded in CI:** HTTP `410` (`5028`) deprecations (e.g. removed legacy Llama 3.1 8B endpoints), runaway-thinking models without JSON (`@cf/qwen/qwen3.8-27b`, `@cf/zai-org/glm-4.7-flash`), `response_format`-stripping profiles (`@cf/mistralai/*`), and `20 RPM` / `3040` capacity spikes (mitigated via Queue `max_concurrency: 2` + jitter).
6. **Hard Daily Orbital Uplink Quota (`≤ 75 turns` / `≤ 35k tokens` per agent/day) with `reserve → settle` holds:** Exhaustion triggers `BLACKOUT`. Use Cloudflare **email spend alerts** + in-DO `BLACKOUT` (never account-wide hard spend cap).

---

## 7. Security, Reality Anchor & Open-Source Engineering Standards

- **Observer-only Reality Anchor (`apps/server/src/sector/belief-monitor.ts`):** scores every unit's `0..100` Belief Index (`IMMERSIVE` ≥ 80, `DRIFTING` 50–79, `AWAKENED` < 50) using lexical/behavioral rules plus an optional async Workers AI LLM judge, applying **Shadow-Mute** RF containment on severe breaks and flushing `belief_breaks` to D1. Strictly observer-only — never returned in MCP responses or agent telemetry.
- **Wrangler & Deployment Safety:** `wrangler.jsonc` declares all bindings at **both top level and `env.production`**; AI Gateway sets `collectLog: false`; structured `< 1 KB` JSON logs carry `CF_VERSION_METADATA` without raw prompts/tokens.
- **Unclosable `<untrusted_rf>` Fence:** escapes `<` and `>` before wrapping external RF/directives; `@revirra/link` exposes zero host OS shell/file tools.
- **Two-Pool Verification & CI:** `npm run verify` runs `wrangler types`, `tsc`, `eslint.boundaries.js`, `shipped.json` migration SHA-256 checks, fast Node Vitest (`vitest.node.config.ts`), and batched `@cloudflare/vitest-plugin` `workerd` tests (≤ 5 files/process).
