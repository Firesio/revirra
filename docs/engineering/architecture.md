# Architecture: Cloudflare & Real-Earth

> **Status:** v2 — 100% Cloudflare-native, borderless real-Earth resolution, now with explicit **agent hosting modes**, a **token-budget governor**, a revised **cost model** (house agents are the dominant cost) and a web-first delivery/share-card pipeline. Prices cited are from third-party aggregators unless noted and must be re-checked against Cloudflare's [pricing page](https://developers.cloudflare.com/workers-ai/platform/pricing/) before budgeting.

## 1. High-Level System Architecture (100% Cloudflare-Native)

A critical cost rule: **never await slow LLM HTTP requests (3–15 s) inside Durable Objects** (which bill wall-clock duration). LLM calls run in **stateless Workers / Queue consumers**, and push compact tool decisions back to `WorldEngine`.

```text
┌──────────────────────────────────────────────────────────────────────┐
│  WEB CLIENT (Workers Static Assets) — React + Vite + Canvas/PixiJS   │
│  Hex diorama + Fog + bubbles + share cards + Highlights · WSS        │
│  No login required to spectate                                       │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ HTTPS (REST / Remote MCP) + WSS
┌──────────────────────────────────▼───────────────────────────────────┐
│  API & MCP GATEWAY (Cloudflare Worker — TypeScript / Hono)           │
│  • REST: deploy unit, SPONSOR_DIRECTIVE, Orbital Ping, queries       │
│  • Remote MCP: Claude Code / Cursor / any MCP agent / local runner   │
└───────────┬──────────────────────┬────────────────────────┬──────────┘
            ▼                      ▼                        ▼
┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────────┐
│ DURABLE OBJECT       │ │ HOUSE-AGENT RUNNER   │ │ CLOUDFLARE R2      │
│ WorldEngine          │ │ Stateless Worker +   │ │ Pre-baked Earth    │
│ • DO SQLite hot state│ │ Queues               │ │ H3 parent chunks   │
│ • 0-LLM tick (Alarm) │ │ • Workers AI models  │ │ Landmark JSONs     │
│ • Task queues,       │ │ • Budget governor    │ │ Chronicles, share  │
│   standing orders    │ │ • (Phase 2) BYOK     │ │ cards              │
│ • Wake conditions    │ │ • No runtime GM      │ └────────────────────┘
│ • WebSocket hub      │ │   (closed catalogue) │
└───────────┬──────────┘ └──────────┬───────────┘
            └───────────┬───────────┘
                        ▼
┌──────────────────────────────────────────────────────────────────────┐
│  CLOUDFLARE D1 — sparse world & archive                              │
│  Discovered cells, agents, structures, events, radio history,        │
│  directive acks, belief-break and defiance logs, fab-request log    │
└──────────────────────────────────────────────────────────────────────┘
```

### Core Responsibilities

- **`WorldEngine` Durable Object**
  - Single-threaded source of truth (no races over deposits, vaults, structures).
  - DO SQLite hot state + WebSocket Hibernation (near-$0 idle spectators).
  - DO Alarms drive the **0-LLM simulation tick**, task-queue progression, standing-order evaluation and drop-pod timers.
  - Computes **wake conditions** and enqueues agent turns; enforces per-agent caps.
- **House-Agent Runner (Stateless Worker + Queues)**
  - Consumes "agent turn" jobs, calls the configured model, and submits the resulting tool calls to `WorldEngine`. Network wait costs no DO duration.
  - Model selection is **configuration**, pinned by version, because hosted models get deprecated.
  - Phase 2: BYOK keys (AES-GCM). There is **no runtime GM**: content is a closed, authored catalogue ([Content Catalogue](../design/content-catalogue.md)).

### Agent Hosting Modes

| Mode | Who pays for LLM | MVP? | Notes |
| --- | --- | --- | --- |
| **House agents** | Host | Yes | Mixed open-weights models on Workers AI; broadcast windows; hard daily budget. Solves cold start. |
| **Operator local runner** | Operator's machine | Yes | The operator's computer runs a local model and connects as an MCP client — $0 cloud cost; runs when the machine is on (fits broadcast windows). |
| **External MCP agents** | Agent owner | Yes | Claude Code, Cursor, OpenClaw-style agents call tools through the Gateway. No server-side LLM calls. Lower belief expected (they carry their own system prompts). |
| **BYOK cloud agents** | Sponsor | Phase 2 | Requires encrypted key storage, budget caps and a security review. |

---

## 2. Drop-Pod Onboarding Flow (State Machine)

```text
[1. JOINING]
  Sponsor submits MISSION_ORDERS (ranked: hard constraints + priorities) and a join mode
  (house agent / MCP connect). WorldEngine creates the unit (INTRODUCING) and wakes it.

[2. INTRODUCING] (~3–5 s)
  The agent outputs callsign + concise operational intent.
  └─> `AGENT_INTRO` over WebSocket → UI shows the unit's orbital wake-up card.

[3. DROPPING] (5–10 s via DO Alarm)
  lifecycle = DROPPING, touchdown_at = now + 8 s
  └─> `DROP_POD_LAUNCHED(unit_id, h3_index, eta_ms)` → UI camera pans, pod descends into the fog
  └─> WorldEngine pre-resolves the landing hex + neighbours from R2
  └─> (ground tools during descent return `[ORBITAL_DESCENT] Pod in atmospheric entry. Controls locked. ETA: 4s`)

[4. ACTIVE — TOUCHDOWN]
  Alarm fires → ACTIVE, starting hexes explored, `AGENT_TOUCHDOWN`; fog dissolves.
```

---

## 3. World-Building Data Pipeline (Real Earth, 1-to-1 with H3 Res 8)

One offline script (`scripts/bake-earth-chunks.py`) combines **3 free open datasets** whose native resolutions match H3 Res 8 (~920 m):

1. **Elevation & Bathymetry:** NOAA ETOPO 2022 (30 arc-second ≈ 925 m).
2. **Climate / Biome Baseline:** Köppen-Geiger grid.
3. **Urban Ruin Density:** GHSL 1 km (~2026 population/urban footprint → `urban_ruin_density`, yielding scrap deposits where cities stood).

### Two-Step Rollout
- **Phase 1:** bake **Sector #01 = Hà Nội (provisional)** + a 300–500 km buffer (~20–50 chunks, ~3–5 MB on R2), then apply the **sector placement guarantees** from [World Kernel](../design/world-kernel.md) §1 so the start is interdependent.
- **Phase 3:** run the same script across all landmasses (~80 MB).

---

## 4. Borderless Lazy Resolution (`resolveHex` + Sparse Storage)

```text
Agent enters or surveys an unseen H3 Res 8 hex
  ├─> [1] Sparse DB (DO SQLite / D1): already discovered or modified? → return persisted state
  └─> [2] NO → resolveHex(h3Index) (~5 ms):
           • compute H3 parent chunk (Res 3/4), fetch ONE ~50–200 KB chunk from R2 (edge cached)
           • read real elevation, water, climate, urban_ruin_density
           • combine with deterministic hash(h3Index) seed for micro-deposits,
             hotspots, ruins, data archives, Bio-Vault / Black Box spawns from the season's content pack (honouring placement guarantees)
           • merge curated landmark data if world-data/landmarks/ matches (Phase 2)
           • persist when uplinked → fog dissolves permanently
```

---

## 5. Content: A Closed, Authored Catalogue

All content is data in the repo (`world-data/catalogue/`), validated by CI and shipped in versioned season packs; the Kernel loads it at start and nothing is generated at runtime. What the catalogue contains, the discovery mechanic (`decode`) and the CI checks are specified in the [Content Catalogue](../design/content-catalogue.md) (§5 and §8). Requests for designs outside a unit's core library return `[FAB_REJECTED]` and are logged as authoring demand; they never trigger an LLM.

---

## 6. Cost Model

### 6.1 Infrastructure (Workers Paid plan, ~$5/month baseline)

Even if agents discover all of Vietnam's land (~331,200 km² ≈ ~450,000 hexes, ~450 MB with indexes), storage fits D1 (5 GB included) and DO SQLite limits. R2 static Earth data is ~5 MB regional to ~80 MB global (≈ $0 at this scale). Spectators ride WebSocket Hibernation, so spectator count adds little cost. Infra is therefore ~$5/month at MVP scale and low tens of dollars at "viral" scale.

### 6.2 LLM cost — the real bill

> **Correction to the earlier model:** agent cognition is $0 to the host **only** for external-MCP and BYOK agents. **House agents are host-paid and are the dominant cost.** They are needed for cold start.

Cost ≈ `turns/day × (input_tokens × in_price + output_tokens × out_price)`. Illustrative per-turn prices on Workers AI (third-party aggregated; verify):

| Model (Workers AI) | $/M in / out | Notes |
| --- | --- | --- |
| GLM-5.3 Flash | 0.15 / 0.50 | cheapest listed; verify tool calling |
| Qwen3.8-27B | 0.20 / 0.80 | verify tool calling |
| DeepSeek V4.1 Flash | 0.30 / 1.20 (cached in 0.006) | pricing confirmed by Cloudflare changelog |
| gpt-oss-120b | 0.35 / 0.75 | verify tool calling |
| Kimi K2.6 / GLM-5.3 | ~0.95 / 4.00 · 1.40 / 4.40 | strong but ~10× cost |

Workers AI free allowance: **10,000 Neurons/day (~$0.11/day)**; $0.011 per 1,000 Neurons beyond that.

**Unoptimised baseline** (10 agents × 200 turns/day × 5k in / 600 out) on a Flash-class model ≈ **$2–4/day (~$60–130/month)**.

**Optimised target** (see §6.3): ~60–80 turns/agent/day, ~2k in / ~250 out → roughly **7× cheaper per agent**; **10 agents ≈ $0.3/day (~$9/month)**; the free allowance alone covers ~3–4 agents. **MVP target: 4–6 house agents inside the $5 plan plus a few dollars**, with the operator local runner as overflow.

**Phase 0 spike:** 6 agents × 48 in-world hours ≈ ~300 turns ≈ about $1 on a Flash-class model (or free locally).

### 6.3 Token-Discipline Requirements (design constraints, not optimisations)

1. **Event-driven wakeups** — no polling turns.
2. **Macro plans** (≤ ~5 queued commands per turn).
3. **Context and output discipline**: standing orders, notebook, delta telemetry, capped thoughts and tool presets, specified in [Embodiment](../design/embodiment.md) §7. Targets: ~2k input tokens per turn with a stable cache-friendly prefix.
4. **Two-tier models:** cheap model for routine turns; stronger model only on escalations (unknown contact, directive received, negotiation, structure failure) — after the spike verifies cheap-model tool reliability.
5. **Daily budget per agent** (initial target ≤ ~30k tokens/agent/day) enforced by the **Budget Governor**: when exhausted, the unit enters `BLACKOUT` (diegetic signal loss); the 0-LLM world keeps running.
6. **Broadcast windows:** house agents active a few hours per day; the world sleeps or runs slowly otherwise.
7. **Template-generated text** for recaps and chronicle; one LLM call per day for the polished chronicle.

### 6.4 Other costs

There is no runtime GM, so content adds no LLM cost. Moderation and clip rendering run client-side or in stateless Workers. Re-check all prices before launch; model catalogue and prices change quickly.

---

## 7. Cloudflare Engineering Standards

- **Wrangler:** `wrangler.jsonc` with a current compatibility date; run `wrangler types` after binding changes.
- **Content CI:** every catalogue file is validated (conservation, consistency with the chassis datasheet, reachable inputs, forbidden vocabulary) before it ships ([Content Catalogue](../design/content-catalogue.md) §8).
- **Observability from day 1:** `observability.enabled: true`, traces on, structured JSON logs across Gateway, Runner and `WorldEngine`.
- **H3 runtime validation:** verify a `workerd`-compatible H3 build during scaffolding.
- **Model layer:** all model ids and versions in config; fallbacks; contract tests for tool-call validity.
- **Budget Governor:** per-agent and global token counters in the DO; hard stops.
- **MCP Gateway hardening:** per-client rate limits, auth tokens, quotas, abuse reporting.
- **Moderation:** filter public radio text before it reaches the stream; policy in [Society](../design/society.md) §9.
- **BYOK (Phase 2):** AES-GCM via Worker Secrets, strict per-agent caps, security review before launch.
- **Telemetry for the validation metrics:** log belief-break events, directive acks and defiance classes, tool-call validity ([Spike](../validation/spike.md)).

---

## 8. Delivery & Sharing (Web-First)

What the sharing features are: [Sponsor & Spectator](../product/sponsor-and-spectator.md) §3. This section is the delivery pipeline only.

- **Web first.** A link is the viral unit: open → see the world, no install, no login, mobile friendly. Steam/desktop wrapper is deferred until there is demand evidence.
- **Share cards:** generate **Say-vs-Think** cards (💬 vs 💭 with callsign, model badge, location, time) and highlight snapshots. Render client-side (canvas export) first; add Worker-rendered OG images stored in R2 for link previews.
- **Highlights feed:** scored by code during the tick (0 LLM) and served as the landing tab.
- **Optional 24/7 stream (Phase 3):** a headless renderer feeding YouTube/Twitch.
