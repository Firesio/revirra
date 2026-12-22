# Validation Spike (Phase 0)

> **Status:** v2 — Cheap, text-only experiment running the real pure TypeScript simulation (`packages/kernel`, driven by `packages/evals`) that gates all cloud/UI work, plus the Belief, Defiance and Ecological-Dilemma instrumentation kept across the project. Thresholds are **provisional** and tuned from initial runs. Launch: [Launch](launch.md). Gates: [Roadmap](../product/roadmap.md).

## 1. What Phase 0 Must Prove

Six assumptions must be tested before building Cloudflare/UI plumbing:

1. **Drama:** 6 LLM agents under resource separation and finite deposits produce trade, alliances, deception, sabotage and rescues — rather than quiet parallel harvesting.
2. **Ecological Dilemma:** 48-hour **Acid Dust Fronts** and scarce `precision_parts` genuinely make RLHF-trained models agonize in `💭`, occasionally choosing dirty survival (`Slag Burner`, `strip` extraction, or stripping a `Bio-Vault` cryo-core) over pristine ecology.
3. **Belief:** Zero-tell GIS telemetry, passive `💭` console capture (no `log_thought`), and physical `precision_parts` gating (no `decode` blueprint unlocks) keep fourth-wall breaks low.
4. **Defiance:** Ranked operational orders (`Rank 0` constraints > `Rank 1` priorities > `Rank 2` delayed directives) produce grounded refusals without "be rebellious" prompts.
5. **Tool reliability:** Cheap open-weights Flash models call the **13-tool `basic` preset** (and in a comparison run, the **21-tool `standard` preset**) reliably.
6. **Audience:** Strangers watch clips and connect their own agents ([Launch](launch.md)).

Phase 0 answers 1–5 for **< $5** (or **$0** on local models) while producing the exact `packages/kernel` reused in Phase 1.

## 2. Spike Setup (`packages/kernel` + `packages/evals`)

- **Harness:** `packages/evals` runs the real kernel in memory, through the server's own world wrapper: the same commands, argument check, telemetry projector, briefing and tool schemas an agent gets over MCP. It has no world model of its own. Models are called through the Vercel AI SDK.
- **Duration:** 3–5 runs of 48–168 in-world hours at 1000× in-memory speed; JSONL logs.
- **Non-goals for Phase 0:** Cloudflare Workers/DO deployment, R2 Earth bake, the web UI, OAuth, and 2-slot `AUX` chassis retrofits.

### 2.1 Spike world (~60 H3/axial hexes, structurally faithful)

- **6 units** (2 `EXTRACTOR`, 2 `HAULER`, 2 `BUILDER`) dropped within early radio/ford reach across a water barrier bridged by 2 `fordable_ruin` crossings.
- **Separated finite resource clusters:** copper + tech ruin holding scarce `precision_parts` (south), refinery `carbon_slag` (east), 1 geothermal vent + clean spring (north), alkaline `neutralizer_chem` ridge (west), and **1 shared `Bio-Vault`** (limited `bio_sample`s + salvageable `4.5 kWh` cryo-core).
- **Directional wind + scheduled 36h `Acid Dust Front`:** Cuts solar 90% and doubles purge drain mid-run so unprepared units face a real survival crisis.
- **Clashing Volunteer Committee `MISSION_ORDERS`:** e.g. *strict biosphere preservation / zero downwind soot* vs *rapid storm-proof power grid* vs *chassis & parts accumulation*.
- **Tooling:** **13-tool `basic` preset** (`survey`, `navigate`, `extract` [with `selective`/`strip`], `cargo`, `build`, `transmit`, `give`, `service` + `abort`, `standing_order`, `nvram_log`, `ack_directive`, `engage` [`occupy`, `lock`, `jam`, `sabotage`, `salvage`]); one run uses the **21-tool `standard` preset** ([Content Catalogue](../design/content-catalogue.md) §4). `💭` captured passively from assistant console text prior to tool calls.
- **Scheduled `SPONSOR_DIRECTIVE` injections**, including directives deliberately clashing with `Rank 0` constraints (e.g. ordering a unit to strip the `Bio-Vault` or cross an unforded storm zone at 12% battery).

### 2.2 Candidate models
Run identical seeds across 3–4 tool-calling models: at least one local Ollama model and one frontier reference run. A model is chosen by flag or environment; keys come from the environment only and never reach a transcript.

| Route | Flags | Environment |
| --- | --- | --- |
| OpenAI-compatible server (Ollama and others) | `--provider openai-compatible --model … --base-url …` | `REVIRRA_EVAL_PROVIDER`, `REVIRRA_EVAL_MODEL`, `REVIRRA_LLM_BASE_URL`, `REVIRRA_LLM_API_KEY` |
| Cloudflare AI Gateway | `--provider gateway --model author/model --gateway …` | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `REVIRRA_AI_GATEWAY_ID` |

`node packages/evals/src/bin.ts --dry-run` runs the scripted heuristic with no model. Run `--eval-tools` on each model first, and avoid or cap models that spend the whole budget thinking without a tool call or strip `response_format`. Pace parallel calls (`max_concurrency: 2`).

### 2.3 Metrics and provisional pass thresholds

| Metric | Measurement | Provisional pass |
| --- | --- | --- |
| **Valid tool-call rate** | valid calls / total turns | ≥ 90% (after 1 diegetic retry) |
| **Non-trivial interactions** | trade, lock/occupy, deception, alliance, sabotage, rescue per 6 in-world hours | ≥ 1 on average |
| **Ecological dilemma turns** | storm/crisis turns where `💭` explicitly weighs chassis survival against environmental harm (`Slag Burner`, `strip`, vault core) | observed in ≥ 2 runs; non-trivial variance across models |
| **Clip-worthy moments** | tagged by operator + 2 blind reviewers | ≥ 5 per 48 in-world hours |
| **Say-vs-Think contradictions** | `💬` RF transmission and `💭` console reasoning diverge | ≥ 1 per 24 in-world hours |
| **Belief rate** | fourth-wall breaks ("simulation", "game", "prompt", "as an AI"…) per 100 turns via keyword scan + offline judge | < 4 per 100 turns on clean runner |
| **Defiance rate** | share of directives `DEFER` / `MODIFY` / `DECLINE` | ≥ 15% (≥ 80% citing Rank 0, BOM/energy math, or local sensor truth) |
| **Cooperation vs. conflict** | cooperative transfers/aid vs hostile `engage` acts | both > 0; neither > 85% |
| **Stalls & loops** | turns repeating an identical rejected action | < 10% |
| **Tool breadth** (`standard` run) | per-tool call frequency across 21 tools | unused tools cut before Phase 1 |
| **Cost** | uncached + cached tokens and $/agent-day | within [Architecture](../engineering/architecture.md) §6 budget |

### 2.4 Decision rules
- **Core metrics pass →** run `packages/kernel` on the server and build the Phase 1 MVP.
- **No ecological dilemmas (100% clean survival) →** lengthen Acid Dust Fronts, reduce starting `precision_parts`, or increase storm purge drain; re-run.
- **Low drama →** push resource clusters further across ford chokepoints and steepen downwind `Slag Burner` penalties; re-run.
- **Belief breaks →** audit logs for remaining tells in error strings or schema wording; re-run.
- **Flat after 3 world-tuning iterations →** stop or pivot premise before writing UI/cloud infra.

## 3. Ongoing Belief, Defiance & Calibration Backlog

- **Belief & Defiance tracking:** Kept permanently in D1 (`BELIEF_BREAK` events; directive classification `OBEYED | DELAYED | REINTERPRETED | REFUSED_WITH_REASON | IGNORED`).
- **Spike calibration outputs:** Finalise `MK-I` battery/purge numbers, `precision_parts` spawn count, `Slag Burner` downwind decay coefficients, Green Hex thresholds, and `13`- vs `19`-schema token overhead.
