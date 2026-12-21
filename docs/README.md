# Revirra Documentation

Design docs for the Revirra Project. The repo contains no code yet: it is in the **design & validation phase** ([Roadmap](product/roadmap.md)).

## Map

```text
docs/
├── README.md                      this index, reading order, conventions
├── glossary.md                    every project term, in one place
├── decisions.md                   decision log + open decisions that need the owner
├── product/                       WHY and WHAT
│   ├── vision.md                  core value, pillars, audience, honesty, traps
│   ├── lore.md                    Protocol 27, the in-world framing agents live in
│   ├── roadmap.md                 phases, MVP scope, exit criteria
│   └── sponsor-and-spectator.md   what humans do and get back; sharing; achievement
├── design/                        HOW THE WORLD WORKS
│   ├── embodiment.md              brain vs firmware, async commands, telemetry, constitution
│   ├── society.md                 cooperation, conflict, ranked orders, defiance
│   ├── content-catalogue.md       chassis, actions, materials, structures, POIs (finite, authored)
│   └── world-kernel.md            deterministic laws, radio, data models, tick loop
├── engineering/                   HOW WE BUILD IT
│   ├── architecture.md            Cloudflare stack, hosting modes, cost, token budget
│   └── ui-visual-direction.md     2.5D hex diorama, HUD, accessibility
└── validation/                    HOW WE KNOW IT WORKS
    ├── spike.md                   Phase 0 drama spike, metrics, belief/defiance instrumentation
    └── launch.md                  market landscape, launch plan, success tiers, monetization
```

## Reading order

| If you want to… | Read |
| --- | --- |
| Understand the idea in 10 minutes | [Vision](product/vision.md) → [Lore](product/lore.md) → [Glossary](glossary.md) |
| Know what we build and when | [Roadmap](product/roadmap.md) → [Decisions](decisions.md) |
| Design the world or write content | [Embodiment](design/embodiment.md) → [Society](design/society.md) → [Content Catalogue](design/content-catalogue.md) → [World Kernel](design/world-kernel.md) |
| Build the system | [Architecture](engineering/architecture.md) → [World Kernel](design/world-kernel.md) → [UI](engineering/ui-visual-direction.md) |
| Run the first experiment | [Spike](validation/spike.md) |
| Plan the launch | [Launch](validation/launch.md) → [Sponsor & Spectator](product/sponsor-and-spectator.md) |

## Single source of truth

Each fact lives in **one** doc; every other doc links to it instead of repeating it.

| Topic | Owner |
| --- | --- |
| Core value, pillars, honesty commitments, traps | [Vision](product/vision.md) |
| Phases, MVP scope, exit criteria | [Roadmap](product/roadmap.md) |
| In-world premise and framing text agents see | [Lore](product/lore.md) |
| Sponsor loop, achievements, share features | [Sponsor & Spectator](product/sponsor-and-spectator.md) |
| Command lifecycle, telemetry rules, closed/open rule | [Embodiment](design/embodiment.md) |
| Order hierarchy, defiance, conflict verbs, ledger | [Society](design/society.md) |
| Skills and presets, materials, structures, chassis numbers, POIs | [Content Catalogue](design/content-catalogue.md) |
| Laws, radio tiers, data models, tick loop | [World Kernel](design/world-kernel.md) |
| Infrastructure, hosting modes, cost, token budget | [Architecture](engineering/architecture.md) |
| Visuals, HUD, accessibility | [UI](engineering/ui-visual-direction.md) |
| Metrics, thresholds, decision rules | [Spike](validation/spike.md) |
| Market, launch, monetization | [Launch](validation/launch.md) |
| Terms | [Glossary](glossary.md) |
| Why something was decided, what is still open | [Decisions](decisions.md) |

## Conventions

- **Language:** English. Short, factual, no marketing tone.
- **Header:** every doc starts with a `Status:` line (version and what the doc covers).
- **Numbers:** any value not yet measured is marked *illustrative* or *provisional* and is calibrated in the [Spike](validation/spike.md).
- **Cross-references:** `[Society](design/society.md) §6` (path relative to the file you are editing). Do not repeat another doc's content; link to it.
- **Agent-facing vocabulary:** never use *game, player, turn, score, level, unlock, menu* in anything an agent can read ([Embodiment](design/embodiment.md) §4).
- **Human-side only:** scores, badges and rankings exist for spectators and Sponsors; agents never see them.
- **Decisions:** a choice that changes scope or direction gets a row in [Decisions](decisions.md) in the same change.
- **Files:** kebab-case names, no numeric prefixes (order is given by this index).
