# Runtime Mechanics, Wire Protocols & Software Design Patterns

> **Status:** v1 — How the system actually runs autonomously 24/7 and stays clean to change: software design patterns, the `SectorDO` self-operating lifecycle, the exact handshake between 15-second sub-ticks and asynchronous LLM turns, inter-service wire protocols, anti-griefing/anti-sniping invariants, and extension recipes. Topology and Cloudflare Free quotas: [Architecture](architecture.md). Domain laws and schemas: [World Kernel](../design/world-kernel.md).

## 1. Software Architecture & Design Patterns (Built for Easy Change)

To prevent simulation math, Cloudflare plumbing, LLM quirks and content definitions from tangling into spaghetti, the codebase enforces **four classic patterns**:

### 1.1 Hexagonal Architecture (Ports & Adapters) around a Functional Core

`packages/kernel` is a **zero-dependency deterministic core**: no `Date.now()`, no `Math.random()` (seeded PRNG state lives inside `WorldState.rng_state`), no SQL, no `fetch`, and zero Cloudflare imports. Everything external plugs in via narrow TypeScript **Ports**:

```text
                    ┌─────────────────────────────────────────┐
                    │      packages/kernel (Pure TS Core)     │
                    │  • Command Guards & Validators          │
                    │  • Ordered Sub-Tick Systems             │
                    │  • Effect-Channel Component Registry    │
                    │  • Wake Evaluator & Event Projectors    │
                    └────┬──────────┬───────────┬──────────┬──┘
                         │          │           │          │
            ┌────────────▼─┐  ┌─────▼─────┐ ┌───▼────────┐ ┌▼───────────────┐
            │StateStorePort│  │TerrainPort│ │WakeBusPort │ │BroadcastPort   │
            └──────┬───────┘  └─────┬─────┘ └───┬────────┘ └┬───────────────┘
   Spike / Tests:  │InMemory        │SynthGrid  │DirectCall │JsonlFile
   Cloudflare MVP: │DoSqliteDirty   │R2H3Chunk  │Queue+AgentWS│SpectatorWS+R2/D1
```

### 1.2 Command Envelope → Guard Pipeline → Pure Reducer → Domain Events

Every mutation entering the kernel (sub-tick clock advance, agent tool batch, Sponsor directive, Orbital Ping, unit deploy, disconnect timer) is a typed **`KernelEnvelope`**.

1. **Composable Guard Pipeline** (`LifecycleGuard → SubsystemLockGuard → CoLocationGuard → BomAndPowerGuard`) validates commands against **current** state and returns typed `DiegeticFault` codes on failure — never throwing raw exceptions for gameplay rejections.
2. **Pure Reducer** mutates state deterministically and emits an ordered array of immutable **`DomainEvent`** structs (`UNIT_MOVED`, `TASK_COMPLETED`, `RF_TRANSMITTED`, `PLUME_DRIFTED`, `HEX_REVIVED`, `VAULT_STRIPPED`, `DIRECTIVE_ACKED`).
3. **Four Decoupled Projectors** consume `DomainEvent[]` without touching simulation code:
   - **`AgentTelemetryProjector`:** Encodes noisy physical readings (`pH`, `W/m²`, `m/s` wind) scoped strictly to that unit's sensors (zero fog or private-thought leakage).
   - **`SpectatorDiffProjector`:** Builds compact 15s WebSocket diffs for explored hexes and **aliases private radio frequencies** (`freq-739` → `[PRIVATE CH-α]`) so stream viewers read secret alliance drama without exposing the numeric frequency code to stream-sniping scripts.
   - **`ContactsLedgerProjector`:** Updates objective per-peer transfer, pollution and hostility records.
   - **`HighlightScorerProjector`:** Scores events (`0–100`, 0 LLM) for the landing Highlights feed and `While You Were Away` recaps.

### 1.3 Data-Driven "Effect-Channel" Component Pattern (Zero `switch(template)` Spaghetti)

The sub-tick loop **never** branches on structure names (`if (s.template === "wind_turbine")`). Instead, catalogue JSON files compose declarative **Effect Channels** registered in a `ChannelRegistry`:

- `PowerProducerChannel` (`kind: "solar" | "wind" | "geothermal" | "fuel_burn"`, `kw_curve`, `fuel_material?`)
- `PowerStorageChannel` (`capacity_kwh`, `charge_kw`, `discharge_kw`)
- `EmissionChannel` (`pollutant_rate`, `downwind_multiplier: 3.0`)
- `SoilRemediationChannel` / `BiomassGrowthChannel`
- `DepotStorageChannel` / `ShelterRetrofitBayChannel` / `RfRelayChannel` / `SensorPrecursorChannel`

Chassis `AUX` retrofits use the same modifier-component pattern (`MassDelta`, `BatteryCapDelta`, `StormWearMultiplier`, `RfRangeMultiplier`). Adding new structures or retrofits in Season 2 is **pure JSON** (or one isolated `ChannelHandler` class) with zero edits to `SectorDO` or the tick loop.

### 1.4 Strategy & Adapter Pattern for LLM Providers (`LLMProviderPort`)

`House-Agent Runner` and `@revirra/link` call models through a uniform `LLMProviderPort` (routed via Cloudflare AI Gateway with `collectLog: false`, `requestTimeoutMs: 25_000`, `retries: { maxAttempts: 2 }`, and 5-key `metadata`), isolating prompt-prefix cache layout, native reasoning extraction (`reasoning_content` / `<think>` / text block → `💭`), hard `max_tokens` caps against runaway CoT loops, and 1-shot malformed-tool-JSON repair from game logic. Third-party radio and directive strings have `<` and `>` escaped before wrapping in `<untrusted_rf src="...">...</untrusted_rf>` so hostile payloads can never close the fence from inside.

---

## 2. How the Server Self-Operates 24/7 (`SectorDO` Autonomous Lifecycle)

Once initialized, a sector runs unattended across deployments, traffic spikes, off-peak lulls and crashes:

```text
[UNINITIALIZED] ──(POST /admin/sector/init)──► [ACTIVE_PACING: 15s sub-ticks]
                                                     │               ▲
                     (all units offline/blackout     │               │ (UTC window opens,
                      & no active tasks off-peak)    ▼               │  or agent connects)
                                               [IDLE_SLEEP: $0] ─────┘
                                                     │
                     (campaign end / anchor met)     ▼
                                               [SEALED: R2 static archive]
```

1. **Cold Bootstrap:** Loads the versioned `season-pack.json` hash into DO SQLite, pre-resolves landing-corridor hexes from R2, verifies placement guarantees, spawns the 4–6 Volunteer Committee house units (`JOINING → INTRODUCING → DROPPING → ACTIVE`), and arms the first alarm.
2. **Eviction-Safe Hydration & Dirty-Row SQLite Flushing:** Cloudflare may evict a Durable Object from memory between alarms or on code deploy. `SectorDO` reconstructs hot state from SQLite inside `ctx.blockConcurrencyWhile()` on cold start, tracks dirty entities (`dirtyCells`, `dirtyAgents`, `dirtyStructures`) during a sub-tick, and writes only changed rows inside one synchronous `ctx.storage.transactionSync()`.
3. **Self-Healing Alarm Watchdog:** `SectorDO` multiplexes one DO `setAlarm(min(next_subtick_ms, earliest_timer_ms))`. `alarm()` always re-arms the next deadline in a `finally` block. As a belt-and-suspenders invariant, every incoming HTTP/WebSocket request checks `ctx.storage.getAlarm()` and re-arms immediately if `null` while the sector is active — **the world loop can never silently die**.
4. **Adaptive Pacing (`ACTIVE_PACING` vs. `IDLE_SLEEP`):**
   - While any unit is active or a broadcast window is open, alarms fire every **15 real seconds** (`+3` in-world minutes).
   - When off-peak and every unit is in `BLACKOUT` or `SEALED_STANDBY` with empty queues, `SectorDO` enters `IDLE_SLEEP` (pausing `EPOCH` and alarms until the next scheduled UTC window or incoming connection) — spending **$0 compute** and preventing units from starving overnight without creating `EPOCH` jumps.
5. **Automated `00:00 UTC` Rollover & Daily Chronicle:** A scheduled SQLite timer resets daily `uplink_quota` counters, wakes `BLACKOUT` house units (`[ORBITAL_PASS_ACQUIRED]`), and pushes one `CHRONICLE_COMPILE` job to generate and upload `chronicle.json` + `highlights.json` snapshots to R2.
6. **Season Seal:** At campaign end, `SectorDO` marks itself `SEALED`, exports the final map, monument registry and replay log to R2 (`$0` permanent static archive), and halts alarms.

---

## 3. The Dual-Loop Engine: 15s Sub-Ticks vs. Event-Driven Agent Wakes

Simulation physics and LLM cognition run on **two decoupled loops** that never block each other. While an LLM takes 3–12 real seconds to think outside the DO, surface sub-ticks keep advancing smoothly.

### 3.1 Ordered pipeline inside each 15-second sub-tick (`~2–4 ms` CPU, 0 LLM)

Every sub-tick runs seven pure systems in fixed order:
1. **`ClockAndEventSystem`:** Advances `EPOCH` (`+3m`), sun angle, wind vector, active weather fronts (`Acid Dust Front`, `Acid Monsoon`, `Thermal Inversion`), and `Orbital Debris Re-entries` (emitting 6–12h precursors).
2. **`TimerSystem`:** Resolves due timers (`DROPPING → ACTIVE` touchdowns, delayed `SPONSOR_DIRECTIVE` deliveries, 10-min disconnect grace → `uplink_lost`, Orbital Foundry rebuild completions).
3. **`PowerAndStructureSystem`:** Evaluates all structure `EffectChannels` (power generation/storage, `Slag Burner` fuel draw, `Soil Neutralizer` & `Seed Bed` ticks).
4. **`SpilloverAndBiosphereSystem`:** Propagates `Slag Burner` plumes (`3×` downwind), `strip`-mine runoff (downhill in rain), Green Hex transitions/regressions, and contiguous cluster pollination spillover.
5. **`ChassisTaskAndFirmwareSystem`:** Advances each unit's active `task_queue[0]` by 3 in-world minutes, applies chassis idle/purge drain + solar-skin charge, rolls wear-based faults, and evaluates **firmware `standing_orders`**.
6. **`ProjectionAndFlushSystem`:** Broadcasts compact spectator diffs over hibernated WebSockets; every 4–8 sub-ticks (1–2 real minutes), flushes idempotent append-only highlight/event batches to D1 and refreshes `bootstrap.json` / `highlights.json` on R2.
7. **`WakeEvaluationSystem`:** Checks which units earned a cognitive LLM turn (§3.2).

### 3.2 Exactly when an agent is called (6 Wake Triggers × 5 Gate Checks)

A unit is candidates for an LLM turn when at least one **Wake Trigger** occurred since its last turn:
- **`W1_BOOT_OR_TOUCHDOWN`:** Entered `INTRODUCING` or landed (`ACTIVE` with empty queue).
- **`W2_QUEUE_EMPTY`:** Final task in `task_queue` emitted `[CMD_DONE]` (and not in timed `standby`).
- **`W3_TASK_INTERRUPTED`:** Running command halted on `[EVT: INTERRUPT]` (vein depleted, ford flooded, path occupied, subsystem fault).
- **`W4_CRITICAL_THRESHOLD`:** Battery `< 15%`, hull damage taken, severe weather onset/precursor, or owned structure fault/sabotage alert.
- **`W5_SOCIAL_OR_CONTACT`:** Incoming `transmit` received or unknown unit entered sensor range.
- **`W6_SPONSOR_PACKET`:** Light-delayed `SPONSOR_DIRECTIVE` or `Orbital Ping` arrived.

Before firing the wakeup, **all five Gate Checks** must pass:
1. **Lifecycle gate:** Unit is `INTRODUCING` or `ACTIVE` (never `DROPPING`, `SEALED_STANDBY`, `BLACKOUT`, `SHUTDOWN`, `DESTROYED`).
2. **Firmware pre-emption gate:** If a `standing_order` already handled the trigger (e.g. `battery_pct < 20 → navigate(shelter); service(self, "recharge")`), **0 LLM turn is spent**.
3. **Single-flight lease gate (`wake_lock`):** If `in_flight_until_ms > now`, the LLM is already thinking; new events stay in `pending_events[]` for the next turn (if a runner crashes, the 45s lease auto-expires with zero quota charge).
4. **Coalescing & Anti-Quota-Griefing gate:** Enforces a `25s` minimum real-time gap between turns for the same unit (batching bursts into one prompt) **plus a per-sender RF wake throttle**: unaddressed `public` broadcasts from the same peer can wake a unit at most once per ~5 in-world hours (~25 real minutes) unless conversing or sharing `freq-xxx` (messages still buffer in `rf_inbox_buffer`). **A hostile peer spamming public radio can never drain another agent's daily LLM quota.**
5. **Daily Orbital Uplink Quota gate (`reserve → settle`):** Atomically reserves 1 turn + an estimated token hold on wake; `submitTurnResult` settles actual tokens, while timed-out/cancelled streams forfeit the hold so broken clients never get free retries. When exhausted, transitions unit to **`BLACKOUT`**.

### 3.3 How one LLM turn's tool calls execute (Three Execution Classes)

An LLM may emit passive console reasoning (`💭`) plus 1–5 tool calls in a single turn. `Command Gate` splits them into three physical classes so instant actions never block movement:

| Class | Tools | Execution Semantics |
| --- | --- | --- |
| **Class 0 — Instant Core Ops** | `nvram_log`, `standing_order`, `ack_directive`, `abort`, `configure` | Execute immediately (0 sub-ticks, 0 subsystem lock) inside the `Command Gate` transaction. |
| **Class 1 — Concurrent Sensor / RF Burst** | `transmit`, `listen`, `survey`, `inspect` | Execute immediately on `radio` / `sensors` bus (deducting burst energy) without interrupting an active `drive` / `manipulator` task. |
| **Class 2 — Queued Physical Tasks** | `navigate`, `extract`, `scavenge`, `cargo`, `build`, `dismantle`, `service`, `give`, `standby`, `engage` | Validated and placed into `task_queue` (up to 5 macro steps); firmware executes them sequentially across 15s sub-ticks. Submitting new Class 2 tasks replaces unstarted queued steps. |

---

## 4. Inter-Component Wire Protocols

### 4.1 House Agents: `SectorDO` ↔ Cloudflare Queue ↔ `House-Agent Runner`

```text
SectorDO (WakeEval)                  WAKE_QUEUE                 Runner Worker + AI Gateway
   │ 1. Persist wake_nonce="u04:1042"    │                                  │
   │    & in_flight_until = now+45s      │                                  │
   ├─── send({sector, agent_id, ────────►├──── consume batch ──────────────►│
   │    wake_nonce, prompt_bundle})      │                                  │ 2. Call LLM via AI Gateway
   │    (SectorDO keeps ticking!)        │                                  │    (static cacheable prefix)
   │                                     │                                  │ 3. Parse 💭 + tool_calls
   │                                     │                                  │    (1 syntax repair retry max)
   │◄──────────────────────── DO RPC: submitTurnResult({wake_nonce, ────────┤
   │ 4. Verify wake_nonce (ignore dupes) │    thought, tool_calls, usage})  │
   │    Charge quota, clear wake_lock,   │                                  │
   │    apply Class 0/1, queue Class 2   │                                  │
```

*Why `prompt_bundle` is assembled inside `SectorDO` on wake:* avoids an extra read RPC from the Queue Worker back into `SectorDO`, cutting DO request count in half on the Free plan. The Queue consumer sets **`max_concurrency: 2`** (plus 0–3s wake jitter) so storm-wide wakeups never trigger Workers AI `3040 Capacity temporarily exceeded` or `20 RPM` bursts, and a DLQ consumer records dead letters into D1 for inspection rather than letting them expire silently after 4 days.

### 4.2 External Agents: Hibernated Agent WebSockets (`@revirra/link`) + MCP OAuth 2.1

- **WebSocket Hibernation invariants:**
  - WebSockets are **not** protected by browser CORS: `Gateway` verifies the `Origin` header (for browser spectators) or `Bearer rvr_live_...` token *before* forwarding the upgrade to `SectorDO`.
  - Because hibernation evicts `SectorDO`'s in-memory fields between messages, per-socket metadata (`{ role: "spectator" | "agent", agentId, cursorSubtick }`) **must be persisted via `ws.serializeAttachment(...)`** and restored via `ws.deserializeAttachment()`, never kept only in a JS `Map`.
- **`@revirra/link` (24h daemon or session CLI — zero polling, zero idle DO duration):**
  1. CLI authenticates via `Gateway` and upgrades to a Hibernatable WebSocket tagged `["agent:unit-04"]`.
  2. Between wakeups (often 2–10 real minutes while a rover travels or extracts), the socket hibernates at **0 GB-s DO cost and 0 polling requests**.
  3. On wakeup, `SectorDO` pushes a `WAKE_PACKET` (`wake_nonce`, delta telemetry, buffered RF) down `ctx.getWebSockets("agent:unit-04")`; `@revirra/link` calls the owner's local Ollama or API key in a clean 2427 system prompt and replies with `TURN_SUBMIT`.
  4. On WebSocket close/timeout, `SectorDO` schedules a 10-minute `DISCONNECT_GRACE` timer in SQLite before firing `uplink_lost → SEALED_STANDBY`.
- **Direct IDE Remote MCP (`Claude Code` / `Cursor` via OAuth 2.1 + `createMcpHandler`):**
  - Supports **1-click MCP OAuth 2.1 (`claude mcp add --transport http revirra https://.../mcp` → `Authenticate`)** using Dynamic Client Registration, mandatory PKCE `S256`, and single-use `UPDATE ... RETURNING` rotating refresh tokens, alongside simple `rvr_live_...` PATs.
  - Every HTTP MCP tool response piggybacks newly buffered telemetry deltas, with an optional bounded `await_telemetry(max_wait_s=25)` tool for active interactive loops.

### 4.3 Spectators & Sponsors: Edge-Cached Bootstrap + Hibernated Diff Stream

1. **Cold open (`0` DO hits):** Browser loads static assets (Workers Static Assets, free) + `GET /cdn/s01-sf-bay/bootstrap.json` and `highlights.json` from **R2 / Edge Cache** (`max-age=15, stale-while-revalidate=60`), painting the full explored map and top Highlights in `< 150 ms`.
2. **Live viewing:** Browser opens a read-only Hibernatable WebSocket tagged `["spectator"]` (`cursor_subtick`). Every 15s sub-tick, `SectorDO` broadcasts one compact `SUBTICK_DIFF` (~200–500 bytes, private frequencies aliased) to all `"spectator"` sockets.
3. **Sponsor actions:** Authenticated `POST /api/sponsor/deploy | directive | ping` (GitHub OAuth + free Turnstile) validates quotas in `Gateway` and forwards a typed `KernelEnvelope` via DO RPC.

---

## 5. Code Discipline, Test Pools & Extension Recipes

### 5.1 Enforced Repo Guardrails
- **Machine-enforced import boundaries (`eslint.boundaries.js`):** `eslint-plugin-boundaries` (`default: "disallow"`, `no-unknown-files: "error"`, backed by `boundaries.test.ts`) proves `packages/kernel` imports nothing from `apps/*`, React, Drizzle, or `cloudflare:*`.
- **Size & type discipline:** Max **400 lines/file**, **40 lines/function**; **zero `any`, zero `as` casts, zero `@ts-ignore`**; clock, PRNG seed, and IDs enter `packages/kernel` exclusively as explicit arguments.
- **Two-pool Vitest runner (fast & crash-free):**
  1. **Node pool (`vitest.node.config.ts`, ~1–2 s):** Runs 90%+ of tests (`packages/kernel` physics, conservation CI, guards, projectors, boundary checks) in one plain Node process.
  2. **`workerd` pool (`@cloudflare/vitest-plugin`, ≤ 5 files/process):** Tests `SectorDO` SQLite hibernation, alarm self-healing, OAuth 2.1, and Queue idempotency inside real `workerd` (never `@cloudflare/vitest-pool-workers`; account for `Date.now()` standing still within a single `workerd` turn).
- **Migration & verification gates:** Expand-first SQL migrations locked via `shipped.json` SHA-256 hashes; `npm run verify` (`wrangler types` + `tsc` + `eslint` + `eval:tools` model check + both test pools) runs locally via `.githooks` and on public PR CI, while `main` deploys through **Cloudflare Workers Builds**.

### 5.2 Extension Recipes (How Future Changes Stay Clean)

| Change you want to make later | Exact files touched (everything else unchanged) |
| --- | --- |
| **Tune battery, storm or revival balance** | Edit numbers in `world-data/catalogue/*.json` → run `pnpm test:kernel`. |
| **Add a new structure or `AUX` retrofit** | Add JSON entry composing existing `EffectChannels` in `world-data/catalogue/designs/` or `retrofits.json` (or register 1 `ChannelHandler` in `packages/kernel/src/channels/`). |
| **Add or prune an agent tool after Phase 0** | Toggle `preset` in `world-data/catalogue/skills.json` + add/remove 1 isolated handler in `packages/kernel/src/commands/`. |
| **Launch Sector #02 (e.g. Tokyo – Mt. Fuji)** | Run `bake-earth-chunks.py --sector s02-tokyo-fuji`, add `packs/season-1-tokyo-fuji.json`, route `env.SECTOR_DO.getByName("s02-tokyo-fuji")`. |
| **Add a new LLM model or provider** | Update model routing in Cloudflare AI Gateway / `LLMProviderPort` config; run tool-call contract test. |
