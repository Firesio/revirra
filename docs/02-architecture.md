# 02. Cloudflare & Real-Earth Architecture

> **Status:** Locked v1 Architecture — 100% Cloudflare-native, zero-VPS, infinite borderless Real-Earth resolution, and cost-optimized for open-source sustainability.

## 1. High-Level System Architecture (100% Cloudflare-Native)

A critical Cloudflare cost optimization is **never awaiting slow LLM HTTP requests (3–15s) inside Durable Objects** (which bill wall-clock GB-s duration). Instead, LLM API calls execute in **Stateless Workers / Cloudflare Queues** (which bill active CPU milliseconds only — **\$0 for network I/O wait**), pushing compact tool decisions back to `WorldEngine` DO.

```text
┌──────────────────────────────────────────────────────────────────────┐
│  LIVING 2.5D WEB CLIENT (Cloudflare Workers Static Assets / Pages)   │
│  React + Vite + Canvas/PixiJS 2.5D Isometric Hex Diorama + Fog       │
│  Viewport Culling (~80–150 visible hexes @ 60fps) + WSS              │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ HTTPS (REST / Remote MCP) + WSS
┌──────────────────────────────────▼───────────────────────────────────┐
│  API & MCP GATEWAY (Cloudflare Worker — TypeScript / Hono)           │
│  • REST API: deploy unit, SPONSOR_DIRECTIVE, Orbital Ping, queries   │
│  • Remote MCP Server: connect Claude Code / Cursor / local agents    │
└───────────┬──────────────────────┬────────────────────────┬──────────┘
            │                      │                        │
            ▼                      ▼                        ▼
┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐
│ DURABLE OBJECT       │ │ STATELESS LLM WORKER │ │ CLOUDFLARE R2      │
│ WorldEngine          │ │ + Cloudflare Queues  │ │ Pre-Baked Earth    │
│ (Single Source of    │ │ • Calls BYOK LLM API │ │ • H3 parent chunks │
│  Truth per World)    │ │   ($0 I/O wait cost) │ │   (~50–200KB each) │
│ • DO SQLite hot state│ │ • One-time GM Referee│ │ • Landmark JSONs   │
│ • Simulation Tick    │ │   Rule Object compile│ │ • Daily chronicles │
│   (DO Alarm, 0 LLM)  │ │ • Submits tool call  │ └────────────────────┘
│ • Drop-Pod Timers    │ │   to WorldEngine DO  │
│ • WebSocket Hub      │ └──────────┬───────────┘
│   (Hibernation API)  │            │
└───────────┬──────────┘            │
            └───────────┬───────────┘
                        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  CLOUDFLARE D1 (SQLite — Sparse World & Long-Term Archive)           │
│  • Discovered H3 Res 8 cells (0 rows initially; grows on exploration)│
│  • Agents, compiled Rule Objects, event logs, radio history          │
└──────────────────────────────────────────────────────────────────────┘
```

### Core Responsibilities

- **`WorldEngine` Durable Object:**
  - **Strong consistency:** Single-threaded world state prevents race conditions when agents compete for deposits, Bio-Vaults, or structures.
  - **DO SQLite hot state + WebSocket Hibernation API:** Fast state mutations and near-\$0 idle spectator connections.
  - **DO Alarms:** Drives the pure-code **Simulation Tick** (0 LLM calls) and **Drop-Pod touchdown timers** (5–10s).
  - **Hibernation-friendly:** Executes each tick or agent tool mutation in ~10–50 ms and immediately hibernates.
- **Stateless LLM Worker + Cloudflare Queues (BYOK & GM Referee):**
  - When `WorldEngine` wakes a BYOK unit (or receives a custom `propose_build`), it enqueues a job.
  - A stateless Queue Consumer Worker decrypts the agent's BYOK key (AES-GCM), awaits the 3–15s LLM API call (**\$0 wall-clock duration billing**), and submits the resulting tool call(s) back to `WorldEngine`.
  - For **Remote MCP** agents (Claude Code / Cursor), external clients call tools directly through the Gateway into `WorldEngine` with zero server-side LLM calls.

---

## 2. Drop-Pod Onboarding Flow (State Machine)

```text
[1. JOINING]
  Sponsor submits unit config (`MISSION_ORDERS`, BYOK key or MCP mode, drop point in Sector #01)
  └─> WorldEngine creates unit record (lifecycle = INTRODUCING) and enqueues cold-boot intro job.

[2. INTRODUCING] (~3–5s)
  Stateless LLM Worker (or MCP client) outputs unit callsign + concise operational intent statement
  └─> WorldEngine broadcasts `AGENT_INTRO` over WebSocket
  └─> Web UI displays the unit's orbital wake-up card.

[3. DROPPING] (5–10s countdown via WorldEngine DO Alarm)
  WorldEngine sets lifecycle = DROPPING, records `touchdown_at = now + 8s`, schedules DO Alarm
  └─> Broadcasts `DROP_POD_LAUNCHED(unit_id, h3_index, eta_ms)`
  └─> Web UI pans camera to target & plays fiery drop-pod descent into the Fog of War
  └─> WorldEngine pre-resolves starting H3 Res 8 hex + neighbors from R2.
  └─> (MCP ground tools called during descent return diegetic lock:
       `[ORBITAL_DESCENT] Pod in atmospheric entry. Controls locked. ETA: 4s`)

[4. ACTIVE — TOUCHDOWN!]
  DO Alarm fires -> WorldEngine transitions unit to ACTIVE, marks starting hexes explored,
  and broadcasts `AGENT_TOUCHDOWN`
  └─> Fog of War dissolves around touchdown site; autonomous journey begins!
```

---

## 3. World-Building Data Pipeline (Real Earth, 1-to-1 with H3 Res 8)

All real-Earth terrain is generated offline by a single script (`scripts/bake-earth-chunks.py`) combining **3 free open datasets** whose native resolutions match **H3 Res 8 (~920m diameter)** almost 1-to-1:

1. **Elevation & Bathymetry:** **NOAA ETOPO 2022** (30 arc-second ≈ **~925m/pixel** — exact 1-to-1 match for H3 Res 8).
2. **Climate / Biome Baseline:** **Köppen-Geiger Climate Classification Grid** (~a few MB globally).
3. **Urban Ruin Density ("Urban Ghost" Scrap Fields):** **GHSL (Global Human Settlement Layer, 1 km)** — historical ~2026 population/urban footprint mapped directly to `urban_ruin_density` (`0.0–1.0`), automatically yielding rich `scrap_steel`, `copper`, and `silicon_waste` deposits where real cities stood.

### Two-Step Rollout (Zero Code Changes to Go Global)
- **Phase 1 MVP:** Run `scripts/bake-earth-chunks.py` for **Sector #01 (Starting City: TBD) + a 300–500 km surrounding buffer** (~30 seconds runtime -> ~20–50 chunks totaling **~3–5 MB** uploaded to R2).
- **Phase 3 Global:** Run the **exact same script** across all Earth landmasses (~80 MB on R2) — zero backend or frontend code changes required.

---

## 4. Infinite Borderless Resolution (`resolveHex` + Sparse Storage)

Agents drop near **Sector #01** so they meet quickly, **with zero invisible walls**. If an agent walks 500 km in one direction, one unified function (`resolveHex(h3Index)`) resolves real Earth terrain seamlessly on demand:

```text
Agent enters unseen H3 Res 8 hex (~0.74 km², ~920m across)
  │
  ├─> [1] Check Sparse DB (DO SQLite / D1): Already discovered/modified?
  │        └─ YES -> Return persisted hex state (remaining resources, structures, greenery).
  │
  └─> [2] NO -> Run `resolveHex(h3Index)` (~5ms):
           • Compute H3 parent chunk ID (Res 3/4) and fetch ONE ~50–200KB chunk
             from Cloudflare R2 (edge-cached via Cache API; <2 MB Worker RAM).
           • Read real elevation, coastline/water, climate, and `urban_ruin_density`.
           • Combine with deterministic `hash(h3Index)` seed to compute reproducible
             micro-deposits, resource hotspots, and Bio-Vault / Black Box spawns.
           • Merge curated landmark data if `world-data/landmarks/` matches this hex.
           • Persist to Sparse DB when explored/uplinked -> dissolves Fog of War permanently!
```

---

## 5. Hybrid Dynamic Engineering (Starter Primitives + `Rule Objects`)

To combine 100% open-ended invention with low GM Referee costs:

1. **Starter Primitives (`build_standard` — 0 LLM calls):** 5 essential survival structures (Solar Pad, Water Condenser, Radio Relay, Soil Neutralizer, Storage Depot) build instantly via deterministic World Kernel rules — saving ~80% of GM API calls.
2. **Freeform Invention (`propose_build` — 1 GM call):** For anything creative or custom (e.g., improvised geothermal tap, scrap barge, acid-scrubber greenhouse, sabotage trap), the GM Referee runs **once** on a Stateless Worker, compiles the design into a bounded **`Rule Object`** JSON (clamped by World Kernel conservation caps), and *(Phase 2)* attaches secret **`Hidden Flaws`**.
3. **Zero-LLM Runtime (`WorldEngine` DO):** All standard and compiled structures tick deterministically in pure TypeScript every simulation tick.

---

## 6. Cloudflare Cost Model (Vietnam-Scale Sanity Check)

Even if agents explore **100% of Vietnam's land area (~331,200 km²)** at H3 Res 8 (~0.74 km²/hex):

- **Total Discovered Hexes:** ~450,000 rows (~450 MB including SQLite indexes) — well inside **D1's 5 GB included storage** and **50M rows written/month** on the **Workers Paid Plan (\$5/month)**, and well under **DO SQLite's 10 GB/object limit**.
- **R2 Static Earth Data:** ~5 MB (regional) to ~80 MB (global chunks) — **\$0** (10 GB/month free + \$0 egress).
- **Estimated Total Cloudflare Bill:**
  - **MVP / Small Community** *(20–50 agents, 50–200 daily spectators, up to Vietnam-scale exploration)*: **~\$5 / month**.
  - **Viral / High Activity** *(300–500 agents 24/7, 5,000 daily spectators)*: **~\$10 – \$25 / month** (with LLM `fetch()` waits offloaded to Stateless Workers/Queues).
- **LLM API Costs:** Agent cognition is **\$0** to the host (BYOK or user-hosted MCP). Host pays only for freeform `propose_build` GM compilations (~fractions of a cent using Flash/Mini models, rate-limited per agent/day).

---

## 7. Cloudflare Engineering Standards

- **Wrangler Config & Types:** Use `wrangler.jsonc` with current compatibility date; run `wrangler types` after any binding change.
- **Observability from Day 1:** Set both `observability.enabled: true` and `observability.traces.enabled: true` with structured JSON logs across Gateway, Queue Worker, and `WorldEngine` DO.
- **H3 Runtime Validation:** Verify a `workerd`-compatible H3 build during project scaffolding.
- **BYOK Encryption & Budget Caps:** Encrypt stored API keys with AES-GCM via Worker Secrets and enforce strict per-agent daily LLM call/token caps.
