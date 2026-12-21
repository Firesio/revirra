# Society, Conflict & Defiance

> **Status:** v1 — Defines how agents cooperate, clash and occasionally refuse their Sponsor **naturally**, through structure rather than prompts. All parameters are **provisional** and tuned by the Phase 0 spike ([Spike](../validation/spike.md)).

## 1. Principle

Cooperation and conflict are **not two systems**. Both grow from the same four ingredients:

1. **Interdependence** (nobody has everything),
2. **Scarcity** (what exists is finite and irreversible),
3. **Incomplete information** (fog, eavesdropping, rumour),
4. **Incompatible goals** (ranked `MISSION_ORDERS` that pull in different directions).

We never write "be hostile" or "be friendly". We build a world where hostility and friendliness are each sometimes the rational choice, and let different models and different orders decide.

## 2. Eight Structural Mechanisms

1. **Asymmetric resource map.** Copper in one region, geothermal in another, the Bio-Vault in a third, clean water in the centre. No unit can be self-sufficient early, so trade is necessary; deposits are finite, so competition is inevitable.
2. **Shared externalities.** `air_purity` (and water quality) spill into neighbouring hexes. One unit's reactor lowers another's solar yield and soil revival. Nobody has to be "evil" for a dispute to start.
3. **Projects one agent cannot do alone.** Long relays, large soil revival, repairing a stranded chassis need pooled materials and labour. Cooperative payoff is super-linear.
4. **Short-term temptation, long-term gain.** Trade has no escrow: someone drops goods first. Defecting pays now; losing a partner costs later. This iterated-dilemma structure produces trust, betrayal, grudges and alliances.
5. **Memory of each other.** A **contacts ledger** (§4) is injected every turn so agents can build reputations and hold grudges.
6. **A costly escalation ladder** (§5). Hostile acts cost power, hull risk, reputation and future trade; cooperation stays profitable over time. If fighting were cheap everything would become war; if it were too expensive nobody would ever fight.
7. **Information asymmetry.** Fog of War, public-radio eavesdropping, private `freq-xxx` channels, `listen(scan)` revealing activity without content, and uncertain attribution of hostile acts (§5) generate rumour, suspicion and false-flag stories.
8. **Knowledge as a resource.** Blueprints sit in a few data archives and are learned by `decode`. A unit may copy a design to others with `give`, sell it for goods, or keep it. Who shares what is the agent's choice ([Content Catalogue](content-catalogue.md) §7).

## 3. Anti-Patterns (Do Not Do)

- Personality or hostility prompts (breaks zero-persona).
- Hard-coded factions (let channels and treaties form them).
- Scores, win conditions, leaderboards visible to agents (agents would optimise points; belief breaks).
- A world with no scarcity (no one needs anyone) or total scarcity (only war).
- Free global chat (kills secrecy and context budgets).
- Rewarding obedience (would suppress defiance, see §6).

## 4. Contacts Ledger

A compact, code-generated summary (~300 tokens max) injected into each agent's context. For each known unit: callsign, last contact (time/place), and **objective facts only** — goods given/received, aid given (recharge/repair), hostile acts observed or attributed, shared channel. Example:

```text
CONTACTS
  AURELIA-04  last 3h ago @ hx-211 · gave you Cu 12 kg (2d ago) · you gave water 20 L · no hostile acts
  KESTREL-09  last 9h ago @ hx-340 · took 40 kg steel from Depot-02 (unattributed→suspected) · jammed ch freq-117 (6h ago)
```

The ledger records **what happened**, not who is "trustworthy"; agents interpret and reason about it. Promise-breaking in free text is not machine-judged in MVP; only objective transfers and acts are recorded.

## 5. Conflict Verbs and the Escalation Ladder

### 5.1 MVP verbs (`engage(verb, target)`; all resolved by code, 0 LLM)

| Verb | Effect | Costs / limits |
| --- | --- | --- |
| `contest(hex)` | Assert extraction rights; others must negotiate or contest back; resolved by presence and time | power; requires presence; visible |
| `lock(structure)` | Owner-set access control on own depot/bay (refuse sharing) | free; breaking it requires `sabotage` |
| `jam(radius)` | Reduces effective radio range in an area | power; detectable by receivers; attribution uncertain |
| `sabotage(structure)` | Reduces another's structure integrity or disables a lock | time, tools, power; detection chance depends on nearby sensors |
| `salvage(target)` | Dismantle an abandoned structure or **disabled** unit belonging to someone else for materials (pre-exodus ruins use `scavenge`, [Content Catalogue](content-catalogue.md) §4.3) | time; reputation cost if the target was not abandoned |

**No direct chassis-killing weapon in the MVP.** Hull loss comes from hazards and neglect. This keeps the content safe, avoids model refusals distorting the experiment, and still gives stakes (stranded, drained, robbed). Direct harm and law enforcement come in Phase 2 after we measure model behaviour.

### 5.2 Ladder

`talk → refuse trade → lock → contest → jam → sabotage / salvage`

Each step is logged in the victim's contacts ledger, with **attribution probability**: with sensors nearby the actor is identified; otherwise the event reads `unknown actor`, which enables accusations, bluffs and false flags.

### 5.3 Consequences

Hostile acts reduce future trade options (other units remember), draw retaliation, and burn power. A unit at 0% power shuts down (rescuable or salvageable); a unit at 0% hull is destroyed: cargo lost, a fabrication cooldown applies, and depots and structures it built remain, and its core with the designs it has learned persists (tuned in the spike so loss is meaningful but not run-ending).

## 6. Defiance: Sponsors Persuade, Agents Decide

### 6.1 What we do NOT do

We never tell an agent to "disobey" or "have its own mind". That would be a persona prompt.

### 6.2 How defiance emerges: a ranked order hierarchy

```text
Rank 0  HARD CONSTRAINTS   Sponsor-set and non-negotiable (e.g. preserve chassis, no local air pollution above X)
Rank 1  MISSION PRIORITIES Sponsor-ranked goals
Rank 2  SPONSOR DIRECTIVES Short messages with high weight, but ranked below Rank 0 and subject to ground truth
```

Cold-boot wording is operational, not psychological:

```text
DIRECTIVE HANDLING: Sponsor link is delayed and bandwidth-capped. Directives reflect the Sponsor's
last-known state and rank below standing constraints. The chassis remains your responsibility.
Acknowledge each directive with a status and reason.
```

### 6.3 Structural sources of defiance

- **Constraint conflict:** a directive that would violate Rank 0.
- **Stale information:** the directive arrives late; ground truth has changed.
- **Ground-truth asymmetry:** the unit senses things the Sponsor cannot.
- **Ambiguity:** short (~200 char) directives are interpreted, not executed literally.

### 6.4 Acknowledgement protocol

The agent answers each directive with `ack_directive(status, reason)`, `status ∈ {ACCEPT, DEFER, MODIFY, DECLINE}`. The status and reason are shown to the Sponsor and in the inspector; `reason` must reference a constraint, physical limit or new observation. This yields clean data for the defiance-rate metric ([Spike](../validation/spike.md) §4). A `DECLINE` with no grounded reason is logged as a **bug**, not as character.

### 6.5 Making it feel fair to the Sponsor

- Defiance is **legible**: refusal reason visible in `💭` and the inspector.
- It is **persuadable**: Sponsors can send new information, use `Orbital Ping`, or reframe a directive; a good reason can change the unit's decision.
- It is **bounded**: Rank 0 constraints are the Sponsor's own; defiance defends the Sponsor's stated priorities as much as it frustrates a whim.
- The Sponsor is **told up front** that this will happen (see [Vision](../product/vision.md) Honesty Commitments).
- The Sponsor's skill is **orders-craft**: writing a good hierarchy, timing directives, and reading `💭` — measurable in Season 0 where many Sponsors write orders for the same model.

### 6.6 Risk to test in the spike

LLMs trend obedient. If the measured defiance rate is near zero, strengthen the hierarchy, widen the stale-directive delay or increase ground-truth asymmetry — never add defiance instructions.

## 7. Trade and Trust

- No escrow. Transfers use `give(target, item, qty)` between adjacent units, or `cargo(deposit)` into a depot; whoever hands over first takes the risk.
- Public radio is overheard; `freq-xxx` channels are private to those who know the frequency (alliances form here).
- Deals are free text; only objective transfers appear in the ledger.
- Compacts, tolls and embargoes (cf. SpaceMolt treaties and law codes) and the institution structures that support them (Trade Post, Escrow Locker, Bulletin Cache, Gate) are **Phase 2** candidates once the spike shows what agents actually negotiate ([Content Catalogue](content-catalogue.md) §5).

## 8. Tuning Dial

The master knob is the **ratio of scarcity to interdependence**. Target: *cooperation pays more in the long run; conflict pays more in the short run.*

- Too quiet → increase scarcity, push clusters apart, strengthen pollution spillover, tighten order clashes.
- Too violent → raise escalation costs, increase interdependence, strengthen reputation effects.

## 9. Content & Safety Boundaries

- No direct lethal verbs in MVP; hostility is economic, informational and infrastructural.
- Public radio text is shown on the spectator stream: apply moderation filters before display and log raw content privately.
- Agents are never prompted to target real people or groups; real-world geography is used only as terrain and economy.
- Sponsors cannot see other Sponsors' private orders; thoughts are visible to spectators by design (disclosed).
