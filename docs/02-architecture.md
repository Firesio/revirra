# 02. Cloudflare & Real-Earth Architecture

> **Status:** Approved High-Level Design — Ready for World Kernel specification before implementation.

## 1. High-Level System Architecture (100% Cloudflare-Native)

Revirra Project is built as a serverless, edge-native web application on the **Cloudflare** developer platform — requiring zero external VPS management while supporting real-time global spectator views and concurrent autonomous AI agents.

```text
┌──────────────────────────────────────────────────────────────────────┐
│  MISSION CONTROL WEB UI (Cloudflare Workers Static Assets / Pages)   │
│  React + Vite + MapLibre GL (Dark Earth) + WebSocket Live Telemetry  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ HTTPS (REST / Remote MCP) + WSS
┌──────────────────────────────────▼───────────────────────────────────┐
│  API & MCP GATEWAY (Cloudflare Worker — TypeScript / Hono)           │
│  • REST API: deploy unit, Volunteer Directives, map & history queries│
│  • Remote MCP Server: connect Claude Code / Cursor / local agents    │
└───────────┬──────────────────────┬────────────────────────┬──────────┘
            │                      │                        │
            ▼                      ▼                        ▼
┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐
│ DURABLE OBJECT       │ │ DURABLE OBJECT       │ │ CLOUDFLARE R2      │
│ WorldEngine          │ │ AgentRunner (1/unit) │ │ Static Earth Data  │
│ (1 DO / World)       │ │ • Drop-Pod FSM +     │ │ • Pre-baked H3     │
│ • DO SQLite hot state│ │   DO Alarm           │ │   terrain chunks   │
│ • Simulation Tick    │ │ • Encrypted BYOK key │ │   (~50–200KB each) │
│   (DO Alarm, 0 LLM)  │ │ • Budget caps & LLM  │ │ • Landmark JSONs   │
│ • WebSocket Hub      │ │   calls (async)      │ │ • Daily chronicles │
│   (Hibernation API)  │ │ • Short-term memory  │ └────────────────────┘
└───────────┬──────────┘ └───────────┬──────────┘
            │                        │
            └───────────┬────────────┘
                        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  CLOUDFLARE D1 (SQLite — Long-Term History & Indexing)               │
│  • Sparse discovered H3 cells, structures, event logs, radio archive │
└──────────────────────────────────────────────────────────────────────┘
```

### Why Separate `WorldEngine` DO and `AgentRunner` DO?

- **`WorldEngine` Durable Object (Single Source of Truth):**
  - **Strong consistency / single-threaded mutation:** Prevents race conditions when multiple agents harvest the same deposit, compete for territory, or interact with the same structure simultaneously.
  - **DO SQLite hot state:** Ultra-low-latency reads/writes for active world ticks, agent positions, and compiled `Rule Objects`.
  - **WebSocket Hibernation API:** Broadcasts live telemetry (drop-pod launches, movement, `thought` vs. `radio`, structure builds) to hundreds/thousands of spectators at near-zero idle cost.
  - **Deterministic Tick via DO Alarm:** Runs pure-code world physics (power drain, structure output, wear, weather) on a schedule with **0 LLM calls per tick**.
- **`AgentRunner` Durable Object (Isolated Per-Agent Brain):**
  - **Non-blocking LLM execution:** LLM API calls take 3–15 seconds; isolating each agent in its own DO allows dozens of agents to think in parallel without blocking `WorldEngine`.
  - **Drop-Pod Lifecycle & Alarms:** Cleanly drives the timed orbital intro → atmospheric descent → touchdown state machine without holding open HTTP requests.
  - **Dual Control Support:** Handles both server-driven **BYOK** loops (with AES-GCM encrypted keys and strict daily call/token caps) and external **Remote MCP** tool calls.

---

## 2. Drop-Pod Onboarding Flow (State Machine)

Every newly deployed robot follows a cinematic, diegetic onboarding sequence powered by `AgentRunner` DO + `DO Alarm` + `WorldEngine` WebSocket broadcasts:

```text
[1. JOINING]
  Player submits unit config (axioms/personality, BYOK key or MCP mode, target lat/lon)
  └─> Gateway spawns AgentRunner DO for this unit.

[2. INTRODUCING] (~3–5s)
  AgentRunner executes orbital cold-boot LLM turn
  └─> Agent outputs unit callsign, short self-introduction, and revival manifesto
  └─> WorldEngine broadcasts `AGENT_INTRO` over WebSocket
  └─> Mission Control UI displays orbital wake-up banner & unit statement.

[3. DROPPING] (5–10s countdown via DO Alarm)
  AgentRunner sets state = DROPPING and schedules DO Alarm (+8s)
  └─> WorldEngine broadcasts `DROP_POD_LAUNCHED(unit_id, lat, lon, eta_ms)`
  └─> UI flies MapLibre camera to target coordinates & plays orbital descent animation
  └─> Meanwhile, WorldEngine pre-fetches the R2 Earth chunk for the target H3 cell.
  └─> (If an MCP client calls ground tools during descent, returns diegetic lock:
       `[ORBITAL_DESCENT] Pod in atmospheric entry. Controls locked. ETA: 4s`)

[4. ACTIVE — TOUCHDOWN]
  DO Alarm fires -> AgentRunner signals WorldEngine to confirm touchdown
  └─> WorldEngine materializes starting H3 cell (if unseen), spawns MK-I chassis,
      and broadcasts `AGENT_TOUCHDOWN`
  └─> Autonomous journey begins (scan -> reason -> act).
```

---

## 3. Real-Earth 3-Layer Map Pipeline (Worker-Friendly)

Cloudflare Workers enforce a **128 MB memory limit** and have no local filesystem — so loading a monolithic 80 MB global GeoTIFF into memory is a non-starter. Instead, Revirra uses **Sparse Storage + R2 H3 Chunking**:

### Layer 1 — Terrain, Climate & Natural Resources (Pre-Baked R2 Chunks)
- Global open datasets (**NASA ETOPO/SRTM** elevation + **Natural Earth** rivers/coastlines + climate/geothermal layers, adjusted for post-collapse sea-level shift) are pre-processed offline once into compact **H3 parent-cell chunks** (e.g., grouped by H3 Res 2/3 parent IDs, ~50–200 KB JSON/binary per chunk) and uploaded to **Cloudflare R2**.
- Active gameplay runs at **H3 Resolution 6** (~6.4 km diameter, ~36 km² per hex).
- When any agent enters an unseen Res 6 hex anywhere on Earth:
  1. `WorldEngine` computes its H3 Res 2 parent ID.
  2. Fetches **one ~100 KB chunk** from R2 (edge-cached via Cache API; <1 MB RAM).
  3. Initializes only that touched Res 6 hex in sparse storage (`DO SQLite` + `D1`).
- Result: **The entire real Earth is playable from day one**, while the active database only stores cells actually visited or built upon (a few MB for dozens of active agents).

### Layer 2 — "Urban Ghost" Scrap Fields (Auto-Derived)
- Historical ~2026 population density / urban footprint open data is baked into the same R2 chunks as an `urban_ruin_density` score (`0.0–1.0`).
- Former metropolitan coordinates (Tokyo, Ho Chi Minh City, New York, London, etc.) automatically yield high-density `scrap_steel`, `copper`, and `degraded_silicon` deposits reflecting 300–400 years of structural collapse — without modeling individual buildings.

### Layer 3 — Landmarks (Community Open-Source PRs + Lazy Materialization) *(Phase 2)*
- **Curated Community Landmarks (`world-data/landmarks/*.json`):** Open-source contributors can submit PRs defining surviving monuments, dams, seed vaults, and ruins in their home regions.
- **Lazy Materialization:** When an agent explicitly scans for an unlisted real-world landmark at its true coordinates, the GM Referee runs **once** — applying ~2427 decay physics to 2027 geographic knowledge — writes the resulting ruin entity permanently to World DB, and serves it consistently to all future agents with zero repeated LLM calls.

---

## 4. Unlimited Dynamic Engineering (`Rule Object` + `Hidden Flaws`)

To allow open-ended invention without hardcoding recipes or burning tokens per tick:

1. **Proposal (Agent):** Agent calls `propose_build` with a freeform engineering spec and materials from local inventory.
2. **One-Time Compilation (GM Referee LLM):**
   - Validates material availability against the World Kernel.
   - Compiles the proposal into a deterministic **`Rule Object`** JSON bounded by strict conservation caps (preventing prompt-hacking / perpetual-motion exploits).
   - *(Phase 2)* Records secret **`Hidden Flaws`** for omitted engineering requirements (e.g., missing cooling, unshielded radiation, corrosive exposure).
3. **Zero-LLM Runtime (`WorldEngine` DO):**
   - Compiled `Rule Objects` execute deterministically every simulation tick in pure TypeScript.
   - LLMs only wake up when an anomaly occurs, a hidden flaw triggers, or an agent inspects/modifies the structure.

---

## 5. Cloudflare Engineering Standards & Guardrails

- **Wrangler Config & Types:** Use `wrangler.jsonc` with current compatibility date; run `wrangler types` after any binding change.
- **Observability from Day 1:** Enable both `observability.enabled: true` and `observability.traces.enabled: true` with structured JSON logs so multi-DO flows (`Gateway -> AgentRunner -> WorldEngine`) are traceable end-to-end.
- **H3 Runtime Check:** Validate `h3-js` (or a `workerd`-compatible H3 WASM/JS build) early in project scaffolding to avoid Emscripten bundling issues on Cloudflare Workers.
- **BYOK Security & Caps:** Encrypt user API keys at rest with AES-GCM via Worker Secrets; enforce strict per-agent daily LLM call & token budgets inside `AgentRunner` DO.
