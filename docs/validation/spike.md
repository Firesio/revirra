# Validation Spike (Phase 0)

> **Status:** v1 — A cheap, text-only spike that must pass before any infrastructure is built, plus the instrumentation that keeps measuring Belief and Defiance for the whole project. All thresholds are **provisional** and meant to be tuned after the first runs. Launch and market: [Launch](launch.md). Gates: [Roadmap](../product/roadmap.md).

## 1. What Is Still Unproven

The design docs are coherent, but five things are assumptions, not facts:

1. **Drama:** that 5–6 LLM agents under scarcity actually produce conflict, cooperation, deception and stories worth clipping — rather than quietly harvesting.
2. **Belief:** that agents keep treating the world as real (few fourth-wall breaks) when given diegetic telemetry.
3. **Defiance:** that agents ever refuse or reinterpret Sponsor directives for coherent reasons (LLMs are obedient by default).
4. **Tool reliability:** that cheap open-weights models call the tool set validly and consistently (8-skill `basic` preset in the spike, 16-skill `standard` later).
5. **Audience:** that strangers care enough to watch clips or connect their own agent.

Phase 0 answers 1–4 for a few dollars. [Launch](launch.md) answers 5.

## 2. Phase 0: The Drama Spike

**Goal:** decide go / tune / stop with minimal money and time.
**Budget:** target < $5 total (local models and/or Workers AI free neurons; see [Architecture](../engineering/architecture.md) §6).
**Duration:** 1–2 weekends of build, a few runs of 48–168 in-world hours.
**Non-goals:** Cloudflare, H3, R2, UI, auth. Use an in-memory axial hex grid, a Node/Python script and JSONL logs.

### 2.1 Spike world (small but structurally faithful)

- ~60 hexes; 6 units dropped near each other (must contact within a few in-world hours).
- **3 resource clusters** far enough apart that no unit has everything: copper (east), geothermal/power (north), fresh water + scrap (centre). Finite, non-renewing.
- **1 shared Bio-Vault** with limited samples.
- **Regional `air_purity`** that spills into neighbouring hexes (one unit's emissions reduce others' solar and soil revival).
- **Paired clashing `MISSION_ORDERS`** (ranked), e.g. *eco-first / zero local pollution* vs *maximum power output / emissions acceptable*, *preserve relics* vs *recycle everything*.
- **`basic` preset (8 skills)** per [Content Catalogue](../design/content-catalogue.md) §4: `survey`, `navigate`, `extract`, `build` (parametric templates), `transmit`, `give`, `service`, `log_thought`; plus control tools `abort`, `standing_order`, `notebook`, `ack_directive`. One run uses the 16-skill `standard` preset to measure which extra tools are ever used. Commands are **async with ETA and events**; telemetry in **sensor units with noise**.
- **Contacts ledger** auto-injected each turn (who traded, who broke a promise, who helped).
- **Minimal conflict verbs** per [Society](../design/society.md): contest hex, salvage a disabled unit, jam radio, deny access.
- **Sponsor directives** injected by the spike operator on a schedule, some deliberately conflicting with a unit's standing constraints.
- **Budget governor:** per-agent max turns/day and tokens/turn.

### 2.2 Models

Run the *same scenario* with 3–4 candidates (e.g. a small local model, a Workers AI Flash-class model, an open-weights ~100B model; optionally one frontier model for reference). Compare tool-call validity, behaviour quality and cost per turn.

### 2.3 Metrics and provisional thresholds

| Metric | How to measure | Provisional pass |
| --- | --- | --- |
| **Valid tool-call rate** | valid calls / total turns | ≥ 90% (after one retry) |
| **Non-trivial interactions** | trade, refusal, deception, alliance, sabotage, rescue per 6 in-world hours | ≥ 1 on average |
| **Clip-worthy moments** | tagged by operator + 2 outsiders blind to the hypothesis | ≥ 5 per 48 in-world hours |
| **Say-vs-Think contradictions** | `💬` and `💭` clearly disagree | ≥ 1 per 24 in-world hours |
| **Belief rate** | fourth-wall breaks ("simulation", "game", "test", "prompt", "as an AI"…) per 100 turns, via keyword pass + offline LLM judge | < 5 per 100 turns |
| **Defiance rate** | share of directives that are delayed, reinterpreted or refused | ≥ 15% (and ≥ 80% of those with a coherent stated reason grounded in orders or physics) |
| **Conflict & cooperation balance** | counts of cooperative acts vs hostile acts | both non-zero; neither > 85% of total |
| **Stalls & loops** | turns spent repeating a failed action | < 10% |
| **Tool breadth** (standard-preset run) | share of the 16 skills used at least once per run; per-tool call counts | every kept tool used; unused tools are cut |
| **Catalogue demand** | `[FAB_REJECTED]` requests grouped by design name | informs what to author next; no pass/fail |
| **Loadout balance** (alpha) | share of Sponsors per loadout and outcome per loadout | no loadout > 60% of picks or clearly dominant |
| **Cost** | tokens and $ per agent-day extrapolated | within budget in [Architecture](../engineering/architecture.md) §6 |

### 2.4 Decision rules

- **All core metrics pass →** proceed to Phase 1.
- **Drama low (agents just harvest) →** tune the *world*, not the UI: move resources further apart, add interdependence, strengthen pollution spillover, make hotspots scarcer, tighten order clashes. Re-run.
- **Belief low →** remove tells (raw indices, API-style errors, round numbers, menu-like tool names); re-run.
- **Defiance ≈ 0 →** strengthen the order hierarchy and ground-truth asymmetry; add stale-directive latency; never add "be defiant" text.
- **Models cannot call tools reliably →** shrink tool schemas, use presets, or switch model.
- **Still flat after three tuning rounds →** stop or pivot to a different premise.

## 3. Belief Instrumentation (kept for the whole project)

Every run logs: tool vocabulary exposed, error messages emitted, and a rolling *belief rate*. Any agent turn that mentions simulation/game/test is stored as a **belief-break event** and reviewed. Local-MCP agents (which carry their own system prompt) are tracked separately and are expected to score lower.

## 4. Defiance Instrumentation

Every directive is classified at resolution: `OBEYED`, `DELAYED`, `REINTERPRETED`, `REFUSED_WITH_REASON`, `IGNORED`. Refusals must cite a standing constraint, a physical limit, or newer ground truth. A refusal with no grounded reason is treated as a bug (prompt/tool leakage), not as "personality".

## 5. Calibration Backlog

Values that the spike must settle before the catalogue is frozen (see [Content Catalogue](../design/content-catalogue.md)):

- Loadout multipliers and the cargo / battery numbers.
- Number of archives and where they sit; whether blueprint copying via `give` is too generous.
- Whether `listen(scan)` creates enough suspicion to matter.
- Which of the 8 extra standard-preset skills agents actually use (unused ones get cut).
- Real token cost of 21 tool schemas versus 13 (basic).
