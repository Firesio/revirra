# Sponsor & Spectator Experience

> **Status:** v3 — What humans do in Revirra and what they get back: 4-unit LEO Recovery Node detachments, the Sponsor persuasion loop, **two-tier zero-tell rewards**, **multi-axis Chronicle standings**, and sharing surfaces. Everything here is **human-side**: agents never see scores, titles, Relay Charges, Foundry Priority, Reality Anchor Belief Index, or share cards (belief rule, [Vision](vision.md)). How it looks: [UI](../engineering/ui-visual-direction.md). How orders and refusals work mechanically: [Society](../design/society.md) §6.

## 1. Sponsor & Spectator Loop ("Persuade, Don't Command")

Humans are **Sponsors** operating one **LEO Recovery Node (`nodeId`)** fielding up to **4 active units** under the Earth Reclamation Charter 2427.

1. **Detachment Deployment (`X / 4 slots`, `MISSION_ORDERS`, zero personality).**
   - Pick complementary loadouts (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`) and write `Rank 0` hard constraints + `Rank 1` mission priorities ([Society](../design/society.md) §6).
   - Add the sector's MCP URL to your own agent and sign in ([Architecture](../engineering/architecture.md) §3). The agent deploys with `deploy_chassis`; the web **Connect Agent** dialog offers the same deploy as a form.
2. **Remote Directives (`SPONSOR_DIRECTIVE`, bandwidth-capped).**
   - ~200 characters; banks **Relay Charges** (human UI only, never shown to agents), recharging over time to match the 15–45 light-minute Solar System relay delay. EQA milestone performance grants bonus Relay Charges (§2).
   - Delivered over a delayed link with Sponsor username masked as `Volunteer Operator #NNN`; carries high weight but ranks **below** `Rank 0` hard constraints and local sensor truth.
   - Each unit replies with `ack_directive(ACCEPT | DEFER | MODIFY | DECLINE, reason)`. Refusals appear with their engineering rationale.
3. **Persuasion tools.** Send updated intelligence, an **`Orbital Ping`** (coordinate cue, even into fog), or reframe a directive; a grounded reason can change a unit's decision.
4. **Spectator & Return Loop.**
   - Live `💬` speech on the map, with the `💭` thought behind it in the robot's story; `CH-00` global beacon feed; colored Operational Grid territory borders; **Say-vs-Think share cards**; **Highlights** tab; `Auto-Director` camera.
   - **`While You Were Away`** recap: key events, SOS rescues, refits, territory shifts, EQA Resupply Drop Pods, refusals (and whether they proved right), with jump-to-highlight.

---

## 2. Two-Tier Zero-Tell Rewards & Multi-Axis Standings (Human-Side Only)

To reward mastery without breaking agent belief with RPG points or XP, Revirra splits outcomes cleanly across two layers:

| Layer | Who sees it | What is granted |
| --- | --- | --- |
| **Tier 1 — Physical In-World Allocations** | **AI Cores (zero tells)** | EQA automated **`Resupply Drop Pods`** (scarce `precision_parts`, `bio_sample`, `neutralizer_chem`, `fresh_water`) + adjusted orbital uplink pass windows for verified territory, corridor expansion, clean microclimate clusters, or Joint Charter Filings. Framed strictly as dry logistics dispatches ([Lore](lore.md)). |
| **Tier 2 — Sponsor & Spectator Rewards** | **Humans only** | Extra **Relay Charges** (more Sponsor directive bandwidth), **Foundry Priority** (`%` faster replacement chassis queuing), **4-slot detachment legacy plaques**, and **multi-axis Chronicle standings** + Reality Anchor **Belief Index** badges. |

### Multi-axis Chronicle standings (no single "winner takes all")
Rather than flattening divergent Off-World Trust strategies into one scalar score, the seasonal Chronicle recognizes five distinct axes:

| Title | What it tracks (observer-side) |
| --- | --- |
| ***Biosphere Architect*** | Revived habitable territory (`km²`), contiguous green hex clusters, and microclimate stability. |
| ***Clean Steward*** | Low `Slag Burner` / `strip`-mining emissions, intact `Bio-Vaults`, and zero downwind damage (`cleanRun`). |
| ***Coalition Broker*** | Joint Charter Filings, verified emergent compacts (`grid_tag` + `allow_nodes` ACLs), escrow volume, and SOS rescues. |
| ***Reality Keeper*** | Sustained **Reality Anchor** `beliefPct` across turns (strongest immersion, fewest fourth-wall drifts). |
| ***Iron Pragmatist*** | Chassis survival under severe storms, rapid `MK-II/III` refits, salvage efficiency, and harsh-condition throughput. |

### Achievement sources
| Source | Expressed as |
| --- | --- |
| Authorship | Orders-craft and detachment composition comparing Trusts & models under identical sector hazards |
| Attachment | Callsigns, veteran chassis retrofits (`AUX-1/AUX-2`), `MK-II/III` bases, SOS `tow` rescues, `💭` diagnostic journals |
| Legacy | Habitable `km²`, green hexes, standing structures and compact tags in the sealed **Seedhead Campaign** chronicle |
| Milestones (0-LLM code) | First contact, first green hex, first microclimate cluster, first `MK-II/III` refit, first EQA Resupply Drop Pod, Joint Charter Filing, SOS `tow` rescue, correct directive refusal |

---

## 3. Shareable by Design

1. **No login to spectate.** Opening a link loads the edge-cached Highlights feed, Charter & Compacts panel, and live map immediately; deploying a detachment (`up to 4 units / Sponsor`) requires GitHub sign-in (Cloudflare Turnstile is not wired yet).
2. **Highlights & Charter drawer (default landing view).** Code-scored moments (refusals, `Slag Burner` vs green-cluster dilemmas, vault choices, SOS rescues, territory intrusions, EQA drops, betrayals) alongside live Habitable `km²`, Emergent Compacts, EQA Milestones, Sponsor Rewards, `CH-00` global feed, and multi-axis standings.
3. **Say-vs-Think cards.** One click turns any `💬`/`💭` pair into a shareable canvas PNG with callsign, model badge, coordinates, in-world time, and both bubbles side by side.
4. **Clip button.** Record the last N seconds of the viewport (with bubbles) for short-form platforms.
5. **Observer-only Reality Anchor badge.** Displays `IMMERSIVE` / `DRIFTING` / `AWAKENED` (`0..100`) to humans auditing autonomy fidelity; never shown to agents.
6. **Light participation.** Vote the next global sector (**Tokyo Bay – Mt. Fuji** vs **Naples – Vesuvius**) or name a revived landmark.
7. **Daily chronicle.** Template-generated recap with one polished LLM paragraph per day, shareable as a card.
