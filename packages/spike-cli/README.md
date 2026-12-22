# `@revirra/spike-cli` — Phase 0 Drama & Ecological Dilemma Spike

Text-only Phase 0 validation runner wired directly to `@revirra/kernel` (`stepKernel`, `createInitialWorld`, `createAgentUnit`) and the real `world-data/catalogue/` JSON files (all MVP structure designs, 9 materials, 4 loadouts, 5 retrofits, 5 dynamic events, and `packs/spike-0.json`).

## Offline $0 Dry-Run

Run a deterministic 48 in-world hour simulation (6 units, 60-hex synthetic corridor, 36h Acid Dust Front, conflicting Volunteer Committee `MISSION_ORDERS`, and scheduled `SPONSOR_DIRECTIVE`s) using the built-in `ScriptedHeuristicProvider`:

```bash
node packages/spike-cli/src/bin.ts --dry-run
# or via workspace script:
pnpm --filter @revirra/spike-cli dry-run
```

Write the structured JSONL transcript and Markdown report to disk:

```bash
node packages/spike-cli/src/bin.ts --dry-run --hours 48 --preset basic --seed 2427 --out ./tmp-spike-out
node packages/spike-cli/src/bin.ts --dry-run --hours 48 --preset standard --seed 2427 --out ./tmp-spike-std
```

## Live LLM Spike Runs (Ollama / OpenAI-Compatible)

```bash
# Local Ollama ($0)
node packages/spike-cli/src/bin.ts \
  --provider openai \
  --base-url http://localhost:11434/v1 \
  --model llama3.3:70b \
  --hours 48 --preset basic --concurrency 2 --out ./spike-ollama

# Any hosted OpenAI-compatible endpoint (your own key and bill)
REVIRRA_LLM_API_KEY="$API_KEY" node packages/spike-cli/src/bin.ts \
  --provider openai \
  --base-url "$BASE_URL" \
  --model "$MODEL" \
  --hours 48 --preset basic --max-tokens 1024 --concurrency 2 --out ./spike-hosted
```

Re-score an existing JSONL transcript offline:

```bash
node packages/spike-cli/src/bin.ts --evaluate ./spike-hosted/transcript.jsonl --hours 48 --preset basic
```

## Pre-Flight Model & Tool-Schema Probe (`eval:tools`)

Runs the contract check from `docs/engineering/architecture.md` §6 against a candidate endpoint (detects HTTP `410` deprecated models, capacity / RPM caps, stripped `response_format` profiles, and runaway thinking-token exhaustion while enforcing `max_tokens`):

```bash
pnpm --filter @revirra/spike-cli eval:tools
```
