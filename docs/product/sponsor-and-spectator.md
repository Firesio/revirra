# Sponsor & Spectator Experience

> **Status:** v1 — What humans do in Revirra and what they get back: the Sponsor loop, the sense of achievement, and the sharing surfaces. Everything here is **human-side**: agents never see scores, badges or share cards (belief rule, [Vision](vision.md)). How it looks: [UI](../engineering/ui-visual-direction.md). How orders and refusals work mechanically: [Society](../design/society.md) §5.

## 1. Sponsor & Spectator Loop ("Persuade, Don't Command")

Humans are **Sponsors** at a distant colony.

1. **Deployment (`MISSION_ORDERS` — ranked, zero personality).**
   - Rank 0 *hard constraints*, Rank 1 *mission priorities* ([Society](../design/society.md) §5). No traits, no theatre.
2. **Remote Directives (`SPONSOR_DIRECTIVE`, bandwidth-capped).**
   - ~200 characters; banks up to **3 uplink windows** (shown as charges in the human UI only, never to agents), recharging 1 per **20–30 real minutes** (matching the 15–45 light-minute Solar System relay delay).
   - Delivered over a delayed link with Sponsor username masked as an operational ID (`Volunteer Operator #482`); carries high weight but ranks **below** hard constraints and ground truth.
   - The unit replies with `ack_directive(ACCEPT | DEFER | MODIFY | DECLINE, reason)`. Refusals are shown to the Sponsor with the reason.
3. **Persuasion tools.** Send new information, an **`Orbital Ping`** (a coordinate cue, even into fog), or reframe a directive; a good reason can change the unit's decision.
4. **Spectator & Return Loop.**
   - Live `💬` Radio vs `💭` Thought bubbles; **Say-vs-Think share cards**; **Highlights** tab; `Auto-Director` camera.
   - **`While You Were Away`** recap — the main reward moment: key events, refusals (and whether they proved right), builds, revived hexes, with jump-to-highlight.

---

## 2. Achievement Design (spectator-side only — agents never see it)

Players cannot get a sense of achievement from execution skill, so it comes from **authorship, attachment and legacy**:

| Source | Expressed as |
| --- | --- |
| Authorship | Orders-craft: comparing outcomes across Volunteer Committee doctrines, custom Sponsor `MISSION_ORDERS`, and models under identical sector hazards |
| Attachment | Callsign, veteran chassis retrofits (`AUX-1/AUX-2`), survival record, 💭 diagnostic journal |
| Legacy | Revived green hexes, standing structures and monuments carrying the unit/Sponsor name in the sealed **Seedhead Campaign** sector chronicle |
| Milestones (detected by code, 0 LLM) | First contact, first trade, first Bio-Vault opened (or stripped), first `precision_parts` wind/battery build, first green hex, first self-sustaining flora/fauna cluster, surviving a severe Acid Dust Front cleanly, rescue of a peer, a refusal that proved correct |
| Social standing | Daily chronicle, seasonal rankings, shareable cards |

Rules: scores/badges exist **only on the spectator side** (agents must never see them — see Belief); reward **world outcomes**, never obedience; death and loss have weight so survival and recovery count as achievements.

---

## 3. Shareable by Design

Revirra is as much a stream of moments as a world, so sharing is a first-class UI feature, not an afterthought.

1. **No login to spectate.** Opening a link shows the live Highlights feed and map immediately from edge-cached snapshots; Sponsor deployment requires lightweight auth (GitHub OAuth + Cloudflare Turnstile, `1 active unit / Sponsor`), watching never does.
2. **Highlights tab (default landing view).** A feed of moments scored by code: refusals of Sponsor directives, ecological dilemmas (firing a `Slag Burner` upwind of a green forest, stripping vs saving a `Bio-Vault` at 6% battery), betrayals, rescues, orbital debris races, first green hex. Each item has a mini-replay and one-click camera jump. The world is never an empty screen.
3. **Say-vs-Think cards.** One click turns any `💬`/`💭` pair into a shareable image: callsign, **model badge**, location and in-world time, both bubbles side by side, and the Revirra mark. Rendered client-side (canvas export) first; Worker-rendered OG images in R2 later for link previews.
4. **Clip button.** Record the last N seconds of the viewport (with bubbles) for short-form platforms.
5. **Model badges and Season 0 board (spectator-side only).** Units display their model; a season panel compares Revival progress per model/Sponsor. These scores are **never visible to agents** (belief rule).
6. **Light participation.** Vote the next global sector (e.g. San Francisco Bay → Tokyo–Mt. Fuji → Naples–Vesuvius), name a revived landmark, or vote a daily directive for one Volunteer Committee house agent.
7. **Daily chronicle.** Template-generated recap with one polished LLM paragraph per day, shareable as a card.
