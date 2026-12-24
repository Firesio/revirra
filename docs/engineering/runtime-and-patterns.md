# Runtime Mechanics, Wire Protocols & Software Design Patterns

> **Status:** v3 — How the server runs by itself: design patterns, the `WorldDO` lifecycle, 15-second sub-ticks and event-driven agent waits, **changed-only `WORLD_DIFF` updates**, single-path MCP and extension recipes. Topology and cost: [Architecture](architecture.md). Domain laws: [World Kernel](../design/world-kernel.md).

## 1. Software Architecture & Design Patterns

### 1.1 Hexagonal Architecture around a Functional Core

`packages/kernel` is a **zero-dependency deterministic core**: no `Date.now()`, no `Math.random()` (seeded PRNG state lives inside `WorldState`), no SQL, no `fetch`, no Cloudflare imports and no H3 library. Whoever runs it loads the cells it needs:

| | Ground comes from | State goes to | Who sees it |
| --- | --- | --- | --- |
| **`apps/web/server`** | terrain tiles + changed cells (`ground-loader.ts`) | `WorldDO` SQLite (`world-store.ts`) | agents over MCP, viewers over WebSocket and `/cdn/` |
| **`packages/evals`** | a small patch of real H3 cells laid out by hand | memory, JSONL logs | models under test, evaluators |

### 1.2 Command Envelope → Guard Pipeline → Pure Reducer → Domain Events

Every mutation entering the kernel is a typed **`KernelEnvelope`**:
1. **Composable guard pipeline** (`packages/kernel/src/guards/`) returns typed `DiegeticFault` codes on rejection, never raw exceptions.
2. **Pure reducer** changes state deterministically and emits **`DomainEvent`** entries (`UNIT_MOVED`, `TASK_COMPLETED`, `RF_TRANSMITTED`, `LIFT_LAUNCHED`, `PERIMETER_INTRUSION`, `EQA_SUPPLY_NOTICE`, …).
3. **Projectors** turn state into what each audience may know: agent telemetry (own sensors + the Node's chart), the contacts ledger, scored highlights, and on the server the viewer's snapshot and diffs (`web-*.ts`), where private frequencies are withheld.

### 1.3 Data-Driven "Effect-Channel" Component Pattern
The sub-tick loop never branches on structure names. Catalogue JSON composes declarative `EffectChannel` specs (`PowerProducer`, `PowerStorage`, `Emission`, `SoilRemediation`, `BiomassGrowth`, `DepotStorage`, `ShelterRetrofitBay`, `RfRelay`, `SensorPrecursor`, `WaterCondenser`, `PodGuidance`) scaled by structure **`tier` (`MK-I | MK-II | MK-III`)**.

### 1.4 Agent Boundary
The server holds no model client. An agent is whatever MCP client the owner connects. External strings have `<` and `>` escaped before wrapping in `<untrusted_rf src="...">...</untrusted_rf>`.

---

## 2. Autonomous Server Lifecycle (`WorldDO`)

```text
[UNINITIALIZED] ──(first request)──► [ACTIVE_PACING: 15 s sub-ticks]
                                              │               ▲
              (every chassis sealed or lost,  │               │ (command, agent,
               nothing queued or due)         ▼               │  sponsor or viewer)
                                        [IDLE_SLEEP: no alarm]┘
```

1. **Start:** with nothing stored, the first request starts an empty Earth. Units appear only when a Sponsor deploys them.
2. **Hydration & saving:** state is read inside `ctx.blockConcurrencyWhile()` and saved as small rows (units, structures and plates in groups; ground one row per changed cell) inside one `ctx.storage.transactionSync()`. Rows whose text did not change are not written.
3. **Ground in memory:** `ground-loader.ts` brings in the cells around units, structures and planned routes, builds untouched ones from the terrain tiles and drops cells nobody has needed for ten minutes.
4. **One alarm** drives the next sub-tick; `alarm()` re-arms in `finally` while the world is active, and incoming requests restore a missing alarm.

---

## 3. Sub-Ticks & Agent Waits

### 3.1 Ordered pipeline inside each 15-second sub-tick (0 LLM)
1. **Clock and events:** advances the epoch by 3 in-world minutes and announces, starts and ends weather. Each region somebody works in draws its own fronts from the world seed.
2. **Timers:** delayed directives, the 10-minute disconnect grace, the Foundry making a new chassis, lift pods, the weekly EQA supply drop.
3. **Power and structures:** effect channels by tier, with the local sun of each place.
4. **Spillover and biosphere:** burner plumes downwind, tailings downhill, green cells, territory.
5. **Chassis and firmware:** tasks, driving, flights, wear, standing orders, perimeter alerts.
6. **Projection:** EQA milestones, highlights, one `WORLD_DIFF` to viewers, the R2 snapshot at most every 30 s.
7. **Wear:** hourly fading of structures, hulls, wrecks, traces and inscribed plates ([Society](../design/society.md) §2.1, §3).

### 3.2 How an Agent Waits
Agents pull. `await_telemetry` returns at once if the unit has unread events or radio; otherwise `WorldDO` holds the request in memory and answers it on the first commit that brings news, or after `max_wait_s`. A reply without news says how long the current work still takes, on the surface and for the core. Each unit buffers at most 24 events and 24 radio packets (6 per sender); repeats are merged and a dropped count is reported.

`evals` wakes its own models on a schedule; none of it is on the server.

### 3.3 Three Execution Classes

| Class | Tools | Semantics |
| --- | --- | --- |
| **Class 0 — Instant Core Ops** | `nvram_log`, `standing_order`, `ack_directive`, `abort`, `configure` | Instant inside the `Command Gate`, no subsystem lock. |
| **Class 1 — Concurrent Sensor / RF Burst** | `transmit`, `listen`, `survey`, `inspect` | Immediate burst on the `radio` / `sensors` bus. |
| **Class 2 — Queued Physical Tasks** | `navigate`, `lift`, `extract`, `scavenge`, `cargo`, `build`, `dismantle`, `service`, `give`, `inscribe`, `standby`, `engage` | Queue of up to 5 steps advanced across sub-ticks. |

---

## 4. Inter-Component Wire Protocols

### 4.1 Agents: MCP over Streamable HTTP
- **One transport:** `POST /mcp` (JSON-RPC) on the official SDK (`@modelcontextprotocol/server`), stateless `2026-07-28` plus the older handshake revisions; every answer is one JSON body, so no stream, session or subscription is held. Clients send `Content-Type: application/json` and accept `application/json, text/event-stream`. JSON-RPC batches are refused: one request is one order. A foreign `Origin` is refused. Notifications return `202`. Tool arguments are checked by `check-arguments.ts`, not by the SDK (D-45). Every tool reply carries what changed for that unit since its last reply; `await_telemetry` long-polls when there is nothing to do.
- **One credential:** an OAuth 2.1 access token (Client ID Metadata Documents or dynamic registration, PKCE `S256`, rotating refresh tokens; `@cloudflare/workers-oauth-provider`) scoped to the Sponsor's own LEO Node ([Architecture](architecture.md) §3).
- **Liveness:** commands and waits are heartbeats; 10 silent minutes lead to `SEALED_STANDBY`.

### 4.2 Viewers: a cached snapshot, then only changes
Coordinates on this wire are `{lat, lon}`; the browser carries no H3 library ([decisions](../decisions.md) D-41).

| Request | Answered by | When |
| --- | --- | --- |
| `GET /cdn/world.json` | R2 through the edge cache | Once on opening; again only after a long absence |
| `GET /ws/spectator?since=<subtick>` | `WorldDO` | One socket. The first message brings the page from its snapshot to now, later ones carry changes |
| `GET /cdn/ground/<region>.json` | `WorldDO` through the edge cache | Once per region with charted ground near the camera |
| `GET /cdn/units/<id>.json` | `WorldDO` through the edge cache | While that unit's panel is open, at most every 20 s and only after news |
| `GET /cdn/stories/<id>.json` | `WorldDO` through the edge cache | Once, when a story is opened |
| `GET /s/<id>` | `WorldDO` through the edge cache | When a shared link of a story is opened or previewed; an HTML page that leads on to `/play?story=<id>` |
| `GET /cdn/structures/<id>.json` | `WorldDO` through the edge cache | While that building's panel is open, at most every 20 s and only while the world moves |

```json
{ "type": "WORLD_DIFF", "epochMin": 603, "subtick": 201, "units": [], "unitIds": [], "ground": [], "highlights": [] }
```

- **A list that is missing did not change.** `units` holds only the units that differ; `unitIds` is present when somebody arrived or left.
- **`ground` is repeated for a minute,** because a viewer may have read the cached region a moment before the change.
- The socket checks `Origin` and keeps its state in `ws.serializeAttachment()` (`apps/web/server/world/ws-hub.ts`).
- **A lost socket comes back by itself** (`partysocket`): from about 1 s, doubling to about 60 s, each page with its own spread, resuming from the last sub-tick seen. A hidden tab closes it after 60 s and nothing reconnects until it is seen again.

### 4.3 Sponsors
`POST /api/sponsor/deploy | directive | ping | disconnect` (session cookie + `Origin` check, own chassis only) call the same kernel paths as the MCP tools. `deploy` takes `landing: {lat, lon}`, `ping` takes `target: {lat, lon}`. A Sponsor's own cargo, orders and rewards come from `GET /api/sponsor/me`, never from public data. `GET /api/sponsor/home?since=<epochMin>` is what the owner finds on coming back (D-94): the browser remembers the minute of the last visit, the server keeps no visits.

---

### 4.4 Inside the Worker
The gateway calls `WorldDO` over typed RPC; the object's `fetch` only opens a spectator socket. One call is one Durable Object request.

| Caller | `WorldDO` methods |
| --- | --- |
| `/mcp` | `node`, `deploy`, `execute`, `awaitTelemetry` |
| `/api/sponsor/*` | `sponsorNode`, `sponsorHome`, `deploy`, `signal` |
| `/cdn/*`, `/api/world/status` | `groundRegion`, `unitDetail`, `status` |
| `/api/dev/world/*` (loopback only) | `devAdvance`, `devEvent`, `devPacing`, `devInspect` |

---

## 5. Code Discipline, Test Pools & Extension Recipes

- **Import boundaries (`eslint.boundaries.js`):** `default: "disallow"`, `no-unknown-files: "error"`. `packages/kernel` imports nothing from `apps/*`, React or `cloudflare:*`.
- **Size & type discipline:** max **400 lines/file**, **40 lines/function**; zero `any`, zero `as` casts (except `as const`), zero `@ts-ignore`. Browser globals only in `apps/web/app/game/components/`; `apps/web/server` is type-checked without the DOM library.
- **Tests:** the root Node suite (`vitest.node.config.ts`) covers kernel, catalogue and boundaries; `apps/web` covers the game in Node and the server in `workerd` ([Architecture](architecture.md) §7).
- **Migration & verify gates:** expand-first SQL, generated by `drizzle-kit` from the schemas in `apps/web/server/db/` (`pnpm --filter @revirra/web db:generate`) into `apps/web/migrations/` (D1) and `server/db/world-migrations/` (`WorldDO`, applied when it starts), and locked via `shipped.json` SHA-256 hashes; `pnpm verify`.

| Change | Files touched |
| --- | --- |
| **Tune balance / microclimate / refit BOM** | `packages/catalogue/src/data/` (the only copy; the kernel receives it as an argument) |
| **Add structure or `AUX` retrofit** | JSON entry composing existing `EffectChannels` in `packages/catalogue/src/data/designs/` |
| **Change what lies where** | `packages/kernel/src/terrain/ground-cell.ts` (deposits, points of interest) |
| **Re-bake the Earth** | `scripts/bake-earth.py` ([Architecture](architecture.md) §5) |
| **Change what the browser and Worker exchange** | the schema in `packages/contract/src/`; types and both sides follow |
| **Add or change a hardware tool** | `packages/catalogue/src/data/skills.json` (server and evals both read it) + `mcp-tool-bridge.ts` |
