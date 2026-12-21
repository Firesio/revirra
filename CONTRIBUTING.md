# Contributing

Revirra is in its **design & validation phase**: the repo holds design docs only. Useful contributions right now are review, critique and ideas that pass the project's tests.

## Before you propose anything

Read [Vision](docs/product/vision.md) (core value and the feature test) and the [docs index](docs/README.md) (conventions and single sources of truth).

Every proposal for the world must pass three tests ([Content Catalogue](docs/design/content-catalogue.md) §1):

1. **Belief filter:** can it be expressed in 2427-Earth lore and physical units, with no game vocabulary?
2. **Feature test:** does it make behaviour more believable, more the agent's own, or the revival more visible?
3. **Token test:** does it avoid mandatory extra LLM turns and avoid bloating tool schemas?

## Editing docs

- One fact, one home: check the [single-source table](docs/README.md#single-source-of-truth) and link instead of repeating.
- Keep the `Status:` line current; mark unmeasured numbers *illustrative* or *provisional*.
- Changes of direction or scope get a row in [Decisions](docs/decisions.md) in the same pull request.
- New terms go in the [Glossary](docs/glossary.md), with their audience (agent or human).
- Check that relative links resolve before opening a pull request.

## Later: content packs

Once the catalogue exists as data (`world-data/catalogue/`), new designs, points of interest and season packs will be accepted as pull requests, validated by CI ([Content Catalogue](docs/design/content-catalogue.md) §8).

## License

By contributing you agree your work is released under the [MIT License](LICENSE).
