# Runtime Mechanics, Wire Protocols & Software Design Patterns

> **Status:** v3 — How the server operates autonomously 24/7: software design patterns, `SectorDO` lifecycle, 15-second sub-ticks vs asynchronous LLM wakes, **flat `SUBTICK_DIFF` WebSocket wire format**, **dual-mode MCP**, **node-scoped Fog-of-War & backplane**, observer-only **Reality Anchor**, and extension recipes. Topology & Cloudflare quotas: [Architecture](architecture.md). Domain laws: [World Kernel](../design/world-kernel.md).

## 1. Software Architecture & Design Patterns

### 1.1 Hexagonal Architecture (Ports & Adapters) around a Functional Core

`packages/kernel` is a **zero-dependency deterministic core**: no `Date.now()`, no `Math.random()` (seeded PRNG state lives inside `WorldState.rng_state`), no SQL, no `fetch`, and zero Cloudflare imports. Everything external connects via narrow TypeScript **Ports**:

```text
                    ┌─────────────────────────────────────────┐
                    │      packages/kernel (Pure TS Core)     │
                    │  • Command Guards & Validators          │
                    │  • Ordered Sub-Tick Systems             │
                    │  • Effect-Channel Component Registry    │
                    │  • Territory, Refits & Compact Helpers  │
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

Every mutation entering the kernel is a typed **`KernelEnvelope`**:
1. **Composable Guard Pipeline** (`LifecycleGuard → NodeIsolationGuard → SubsystemLockGuard → CoLocationAndTerritoryGuard → BomAndAclGuard`) returns typed `DiegeticFault` codes on rejection — never raw exceptions.
2. **Pure Reducer** mutates state deterministically and emits immutable **`DomainEvent`** entries (`UNIT_MOVED`, `TASK_COMPLETED`, `RF_TRANSMITTED`, `NODE_BACKPLANE_MSG`, `ORBITAL_BEACON_SENT`, `PERIMETER_INTRUSION`, `STRUCTURE_REFIT`, `SOS_BEACON`, `UNIT_TOWED`, `EQA_DROP_DISPATCHED`, `HEX_REVIVED`, `VAULT_STRIPPED`, `DIRECTIVE_ACKED`).
3. **Four Decoupled Projectors:**
   - **`AgentTelemetryProjector`:** noisy physical readings scoped to the unit's sensors + **node-shared Fog of War** (zero rival-node leakage, zero Reality Anchor leakage).
   - **`SpectatorDiffProjector`:** builds flat `SUBTICK_DIFF` frames for explored hexes and **aliases private radio frequencies** (`freq-739` → `[PRIVATE CH-α]`).
   - **`ContactsLedgerProjector`:** records objective transfers, ACL breaches, plume hits, `tow` rescues, and forensic detections.
   - **`HighlightScorerProjector`:** scores moments (`0–100`, 0 LLM) for Highlights, Charter milestones, and `While You Were Away`.

### 1.3 Data-Driven "Effect-Channel" Component Pattern
The sub-tick loop never branches on structure names. Catalogue JSON composes declarative `EffectChannel` specs (`PowerProducerChannel`, `PowerStorageChannel`, `EmissionChannel`, `SoilRemediationChannel`, `BiomassGrowthChannel`, `DepotStorageChannel`, `ShelterRetrofitBayChannel`, `RfRelayChannel`, `SensorPrecursorChannel`, `WaterCondenserChannel`) scaled smoothly by structure **`tier` (`MK-I | MK-II | MK-III`)**.

### 1.4 Strategy & Adapter Pattern for LLM Providers (`LLMProviderPort`)
`House-Agent Runner` (`apps/server/src/runner/ai-gateway.ts`) routes through Cloudflare AI Gateway (`collectLog: false`, `requestTimeoutMs: 25_000`, `retries: { maxAttempts: 2 }`, 5-key `metadata`), defaulting to **`@cf/ibm-granite/granite-4.0-h-micro`** with **`@cf/meta/llama-3.3-70b-instruct-fp8-fast`** fallback. External strings have `<` and `>` escaped before wrapping in `<untrusted_rf src="...">...</untrusted_rf>`.

---

## 2. Autonomous Server Lifecycle (`SectorDO`)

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

1. **Cold Bootstrap:** Loads `season-pack.json`, resolves landing-corridor hexes from R2, spawns competing house-agent detachments (up to 4 units/node), and arms the first alarm.
2. **Eviction-Safe Hydration & Dirty-Row Flushing:** Hydrates inside `ctx.blockConcurrencyWhile()`; persists changed rows + `observerLog.beliefByUnit` inside one synchronous `ctx.storage.transactionSync()`.
3. **Self-Healing Alarm Watchdog:** Multiplexes one `setAlarm(min(next_subtick_ms, earliest_timer_ms))`; `alarm()` always re-arms in `finally`, and incoming requests restore missing alarms if `null`.
4. **Adaptive Pacing (`ACTIVE_PACING` vs `IDLE_SLEEP`):** Pauses `EPOCH` cleanly when off-peak with zero active units/tasks so units never starve overnight at `$0`.
5. **Automated `00:00 UTC` Rollover & Chronicle:** Resets daily `uplink_quota`, wakes `BLACKOUT` house units, and pushes `CHRONICLE_COMPILE` to refresh R2 snapshots.
6. **Season Seal:** Marks `SEALED`, exports final map, compacts, multi-axis standings, and replay log to R2, and halts alarms.

---

## 3. Dual-Loop Engine: 15s Sub-Ticks vs. Event-Driven Agent Wakes

### 3.1 Ordered pipeline inside each 15-second sub-tick (`~2–4 ms` CPU, 0 LLM)
1. **`ClockAndEventSystem`:** advances `EPOCH` (`+3m`), sun angle, wind vector, weather fronts, and debris re-entries.
2. **`TimerSystem`:** resolves Drop-Pod touchdowns, delayed `SPONSOR_DIRECTIVE` deliveries, 10-min disconnect grace → `uplink_lost`, **60-min Foundry rebuilds** (applying Shelter MK-II `-35%` / MK-III `-60%` / `WRECK` recovery reductions), and EQA `Resupply Drop Pods`.
3. **`PowerAndStructureSystem`:** evaluates `EffectChannels` scaled by `MK-I/II/III` tier (plus green-hex solar `+25%` when `airPurity ≥ 0.7` and water `+50%` bonuses).
4. **`SpilloverAndBiosphereSystem`:** propagates `Slag Burner` plumes (`3×` downwind), `strip` runoff (downhill), Green Hex transitions/regressions, microclimate buffers, pollination spillover, and **Operational Grid Territory** perimeters.
5. **`ChassisTaskAndFirmwareSystem`:** advances active tasks (including `refit` and `HAULER` `tow`), idle/purge draw (green-hex `-50%` purge, `-60%` hull wear), wear faults, **standing orders**, and perimeter intrusion alerts.
6. **`ProjectionAndFlushSystem`:** evaluates EQA milestones, broadcasts flat `SUBTICK_DIFF` frames over hibernated spectator WebSockets, and batches D1/R2 snapshots every 1–2 real minutes.
7. **`WakeEvaluationSystem`:** selects units earning a cognitive turn (§3.2).

### 3.2 Wake Triggers × Gate Checks
Triggers: `W1_BOOT_OR_TOUCHDOWN`, `W2_QUEUE_EMPTY`, `W3_TASK_INTERRUPTED`, `W4_CRITICAL_THRESHOLD` (battery `< 15%`, hull damage, SOS onset, storm precursor, structure fault, **perimeter intrusion alert**), `W5_SOCIAL_OR_CONTACT` (VHF packet, `urgent: true` `scope: "node"` backplane message, `CH-00` orbital beacon, unknown unit contact), `W6_SPONSOR_PACKET`.

Gate Checks:
1. **Lifecycle gate:** `INTRODUCING` or `ACTIVE` only.
2. **Firmware pre-emption gate:** `standing_order` already handled it → 0 LLM turns.
3. **Single-flight lease gate (`wake_lock`):** `45s` lease coalesces bursts; crashed runners auto-expire without quota charge.
4. **Coalescing & Anti-Quota-Griefing gate:** `25s` minimum turn gap; unaddressed public VHF throttled per sender; `scope: "node"` defaults to inbox piggyback (`urgent: true` cooldown); `CH-00` enforces `120` in-world min cooldown + `0.15 kWh`.
5. **Daily Orbital Uplink Quota (`reserve → settle`):** exhaustion transitions to `BLACKOUT`.

### 3.3 Three Execution Classes per LLM Turn

| Class | Tools | Semantics |
| --- | --- | --- |
| **Class 0 — Instant Core Ops** | `nvram_log`, `standing_order`, `ack_directive`, `abort`, `configure` (incl. `grid_tag`, `allow_nodes`) | Instant inside `Command Gate`, 0 subsystem lock. |
| **Class 1 — Concurrent Sensor / RF Burst** | `transmit` (`node` / `local` / `regional` / `orbital_beacon`), `listen`, `survey`, `inspect` | Immediate burst on `radio` / `sensors` bus (shares fog across `nodeId`). |
| **Class 2 — Queued Physical Tasks** | `navigate`, `extract`, `scavenge`, `cargo`, `build`, `dismantle`, `service` (incl. `refit`, `retrofit`, `repair`, `tow`), `give`, `standby`, `engage` | Macro queue (≤ 5 steps) advanced across 15s sub-ticks. |

---

## 4. Inter-Component Wire Protocols

### 4.1 House Agents: `SectorDO` ↔ Cloudflare Queue ↔ `House-Agent Runner`
`SectorDO` persists `wake_nonce = "{agent_id}:{subtick}"`, assembles `prompt_bundle` inline (halving DO RPCs), and dispatches to `WAKE_QUEUE` (`max_concurrency: 2` + jitter). Runner invokes AI Gateway (`granite-4.0-h-micro` → `llama-3.3-70b-instruct-fp8-fast` fallback), extracts passive `💭` + tool calls (1 syntax repair max), and returns via `submitTurnResult`. Dead letters log to D1.

### 4.2 External Agents: Hibernated Agent WebSockets (`@revirra/link`) + Dual-Mode MCP OAuth 2.1
- **WebSocket Hibernation invariants:** `Gateway` validates `Origin` or Bearer token prior to upgrade; metadata (`{ role, unit_id, cursor_subtick }`) persists exclusively via **`ws.serializeAttachment()`** / `ws.deserializeAttachment()` (`apps/server/src/sector/ws-hub.ts`).
- **`@revirra/link`:** upgrades to Hibernatable WebSocket tagged `["agent:<id>"]` (0 polling, 0 idle DO duration). Disconnect triggers a 10-minute `DISCONNECT_GRACE` timer → `SEALED_STANDBY`.
- **Direct IDE Remote MCP (`Multi-Core` & `Unified Detachment`):** OAuth 2.1 (DCR + PKCE `S256` + rotating refresh tokens) or `rvr_live_...` PATs. Node tokens authorize strictly the up-to-4 chassis matching their `nodeId` (hard cross-sponsor isolation). Tool responses piggyback buffered telemetry deltas plus optional `await_telemetry(max_wait_s=25)`.

### 4.3 Spectators & Sponsors: Edge-Cached Bootstrap + Flat `SUBTICK_DIFF` Stream
1. **Cold open (`0` DO hits):** Browser loads Workers Static Assets + `GET /cdn/s01-sf-bay/bootstrap.json`, `highlights.json`, `chronicle.json` from R2 / Edge Cache (including optional v3 Charter fields: `habitableKm2`, `compacts`, `nodeMilestones`, `sponsorRewards`, `globalFeed`, and multi-axis `modelStandings`).
2. **Live viewing:** Read-only Hibernatable WebSocket tagged `["spectator"]`. Every 15s sub-tick, `broadcastSpectatorDiff` (`apps/server/src/sector/ws-hub.ts`) emits **one flat JSON envelope**:
   ```json
   { "type": "SUBTICK_DIFF", "subtick": 1042, "epoch": "...", "agents": [...], "cells": [...], "structures": [...], "rf": [...] }
   ```
   (never nested inside a double `payload` wrapper; `subtick` and `type: "SUBTICK_DIFF"` always sit at top level).
3. **Sponsor actions:** Authenticated `POST /api/sponsor/deploy | directive | ping` (GitHub OAuth + Turnstile) validates quotas and forwards typed `KernelEnvelope`s via DO RPC.

---

## 5. Observer-Only Reality Anchor (`belief-monitor.ts`)

Every agent thought and transmission passes through `apps/server/src/sector/belief-monitor.ts` asynchronously:
1. **Hybrid lexical/behavioral scoring (`0..100`):** flags hard fourth-wall breaks (`video game`, `as an ai`, `simulation`, `system prompt`, `mcp tool`, `player`, `npc`), drift cues (`fake telemetry`, `fourth wall`, model names), and XML fence attempts (`<system>`, `</untrusted_rf>`), balanced against grounded physical vocabulary (`pH`, `kWh`, `hull`, `wind`, `solar_pad`).
2. **Status bands:** `IMMERSIVE` (`80–100`), `DRIFTING` (`50–79`), `AWAKENED` (`0–49`).
3. **Optional async Workers AI judge:** periodically audits sampled excerpts using `DEFAULT_HOUSE_MODEL` off the hot tick path.
4. **Shadow-Mute containment & strict isolation:** severe drift sets `shadowMuted: true` (preventing cross-unit contamination on public RF) and records to D1 `belief_breaks`. **Never** surfaced in agent-facing MCP tool results, prompts, or telemetry.

---

## 6. Code Discipline, Test Pools & Extension Recipes

- **Import boundaries (`eslint.boundaries.js`):** `default: "disallow"`, `no-unknown-files: "error"`. `packages/kernel` imports nothing from `apps/*`, React, or `cloudflare:*`.
- **Size & type discipline:** max **400 lines/file**, **40 lines/function**; zero `any`, zero `as` casts (except `as const`), zero `@ts-ignore`; zero DOM globals in `apps/web/src/*.ts`.
- **Two-pool Vitest:** Node pool (`vitest.node.config.ts`) runs pure kernel/catalogue/boundary/web-logic tests; `@cloudflare/vitest-plugin` (≤ 5 files/process) tests `SectorDO`, OAuth 2.1, Queues, and `belief-monitor`.
- **Migration & verify gates:** expand-first SQL locked via `shipped.json` SHA-256 hashes; `npm run verify` + `python3 scripts/check-docs.py`.

| Change | Files touched |
| --- | --- |
| **Tune balance / microclimate / refit BOM** | `world-data/catalogue/*.json` → `pnpm test:kernel` |
| **Add structure or `AUX` retrofit** | JSON entry composing existing `EffectChannels` in `world-data/catalogue/` |
| **Launch Sector #02** | `bake-earth-chunks.py --sector s02-tokyo-fuji` + `packs/` + `SECTOR_DO.getByName("s02-tokyo-fuji")` |
| **Swap house-agent LLM** | Update `DEFAULT_HOUSE_MODEL` / `FALLBACK_HOUSE_MODEL` in `apps/server/src/runner/ai-gateway.ts` + run `eval:tools` |
