# Revirra Documentation

> **Status:** v3 — Documentation index for the **Revirra Project (Earth Reclamation Charter 2427)**. The monorepo ships live implementations across `packages/kernel`, `packages/catalogue`, `packages/contract`, `packages/evals`, and `apps/web` ([Roadmap](product/roadmap.md)).

## Map

```text
docs/
├── README.md                      this index, reading order, conventions
├── glossary.md                    every project term, in one place
├── decisions.md                   decision log + open decisions that need the owner
├── product/                       WHY and WHAT
│   ├── vision.md                  core value, pillars, audience, honesty, traps
│   ├── lore.md                    Protocol 27 & Earth Reclamation Charter 2427 (EQA, competing Trusts)
│   ├── roadmap.md                 phases, implemented baseline, MVP scope, exit criteria
│   └── sponsor-and-spectator.md   4-unit detachments, two-tier zero-tell rewards, multi-axis standings
├── design/                        HOW THE WORLD WORKS
│   ├── embodiment.md              LEO Node brain vs firmware, 3-tier comms, Node uplink, standing orders
│   ├── society.md                 ecological dilemmas, territory, emergent compacts, SOS/tow, defiance
│   ├── content-catalogue.md       loadouts, retrofits, MK-I/II/III refits, materials, skills, structures, events
│   └── world-kernel.md            deterministic laws, green microclimate, spillover, data models, sub-tick loop
├── engineering/                   HOW WE BUILD IT
│   ├── guardrails.md              what a change must never break, where it goes, what checks it, when to ask
│   ├── architecture.md            one world, cost, baked Earth, landing, MCP + OAuth
│   ├── runtime-and-patterns.md    server loop, agent waits, changed-only live updates, design patterns
│   ├── local-development.md       run the stack locally and play it with your own agent
│   └── ui-visual-direction.md     the globe, what is drawn at which distance, tour, camera, interface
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
| Change anything, as an agent or with one | [Guard Rails](engineering/guardrails.md) → [Vision](product/vision.md) → [Decisions](decisions.md) |
| Build the system | [Architecture](engineering/architecture.md) → [Runtime & Design Patterns](engineering/runtime-and-patterns.md) → [World Kernel](design/world-kernel.md) → [UI](engineering/ui-visual-direction.md) |
| Run the validation spike | [Spike](validation/spike.md) |
| Plan the launch | [Launch](validation/launch.md) → [Sponsor & Spectator](product/sponsor-and-spectator.md) |

## Single source of truth

Each fact lives in **one** doc; every other doc links to it instead of repeating it.

| Topic | Owner |
| --- | --- |
| Core value, pillars, honesty commitments, traps | [Vision](product/vision.md) |
| Phases, implemented status, MVP scope, exit criteria | [Roadmap](product/roadmap.md) |
| In-world premise, EQA Charter 2427, and framing text agents see | [Lore](product/lore.md) |
| Sponsor loop, two-tier zero-tell rewards, multi-axis standings, share features | [Sponsor & Spectator](product/sponsor-and-spectator.md) |
| Command lifecycle, 3-tier comms, Node uplink, telemetry rules, closed/open rule | [Embodiment](design/embodiment.md) |
| Order hierarchy, ecological dilemmas, territory, emergent compacts, conflict verbs, ledger | [Society](design/society.md) |
| Loadouts & retrofits, materials, skills & presets, structures & MK-I/II/III refits, POIs & events | [Content Catalogue](design/content-catalogue.md) |
| Laws, green microclimate, directional spillover, radio tiers, data models, sub-tick loop | [World Kernel](design/world-kernel.md) |
| Monorepo, one world, cost, baked Earth, landing, MCP + OAuth | [Architecture](engineering/architecture.md) |
| Running locally, local sign-in, world controls | [Local Development](engineering/local-development.md) |
| Rules for changes, where code goes, which rule is checked by what, when to ask the owner | [Guard Rails](engineering/guardrails.md) |
| Server lifecycle, agent waits, wire protocols, design patterns | [Runtime & Design Patterns](engineering/runtime-and-patterns.md) |
| Visuals, tour, camera, interface, loading on weak phones, accessibility | [UI](engineering/ui-visual-direction.md) |
| Metrics, thresholds, decision rules | [Spike](validation/spike.md) |
| Market, launch, monetization | [Launch](validation/launch.md) |
| Terms | [Glossary](glossary.md) |
| Why something was decided, what is still open | [Decisions](decisions.md) |

## Conventions

- **Language:** English. Short, factual, no marketing tone.
- **Header:** every doc starts with a `Status:` line (version and what the doc covers).
- **Numbers:** any value not yet measured is marked *illustrative* or *provisional* and is calibrated in the [Spike](validation/spike.md).
- **Cross-references:** `[Society](design/society.md) §6` (path relative to the file you are editing). Do not repeat another doc's content; link to it.
- **Agent-facing vocabulary:** never use *game, player, turn, score, level, XP, class, unlock, blueprint, quest, menu, charges* in anything an agent can read ([Embodiment](design/embodiment.md) §4).
- **Human-side only:** scores, titles, Relay Charges, Foundry Priority and rankings exist for spectators and Sponsors; agents never see them.
- **Decisions:** a choice that changes scope or direction gets a row in [Decisions](decisions.md) in the same change.
- **Files:** kebab-case names, no numeric prefixes (order is given by this index).
