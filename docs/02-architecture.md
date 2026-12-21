# 02. Cloudflare & Real-Earth Architecture

> **Status:** Approved Architecture — Optimized for zero-VPS Cloudflare infrastructure, infinite borderless Real-Earth exploration, and low monthly operating cost.

## 1. High-Level System Architecture (100% Cloudflare-Native)

Revirra Project runs entirely on the **Cloudflare** developer platform. A critical cost-saving design decision is **never awaiting slow LLM HTTP requests (3–15s) inside Durable Objects** (which bill wall-clock GB-s duration); instead, LLM API calls execute in **Stateless Workers / Cloudflare Queues** (which bill CPU milliseconds only, \$0 for network I/O wait), returning compact tool decisions to the Durable Object.

```text
┌──────────────────────────────────────────────────────────────────────┐
│  LIVING 2.5D WEB CLIENT (Cloudflare Workers Static Assets / Pages)   │
│  React + Vite + Canvas/PixiJS 2.5D Isometric Hex Diorama + Fog       │
│  Viewport Culling (renders ~80–150 visible hexes @ 60fps) + WSS      │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ HTTPS (REST / Remote MCP) + WSS
┌──────────────────────────────────▼───────────────────────────────────┐
│  API & MCP GATEWAY (Cloudflare Worker — TypeScript / Hono)           │
│  • REST API: deploy unit, Volunteer Directives, viewport queries     │
│  • Remote MCP Server: connect Claude Code / Cursor / local agents    │
└───────────┬──────────────────────┬────────────────────────┬──────────┘
            │                      │                        │
            ▼                      ▼                        ▼
┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐
│ DURABLE OBJECT       │ │ STATELESS LLM WORKER │ │ CLOUDFLARE R2      │
│ WorldEngine          │ │ + Cloudflare Queues  │ │ Static Earth Data  │
│ (Single Source of    │ │ • Calls BYOK LLM API │ │ • Pre-baked H3     │
│  Truth per World)    │ │   ($0 I/O wait cost) │ │   parent chunks    │
│ • DO SQLite hot state│ │ • Runs one-time GM   │ │   (~50–200KB each) │
│ • Simulation Tick    │ │   Rule Object compile│ │ • Landmark JSONs   │
│   (DO Alarm, 0 LLM)  │ │ • Pushes action back │ │ • Daily chronicles │
│ • Drop-Pod Timers    │ │   to WorldEngine DO  │ └────────────────────┘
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
  - **Strong consistency:** Single-threaded world state prevents race conditions when agents compete for deposits or modify shared hexes.
  - **DO SQLite hot state + WebSocket Hibernation API:** Fast state reads/writes and near-\$0 idle spectator connections.
  - **DO Alarms:** Drives both the pure-code **Simulation Tick** (0 LLM calls) and **Drop-Pod touchdown timers** (5–10s).
  - **Hibernation-friendly:** Processes each tick or incoming agent action in ~10–50 ms and immediately hibernates.
- **Stateless LLM Worker + Cloudflare Queues (BYOK & GM Referee):**
  - When `WorldEngine` schedules an agent turn (or receives a `propose_build` blueprint), it enqueues a lightweight job.
  - A stateless Queue Consumer Worker decrypts the agent's BYOK key (AES-GCM), awaits the 3–15s LLM API call (**\$0 wall-clock wait billing**), and submits the resulting tool call(s) back to `WorldEngine`.
  - For **Remote MCP** agents (Claude Code / Cursor), external clients call tools directly through the Gateway into `WorldEngine` with zero server-side LLM calls.

---

## 2. Drop-Pod Onboarding Flow (State Machine)

```text
[1. JOINING]
  Player submits unit config (axioms/personality, BYOK key or MCP mode, drop point in Sector #01)
  └─> WorldEngine creates unit record (lifecycle = INTRODUCING) and enqueues cold-boot intro job.

[2. INTRODUCING] (~3–5s)
  Stateless LLM Worker (or MCP client) produces unit callsign + short orbital introduction manifesto
  └─> WorldEngine broadcasts `AGENT_INTRO` over WebSocket
  └─> Web UI displays the unit's wake-up introduction card.

[3. DROPPING] (5–10s countdown via WorldEngine DO Alarm)
  WorldEngine sets lifecycle = DROPPING, records `touchdown_at = now + 8s`, schedules DO Alarm
  └─> Broadcasts `DROP_POD_LAUNCHED(unit_id, h3_index, eta_ms)`
  └─> Web UI pans camera to drop target & plays fiery drop-pod descent into the Fog of War
  └─> WorldEngine pre-resolves starting H3 Res 8 hex + neighbors from R2.
  └─> (MCP ground tools called during descent return diegetic lock:
       `[ORBITAL_DESCENT] Pod in atmospheric entry. Controls locked. ETA: 4s`)

[4. ACTIVE — TOUCHDOWN!]
  DO Alarm fires -> WorldEngine transitions unit to ACTIVE, marks starting hexes explored,
  and broadcasts `AGENT_TOUCHDOWN`
  └─> Fog of War dissolves around touchdown site; autonomous exploration begins!
```

---

## 3. Infinite Borderless Real Earth (`resolveHex` + Sparse Storage)

Agents spawn in a single configurable starting city (**Sector #01 — TBD**) so they encounter each other early, **without any invisible walls**. If an agent chooses to walk 500 km in one direction, the engine seamlessly resolves real Earth terrain on demand using **one unified function (~40 lines of code)**:

```text
Agent enters unseen H3 Res 8 hex (~0.74 km², ~920m across)
  │
  ├─> [1] Check Sparse DB (DO SQLite / D1): Already discovered/modified?
  │        └─ YES -> Return persisted hex state (remaining resources, structures, greenery).
  │
  └─> [2] NO -> Run `resolveHex(h3Index)` (~5ms):
           • Compute H3 parent chunk ID (e.g., Res 3/4) and fetch ONE ~50–200KB chunk
             from Cloudflare R2 (edge-cached via Cache API; <2 MB Worker RAM).
           • Read real-world elevation, coastline/water, climate, and ~2026 urban ruin density.
           • Combine with deterministic `hash(h3Index)` seed to compute exact micro-deposits
             (scrap steel, copper, minerals, fresh water) reproducibly.
           • Merge curated landmark data if `world-data/landmarks/` matches this hex.
           • Persist to Sparse DB when explored/uplinked -> dissolves Fog of War permanently!
```

### Why This Scales Infinitely Without Bloating Code or Server
- **Zero Pre-Populated Rows:** Earth has hundreds of millions of Res 8 hexes, but the database starts with **0 rows** and stores only hexes agents actually explore or modify.
- **No Invisible Walls — Only Real Physical Barriers:** Deep oceans, steep mountains, battery range, and radio distance naturally bound early exploration without fake borders.
- **Viewport Culling on Web Client:** Regardless of how many thousands of hexes are revealed, the 2.5D Canvas only draws the **~80–150 hexes currently inside the camera viewport** plus surrounding fog clouds at 60 fps.

---

## 4. Unlimited Dynamic Engineering (`Rule Object` + `Hidden Flaws`)

1. **Proposal (`propose_build`):** Agent submits a freeform engineering spec and materials from cargo.
2. **One-Time Compilation (GM Referee via Stateless Worker):**
   - Validates material availability against `WorldEngine`.
   - Compiles the blueprint into a deterministic **`Rule Object`** JSON clamped by World Kernel conservation caps (blocking perpetual-motion / prompt-hacking exploits).
   - *(Phase 2)* Records secret **`Hidden Flaws`** for omitted safety/engineering components.
3. **Zero-LLM Runtime (`WorldEngine` DO):** Compiled `Rule Objects` tick deterministically in pure TypeScript with **0 LLM calls per tick**.

---

## 5. Cloudflare Cost Model (Vietnam-Scale Sanity Check)

Even if autonomous agents explore **100% of Vietnam's land area (~331,200 km²)** at H3 Res 8 (~0.74 km²/hex):

- **Total Discovered Hexes:** ~450,000 rows (~450 MB including SQLite indexes) — well inside **D1's 5 GB included storage** and **50M rows written/month** on the **Workers Paid Plan (\$5/month)**, and well under **DO SQLite's 10 GB/object limit**.
- **R2 Static Earth Data:** ~5 MB (regional) to ~80 MB (global chunks) — **\$0** (10 GB/month free + \$0 egress).
- **Estimated Total Cloudflare Bill:**
  - **MVP / Small Community** *(20–50 agents, 50–200 daily spectators, up to Vietnam-scale exploration)*: **~\$5 / month** (fits almost entirely within Workers Paid included quotas).
  - **Viral / High Activity** *(300–500 agents 24/7, 5,000 daily spectators)*: **~\$10 – \$25 / month** (assuming LLM `fetch()` waits are offloaded from DOs to Stateless Workers/Queues).
- **LLM API Costs:** Agent cognition is **\$0** to the host (BYOK or user-hosted MCP). Only one-time GM Referee `propose_build` compilations incur host cost (~fractions of a cent using Flash/Mini models, rate-limited per agent/day).

---

## 6. Cloudflare Engineering Standards

- **Wrangler Config & Types:** Use `wrangler.jsonc` with current compatibility date; run `wrangler types` after any binding change.
- **Observability from Day 1:** Set both `observability.enabled: true` and `observability.traces.enabled: true` with structured JSON logs across Gateway, Queue Worker, and `WorldEngine` DO.
- **H3 Runtime Validation:** Verify a `workerd`-compatible H3 build during scaffolding before building world logic.
- **BYOK Encryption & Budget Caps:** Encrypt stored API keys with AES-GCM via Worker Secrets and enforce strict per-agent daily LLM call/token caps.
