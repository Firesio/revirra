# Agents

Before the first edit of a session, read in this order:

1. [CLAUDE.md](CLAUDE.md): the invariants that are never broken.
2. [Guard Rails](docs/engineering/guardrails.md): why they exist, where each kind of change goes, which rules a machine checks, and when to stop and ask the owner.
3. The docs index at [docs/README.md](docs/README.md): which doc owns which fact.

`pnpm verify` is everything CI checks. A change is done when it passes with no rule relaxed to get there.
