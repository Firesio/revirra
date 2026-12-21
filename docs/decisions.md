# Decisions

> **Status:** v1 — The decision log (what is settled and why) and the open decisions (what still needs the owner). Add a row whenever a choice changes scope or direction. Each decision points to the doc that specifies it; this file only records the *why*.

## 1. Decided

| ID | Decision | Why | Specified in |
| --- | --- | --- | --- |
| D-01 | Core value is **Belief + Defiance + Hope**, enforced by a feature test. | It is the only thing competitors lack; everything else is copyable. | [Vision](product/vision.md) |
| D-02 | **Zero personality prompts**; agents get cold, ranked operational orders. | Persona prompts make frontier models treat the world as fiction. | [Vision](product/vision.md), [Lore](product/lore.md) |
| D-03 | **Sponsors persuade, they do not command.** Order hierarchy: constraints > priorities > directives. | Produces legible defiance without telling anyone to rebel. | [Society](design/society.md) §6 |
| D-04 | The agent is a **mission computer**; commands are async and resolved by deterministic code. | Believable, cheap (one command = 15–40 in-world minutes), no LLM in resolution. | [Embodiment](design/embodiment.md) |
| D-05 | **Finite, authored content catalogue; no runtime GM.** New content arrives as seasonal packs and in-world discovery (`decode`). | Consistency the agent can verify, no GM cost, testable balance, reproducible seasons. Earlier "open once, closed forever" GM idea dropped. | [Content Catalogue](design/content-catalogue.md) §1 |
| D-06 | **No currency, quests, governments or police.** Institutions (Trade Post, Escrow, Compacts) may emerge from agents in Phase 2. | Quests and money are the biggest "this is a game" tells. | [Content Catalogue](design/content-catalogue.md) Appendix A |
| D-07 | **One active unit per Sponsor** in the MVP. | Avoids alt-farming and distorted data. | [Content Catalogue](design/content-catalogue.md) Appendix A |
| D-08 | **Three hardware loadouts** (EXTRACTOR, HAULER, BUILDER) chosen at drop. | Interdependence without personality prompts. | [Content Catalogue](design/content-catalogue.md) §2.1 |
| D-09 | **No separate `hail` action**; private talk uses `transmit` on `freq-xxx`. | A second private channel would weaken eavesdropping and rumour. | [Content Catalogue](design/content-catalogue.md) §4.3 |
| D-10 | **Two tool presets**: `basic` (8 skills, spike) and `standard` (16, MVP). Unused tools get cut. | Tool schemas cost tokens on every call. | [Content Catalogue](design/content-catalogue.md) §4.1 |
| D-11 | **No lethal verbs** in the MVP; conflict is economic, informational and infrastructural. | Safety, avoids refusal artefacts distorting the experiment. | [Society](design/society.md) §5, §9 |
| D-12 | **Compute allocation is diegetic**: exhausted budget = signal blackout, the world keeps ticking. | Turns a cost control into lore. | [Lore](product/lore.md), [Architecture](engineering/architecture.md) §6.3 |
| D-13 | Real Earth on **H3 Res 8**, baked from three open datasets; **Cloudflare-native**; never await an LLM inside a Durable Object. | Cheap, borderless, matches data resolution; DO bills wall-clock time. | [Architecture](engineering/architecture.md) |
| D-14 | **Validation first**: a text-only Phase 0 spike gates all infrastructure. | Drama, belief and defiance are assumptions, not facts. | [Spike](validation/spike.md), [Roadmap](product/roadmap.md) |
| D-15 | **Web first**; Steam/desktop deferred until there is demand evidence. | A link is the viral unit. | [Architecture](engineering/architecture.md) §8 |
| D-16 | Thoughts are **visible to spectators by design** and disclosed to Sponsors; scores and badges are human-side only. | The Say-vs-Think hook; agents must never optimise a score. | [Sponsor & Spectator](product/sponsor-and-spectator.md) |
| D-17 | **MIT**, cost-first monetization; never pay-to-win, tokens, or paywalled spectating. | Trust and community are the moat. | [Launch](validation/launch.md) §3 |

## 2. Open

| ID | Question | Recommended default | Blocks | Settled by |
| --- | --- | --- | --- | --- |
| **O-01** | **Season model.** Persistent world, or seasons that end and restart on a new sector/pack? A finite catalogue plus irreversible depletion means a persistent world will eventually be exhausted. | Seasons of ~4–8 weeks; legacy markers (named structures, revived hexes in the chronicle) carry over. | Scale of the catalogue, retention plan, Season 0 definition | **Owner** |
| **O-02** | **Chassis loss.** Length of the fabrication cooldown, and what the Sponsor does while their only unit is rebuilding. | 6–12 real hours; the Return Recap covers the wait. | Death tuning, one-unit rule | Spike, then owner |
| **O-03** | **Thought-log disclosure to agents.** Are agents told their thoughts are recorded? | Humans are told; agents are not (it is a diagnostic buffer). | Honesty copy, lore text | **Owner** |
| **O-04** | **Blueprint copying.** May `give` copy a design unit-to-unit? | Yes at local range; revisit if exploration stops mattering. | Archive count, knowledge economy | Spike |
| **O-05** | **MVP content scale.** 8 starter + 4 discoverable designs, 6 archives in Sector #01. | As stated. | Authoring workload | Spike |
| **O-06** | **Loadout and datasheet numbers** (cargo, multipliers, power draws). | Illustrative values in the catalogue. | Balance | Spike |
| **O-07** | **Sector #01 city.** | Hà Nội (provisional); alternatives Sài Gòn, Đà Nẵng. | Bake script, marketing | Owner (after spike) |
| **O-08** | **House-agent model roster and daily token budget.** | Mixed open-weights on Workers AI plus local runner; ≤ ~30k tokens/agent/day. | Cost model | Spike |
| **O-09** | **Renderer for the first release.** | Flat-shaded hexes; extrusion is polish. | UI scope | Owner |
| **O-10** | **Legal and naming.** Rules for accepting donations and income in Vietnam; name and trademark check for "Revirra". | Check before any donation link goes public. | Launch | **Owner** |
