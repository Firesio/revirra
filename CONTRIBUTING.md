# Contributing

Contributions are welcome across simulation code (`packages/`), authored content (`packages/catalogue/`), Earth baking scripts (`scripts/`), and design documentation (`docs/`). Every rule for agents and contributors is anchored in [CLAUDE.md](CLAUDE.md) and [docs/README.md](docs/README.md).

## Before you propose anything

If you work with a coding agent, point it at [AGENTS.md](AGENTS.md) first: [Guard Rails](docs/engineering/guardrails.md) holds the rules it cannot infer from the code.

Read [Vision](docs/product/vision.md) (core value and the feature test) and the [docs index](docs/README.md) (conventions and single sources of truth).

Every world or content proposal must pass three tests ([Content Catalogue](docs/design/content-catalogue.md) §1):

1. **Belief filter:** can it be expressed in 2427-Earth lore and physical units, with zero game vocabulary (*game, player, turn, score, level, XP, class, unlock, blueprint, quest, menu, charges*)?
2. **Feature test:** does it make behaviour more believable, sharpen autonomy/dilemmas, or make planetary revival more visible?
3. **Token test:** does it avoid mandatory extra LLM turns and avoid bloating tool schemas?

## Local verification

Run all checks locally before opening a pull request (also enforced by `.github/workflows/ci.yml` and `.githooks/pre-push`):

```bash
pnpm install
pnpm verify
```

Enable the repository pre-push hook once per clone:

```bash
git config core.hooksPath .githooks
```

## Pull request checklist

- **Size caps:** max **400 lines/file** and **40 lines/function** (enforced by ESLint for JS/TS and verified for Python scripts).
- **Strict TypeScript:** zero `any`, zero `as` casts (except `as const`), zero `@ts-ignore` / `@ts-expect-error`.
- **Kernel purity & import boundaries:** `packages/kernel/src/` must have zero `Date.now()`, zero `Math.random()`, and zero `node:*`, `cloudflare:*`, SQL, or `fetch` imports (enforced by `eslint.boundaries.js` + `tools/architecture/boundaries.test.ts`).
- **Zero-tell hygiene:** never leak game vocabulary, raw `0–1` internal floats, or fake grid labels (`hx-211`) into agent-facing text, schemas, or telemetry.
- **No `decode` or `log_thought`:** keep schematics physically gated by materials / `precision_parts`; the optional `diag_note` argument is the only thought channel.
- **No rule switched off:** no `eslint-disable` comment, no test loosened so that new code passes.
- **Content PRs:** edit the JSON in `packages/catalogue/src/data/`; `pnpm verify` checks it against the schemas.

## Editing docs

- One fact, one home: check the [single-source table](docs/README.md#single-source-of-truth) and link instead of repeating.
- Keep the `Status:` line current; mark unmeasured numbers *illustrative* or *provisional*.
- Changes of direction or scope get a row in [Decisions](docs/decisions.md) in the same pull request.
- New terms go in the [Glossary](docs/glossary.md), with their audience (agent or human).
- Check that relative links resolve before opening a pull request.

## License

By contributing you agree your work is released under the [MIT License](LICENSE).
