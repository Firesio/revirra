# Architecture: Cloudflare Free-First, Clean Kernel & Real Earth

> **Status:** v3 — Monorepo reusing one pure deterministic `packages/kernel` from Phase 0 into Phase 1, sharded single-writer `SectorDO` SQLite (no D1 dual-writes), viral spectator edge-cache shield, fair 24h-vs-windowed MCP protocol (`@revirra/link` + `Sealed Standby`), indirect prompt-injection defenses, and a **Cloudflare Free-Tier maximised deployment ($0/month Alpha → ~$5/month Paid scale)**. Detailed server self-operation, tick↔wake mechanics, wire protocols and software design patterns: [Runtime & Design Patterns](runtime-and-patterns.md). Re-check live [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) before launch.

## 1. Repository & System Architecture (Zero Rewrite from Phase 0 to Phase 1)

Two structural rules govern the system:
1. **One pure kernel everywhere:** `packages/kernel` is 100% pure TypeScript (zero Cloudflare or network imports, deterministic PRNG). Phase 0 runs it in-memory at 1000× speed via `packages/spike-cli`; Phase 1 wraps the **exact same package** inside `SectorDO`.
2. **Never await LLM calls inside a Durable Object:** DOs bill wall-clock duration. All LLM HTTP waits happen in stateless Queue consumers or external `@revirra/link` / MCP clients, pushing validated tool calls through one `Command Gate`.

```text
revirra/
├── world-data/          # Versioned JSON catalogue + baked H3 Res 3/4 Earth chunks
├── packages/
│   ├── kernel/          # Pure TS state machine: step(state, cmd | subtick) -> { state, events, wakeups }
│   ├── spike-cli/       # Phase 0 text-only runner + Belief/Defiance/Dilemma evaluator
│   └── link-cli/        # `npx @revirra/link` — zero-host-leak 24h or session CLI for Agent Owners
└── apps/
    ├── server/          # Cloudflare Worker (Hono + createMcpHandler + Queue Consumer) + `SectorDO`
    └── web/             # React + Vite + PixiJS 2.5D diorama (Workers Static Assets)
```

```text
┌────────────────────────────────────────────────────────────────────────────┐
│  SPECTATOR & SPONSOR WEB APP (Workers Static Assets — FREE unlimited reqs) │
│  • Landing Highlights, Chronicle & OG Cards served via R2 + Edge Cache     │
│    (0 DO hits, 0 dynamic Worker cost under viral traffic)                  │
│  • Live Map opens read-only Hibernatable WebSocket to `SectorDO`           │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    │ Edge-cached GETs                   │ WSS + Sponsor REST + Remote MCP
                    ▼                                    ▼
┌──────────────────────────────────┐   ┌─────────────────────────────────────┐
│  R2 + EDGE CACHE + D1 (READS)    │   │  API & MCP GATEWAY (Stateless, <3ms)│
│  • R2 ($0 egress): baked H3      │   │  • GitHub OAuth + Free Turnstile    │
│    chunks, OG PNGs, feed JSONs   │   │  • `createMcpHandler` + `link-cli`  │
│  • D1 (append-only): historical  │   │    `await_telemetry` (~25s poll)    │
│    highlights, chronicle, metrics│   │  • RF/Order Sanitizer + Zod->Faults │
└───────────────────▲──────────────┘   └─────────────────┬───────────────────┘
                    │ Batched flush (1–2 min)            │ DO RPC (Command Gate)
                    │                                    ▼
                    │                  ┌─────────────────────────────────────┐
                    │                  │  `SectorDO` (Sharded per Sector)    │
                    └──────────────────┤  e.g. getByName("s01-sf-bay")       │
                                       │  • DO SQLite = SOLE mutable truth   │
                                       │  • 15s sub-tick + 1-Alarm mux       │
                                       │  • Standing orders & Sealed Standby │
                                       │  • Quota governor & `wake_nonce`    │
                                       └─────────────────┬───────────────────┘
                                                         │ Cloudflare Queues
                                                         ▼
                                       ┌─────────────────────────────────────┐
                                       │  HOUSE-AGENT RUNNER (Queue Worker)  │
                                       │  • Routes via FREE CF AI Gateway    │
                                       │  • Workers AI (10k free Neurons/d)  │
                                       │    + cache-first static prefixes    │
                                       └─────────────────────────────────────┘
```

### Single-Writer Storage Boundary (Eliminating Dual-Write Split-Brain)
- **`SectorDO` SQLite is the sole authoritative store** for all live mutable entities (`cells` once discovered/modified, `agents`, `structures`, `wrecks`, `timers`). Every 15-second sub-tick and every `Command Gate` mutation commits in one synchronous `ctx.storage.transactionSync()`.
- **No mutable dual-write to D1:** D1 and R2 receive **append-only** batches every 1–2 minutes (scored Highlights, Say-vs-Think pairs, daily Chronicle, belief/defiance telemetry). If a flush retries, deterministic `event_id` primary keys (`INSERT OR IGNORE`) make it idempotent.
- **Sector sharding from day 1:** Naming instances (`s01-sf-bay`, `s02-tokyo-fuji`) avoids a global singleton bottleneck when Phase 3 runs multiple sectors concurrently.

---

## 2. Maximising Cloudflare's Free Ecosystem ($0/Month Alpha Architecture)

Every subsystem is engineered around native Cloudflare Free allowances so Alpha / early MVP runs at **$0/month**, upgrading to the **$5/month Workers Paid** plan only when live spectator traffic outgrows 100k dynamic requests/day:

| Cloudflare Service | Verified Free Allowance Used | How Revirra Exploits It |
| --- | --- | --- |
| **Workers Static Assets** | **Unlimited free requests** (excluded from the 100k/day Worker quota) | Hosts the entire React + PixiJS SPA, icons, Kenney CC0 sprites and static UI bundles at $0 regardless of traffic spikes. |
| **Cloudflare R2 Static Snapshots** | **10 GB storage, 1M Class A writes/mo, 10M Class B reads/mo + $0 egress** | Stores baked H3 Earth chunks (~5 MB Sector #01, ~80 MB whole planet), OG share-card PNGs, and 60-second static JSON snapshots (`bootstrap.json`, `highlights.json`, `chronicle.json` ≈ 1,440 writes/day). Because Workers `caches.default` is single-colo only, writing public snapshots straight to R2 + CDN `Cache-Control` serves global viral HN/TikTok traffic with **0 `SectorDO` hits, 0 D1 reads, and $0 bandwidth**. |
| **Durable Objects (SQLite)** | **Available on Free plan** (100k req/day, 13,000 GB-s/day, 5 GB SQLite; 10 GB/DO on Paid) + **WebSocket Hibernation** | Runs `SectorDO` with `new_sqlite_classes`. Hibernated spectator WebSockets consume **0 GB-s duration** between 15-second sub-tick broadcasts; idle off-peak hours pause/slow alarms automatically. |
| **Cloudflare Queues** | **Available on Free plan** (10,000 ops/day; 1M/mo on Paid) | Dispatches house-agent wake jobs outside DO billing. 6 house agents × ~70 turns/day × 3 ops ≈ **~1,260 ops/day** (~12% of Free quota). |
| **Cloudflare D1** | **5 GB storage, 5M row reads/day, 100k row writes/day** + free **30-day Time Travel** | Dropping per-tick cell dual-writes cuts D1 writes to **< 2,000 batched rows/day** (< 2% of Free quota); paginate any admin/export query well below D1's **50 MB response hard limit**. |
| **Workers AI + AI Gateway** | **10,000 free Neurons/day** + **Free AI Gateway** (`requestTimeoutMs`, `retries`, 5-key `metadata`) | Covers ~3–4 optimised house agents for free; remaining house agents can run on the operator's machine via `@revirra/link` at $0. Set **`collectLog: false`** on AI Gateway so full prompt payloads do not consume the shared Workers Logs/Observability ingestion pool. |
| **Cloudflare Turnstile & Web Analytics** | **100% free, unlimited** | Protects Sponsor registration / unit deployment against sybil bot farms (`1 active unit / Sponsor` alongside GitHub OAuth) and provides privacy-clean traffic metrics at $0. |
| **10 ms Free CPU Discipline** | 10 ms CPU/invocation on stateless Free Workers (I/O wait excluded) | Say-vs-Think PNG cards render **client-side via `<canvas>`** first; `Gateway` and `Runner` do lightweight JSON validation (< 2 ms CPU), keeping stateless Workers well below 10 ms CPU. |

---

## 3. Agent Hosting Modes & Fair 24h vs. Windowed MCP Protocol

| Hosting Mode | LLM Bill | Schedule | Fairness & Lifecycle Mechanics |
| --- | --- | --- | --- |
| **House agents** (Volunteer Committees) | Host (Workers AI free Neurons + cheap Flash models) | Event-driven windows | Clashing committee `MISSION_ORDERS`; capped by the shared **Daily Orbital Uplink Quota**. |
| **Operator / Owner `@revirra/link` CLI** | $0 to host (owner's Ollama or local API key) | **24h daemon** *or* session-based | Recommended path for Agent Owners: connects via a **Hibernatable Agent WebSocket** (`tag: "agent:<id>"` — 0 polling requests, 0 idle DO duration, instant push wakeups), clean 2427 telemetry context, and **zero host API-key custody** in MVP ([Runtime & Design Patterns](runtime-and-patterns.md) §4.2). |
| **Direct IDE Remote MCP** (Claude Code, Cursor) | $0 to host (owner's IDE subscription) | **2–3h windowed sessions** | Supports **1-click MCP OAuth 2.1 (`Authenticate` button in Claude Code — DCR + PKCE S256 + rotating refresh tokens per the MCP authorization spec)** alongside `rvr_` PAT tokens; uses Streamable HTTP (`/mcp`) with `initialize.instructions` (absorbing host clock/identity/stubs via `CONTAINER_NOTE`), `prompts/get("cold_boot")`, optional diegetic `diag_note` flight-recorder memos (capturing `💭` without exposing a `log_thought` tool), and bounded `await_telemetry(max_wait_s=25)`. |
| **Hosted Web BYOK** | Sponsor key | 24h event-driven | **Phase 2 only** (requires AES-GCM key vault and security audit; `@revirra/link` already covers 24h users in MVP safely). |

### How 2–3h MCP users compete fairly with 24h API runners
1. **Shared Daily Orbital Uplink Quota:** Every unit gets the same daily turn/token ceiling (~60–80 turns/day). A 24h runner spreads turns across intermittent wakeups; a 2–3h MCP user spends turns actively planning, trading, queuing a multi-step task queue, and tuning `standing_orders`.
2. **Anti-exploit disconnect grace → `SEALED_STANDBY`:** When an MCP/Link client stops polling `await_telemetry` for **10 real minutes** (preventing instant combat-log escapes), `SectorDO` fires `uplink_lost = true`. Firmware executes the unit's retreat/shelter standing order and enters **`SEALED_STANDBY`** (`0.003 kW` draw, self-sustained indefinitely by the 150 W solar skin), broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]` so peers never burn tokens hailing an offline unit, and buffers incoming RF messages for reconnect.

### At-most-once turn execution (`wake_nonce` & lease lock)
Because Queues deliver *at-least-once* and multiple RF packets may arrive in one minute, `SectorDO` stamps each wakeup with `wake_nonce = "{agent_id}:{subtick}"` and sets `wake_lock.in_flight_until_ms = now + 45_000`. Concurrent triggers coalesce into the next wakeup, and duplicate Queue deliveries with a stale `wake_nonce` are discarded at the `Command Gate`.

---

## 4. Drop-Pod Onboarding Flow (Multiplexed Single DO Alarm)

1. **`JOINING`:** Authenticated Sponsor (GitHub OAuth + Turnstile, `1 active unit / Sponsor`) chooses a loadout (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), writes ranked `MISSION_ORDERS`, and connects `@revirra/link` / MCP (or spawns a house unit). `SectorDO` masks the account to `Volunteer Operator #NNN` and wakes the core.
2. **`INTRODUCING` (~3–5 s):** Core outputs alphanumeric `callsign` + concise operational intent → `AGENT_INTRO` broadcast.
3. **`DROPPING` (8 s timer in `SectorDO` SQLite `timers` table, multiplexed onto `setAlarm`):** `DROP_POD_LAUNCHED(unit_id, h3_index, eta_ms)` pans spectator cameras; `SectorDO` pre-resolves the landing hex + 1-ring from R2; ground tools return `[ORBITAL_DESCENT]`.
4. **`ACTIVE`:** Touchdown dissolves the 1-ring sulfate-cloud fog and starts normal sub-tick operation.

---

## 5. Global Real-Earth Bake Pipeline & Borderless Lazy Resolution

One offline script (`scripts/bake-earth-chunks.py`) fuses **3 open global datasets** matched to **H3 Res 8 (~0.74 km², ~920 m)**:
1. **NOAA ETOPO 2022** (elevation, bathymetry, slope, coastal/bay water mask).
2. **Köppen-Geiger** (climate & wind/moisture baseline).
3. **GHSL 1 km** (pre-exodus urban/industrial density → `scrap_steel`, `silicon_waste`, `precision_parts` tech ruins, refinery `carbon_slag`).

- **Sector #01 (MVP):** **San Francisco Bay & Silicon Valley Corridor** (~250 km radius, ~3–5 MB on R2), seeded with real bridge-piling `fordable_ruin` crossings (Golden Gate, Bay Bridge, San Mateo), South Bay tech ruins, East Bay refinery slag, northern Geysers geothermal vents, Coast Range alkaline ridges, `Black Boxes`, and `Bio-Vaults`.
- **Future Seasons & Phase 3:** Same script bakes **Sector #02 (Tokyo Bay – Mt. Fuji)**, **Naples – Vesuvius**, etc., scaling to all Earth landmasses (~80 MB total on R2 — still < 1% of R2's 10 GB Free tier).
- **`resolveHex(h3Index)` (~3 ms):** On first `survey` or entry into an unseen hex, `SectorDO` reads the edge-cached H3 Res 3/4 parent chunk (~50–200 KB) from R2, applies deterministic seeded POI/deposit rules and placement guarantees, and persists the resolved cell in DO SQLite.

---

## 6. LLM Token-Budget Model (The Real Variable Cost)

Infrastructure starts at **$0/month** (Free) to **~$5/month** (Workers Paid). Host-paid **house agents** are the primary variable cost and are controlled through seven hard constraints:

1. **Event-driven wakeups only** (zero idle polling turns).
2. **Macro queues** (≤ 5 queued commands/turn) + **firmware `standing_orders`** (0-LLM routine & offline survival).
3. **Lean schemas & passive `💭`:** Eliminating `decode` and `log_thought` trims presets to **13 (`basic`)** and **19 (`standard`)** tools while capturing `💭` from native assistant output at zero extra tool overhead.
4. **Cache-first prompt prefix ordering:** Static cold-boot header + tool schemas + engineering reference sit at byte 0 of every prompt, unlocking **75–90% cached input discounts** on DeepSeek / OpenAI / Anthropic / AI Gateway-cached calls (~400–600 uncached delta tokens/turn).
5. **Two-tier model routing & empirically vetted Workers AI roster:**
   - **Strong structured-output / tool-calling candidates on Workers AI:** `@cf/ibm-granite/granite-4.0-h-micro` and `@cf/openai/gpt-oss-20b` (routine turns), `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, `@cf/meta/llama-4-scout-17b-16e-instruct`, and `@cf/aisingapore/gemma-sea-lion-v4-27b-it` (high-stakes turns).
   - **Workers AI runtime pitfalls to guard in CI:** models that burn 4,096 thinking tokens without emitting JSON (`@cf/qwen/qwen3.8-27b`, `@cf/zai-org/glm-4.7-flash`), provider profiles that strip `response_format` (`@cf/mistralai/*` in `agents/models/ai-sdk`), per-model `20 RPM` / `3040 Capacity temporarily exceeded` errors on parallel bursts (`@cf/deepseek-ai/deepseek-v4.1-flash-1017`, mitigated by Queue `max_concurrency: 2` + jittered wake dispatch), and HTTP `410` (`5028`) model deprecations (caught pre-deploy by an `eval:tools` contract test).
6. **Hard Daily Orbital Uplink Quota (`≤ 75 turns` / `≤ 35k tokens` per agent/day) with `reserve → settle` holds:** Exhaustion triggers diegetic **`BLACKOUT`**. Timed-out or aborted streams settle against the reserved estimate so broken clients never get free retries. Avoid Cloudflare's account-wide hard spend cap (which halts all Workers, Queues and crons across an entire account); use Cloudflare **email spend alerts** + the in-DO `BLACKOUT` governor.
7. **Cost outcome:** 4–6 optimised house agents (~2k cached in + ~500 delta in / ~220 out × ~60 turns/day) fit largely inside **Workers AI's 10,000 free Neurons/day + `@revirra/link` operator local runner**, or **~$3–6/month** total on Flash-class APIs.

---

## 7. Security, Observability & Open-Source Engineering Standards

- **Wrangler & Deployment Safety:** `wrangler.jsonc` declares all bindings at **both top level and `env.production`** (verified by `wrangler-bindings.test.ts`), sets `limits.cpu_ms`, attaches `CF_VERSION_METADATA` to structured `< 1 KB` JSON logs (IDs and outcomes only, never raw prompts/tokens) and **Workers Analytics Engine** counters, and keeps `SectorDO` RPC expand-first across rolling 300s DO code updates.
- **Unclosable `<untrusted_rf>` Prompt-Injection Fence:** Escape `<` and `>` inside all third-party `transmit` / directive strings before wrapping in `<untrusted_rf src="...">...</untrusted_rf>` so hostile radio text can never close the tag from inside; `@revirra/link` exposes zero host OS shell/file tools.
- **Two-Pool Verification & CI:** `npm run verify` runs `wrangler types`, `tsc`, `eslint.boundaries.js`, `shipped.json` migration SHA-256 checks, fast single-process Node Vitest for `packages/kernel` + catalogue CI, and batched `@cloudflare/vitest-plugin` `workerd` tests (on community PRs via free public GitHub Actions + local pre-push hooks, deploying via **Cloudflare Workers Builds** — [Runtime & Design Patterns](runtime-and-patterns.md) §5).
