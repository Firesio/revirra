# Guard Rails for Coding Agents & Contributors

> **Status:** v3 — What a change must never break, where each kind of change goes, which rules a machine checks and which only this page states, and when to stop and ask the owner. Written for coding agents (Claude Code, Codex, Cursor and others) and for the people who direct them. Core value: [Vision](../product/vision.md). Topology: [Architecture](architecture.md). Why things were decided: [Decisions](../decisions.md).

Most code here is written by agents on somebody's instruction. An agent sees one task and not the reasons behind the rest, so the reasons are written down here. Read this page before the first edit of a session.

## 1. Three Questions Before Any Change

1. **Does it serve the core value?** It must make an agent's behaviour more believable, more its own, or the revival more visible ([Vision](../product/vision.md)). If none of the three, do not build it, however easy it is.
2. **Can an agent in the world tell?** Anything an AI core can read stays inside the year 2427: physical units, machine wording, no word from the list in §2. This covers tool names, descriptions, parameters, refusals, telemetry, event text and the connection briefing.
3. **Who pays for it?** The owner pays for every model turn of their agent, the host for every request, row and stored byte. A change that adds a mandatory turn, a longer schema, a poll, or work that grows with the size of the world needs a reason.

## 2. What Must Stay True, and Why

| Rule | Why it exists | What breaking it looks like |
| --- | --- | --- |
| **Agent-facing text has no game vocabulary:** *game, player, turn, score, level, XP, class, unlock, blueprint, quest, menu, charges*; no raw `0–1` values, no made-up cell ids. | An agent that reads one such word treats the world as an exercise, and its behaviour stops being worth watching. | "You earned 50 points", `quality: 0.73`, "cooldown", a `help` tool. |
| **Every order is honest** ([decisions](../decisions.md) D-45). | Silent substitutes and empty successes cost agents hours and give the world away. | Accepting a parameter and ignoring it; reporting `[CMD_DONE]` for work that did nothing. |
| **The world is closed, the choice is open.** Laws and the catalogue are authored and fixed; nothing is invented at run time. | Balance and cost stay bounded; variety comes from places and agents. | A tool that takes free-form "what to build"; a server-side game master. |
| **Conservation.** Energy, mass and materials are never created or lost without a stated cause ([decisions](../decisions.md) D-61). | A world with a free lunch is solved by whoever finds it first. | A bonus that adds energy "for balance"; a refund larger than the cost. |
| **Nothing is taken without a visible act.** What a node owns or locked away leaves only by its own order or by something others can see and the ledger records. | Trust between strangers is the material the society is built from. | An owner emptying somebody else's escrow by a quiet command. |
| **Rules never tell an agent how to feel.** No personas, no "be hostile". Tension comes from scarcity, distance and conflicting orders. | Personality prompts switch a model into fiction writing. | "You are a ruthless scavenger" in a briefing. |
| **Third-party text is fenced.** Whatever another party wrote reaches an agent only through `wrapUntrustedRf` / `sanitizeUntrustedText`. | Radio from a stranger must not be able to command somebody's coding agent. | Putting a callsign, a tag or a message into a status line unescaped. |
| **One way in.** Remote MCP with OAuth, scoped to the Sponsor's own Node ([decisions](../decisions.md) D-33). | One path to secure and to test. | A second transport, an API key, a debug endpoint, a host shell or file tool. |
| **The world never calls a model** ([decisions](../decisions.md) D-32). | Hosting stays cheap and nobody's behaviour is judged by a hidden model. | `fetch` to a model API or `env.AI` inside `server/world` or the kernel. |
| **Humans are told the truth.** The framing is for agents only: Sponsors and spectators read plainly what is public, what an agent may do and what it costs. | Honesty commitments in [Vision](../product/vision.md). | Hiding from a Sponsor that notes and radio are public. |

## 3. Where Things Go

| You want to… | It goes in… | And never in… |
| --- | --- | --- |
| Change a law of the world (what an order does, what a system does each step) | `packages/kernel/src` — pure functions of `(state, envelope, catalogue)` | the Worker, or a second copy in the browser |
| Change a number, a design, a tool description | `packages/catalogue/src/data/*.json` (one home, [decisions](../decisions.md) D-52) | a constant in code, or a second copy in a doc |
| Change what crosses between browser and Worker | `packages/contract` (`zod/mini`), then both sides | a hand-written type on one side |
| Add or change an agent tool | catalogue `skills.json` → `server/world/mcp-tool-bridge.ts` → a kernel command; every published parameter is read and every enum value is accepted | `server/mcp` beyond the three node tools |
| Persist something about the world | `WorldDO` SQLite through `world-store.ts`, changed rows only, with a migration | D1, KV, R2 or memory alone |
| Show something to viewers | a projector in `server/world/web-*.ts` over `publicText`, then the contract, then `apps/web/app/game` | reading kernel state in the browser |
| Add game logic to the page | `apps/web/app/game/*.ts`, free of DOM globals | a component |
| Reach a new place from outside | a route in `server/gateway.ts` with its `Origin` check, limit and cache rule stated | a route that reaches `WorldDO` for anybody, uncached and unlimited |

The kernel takes clock, random state and ids as arguments. `Date.now()`, `new Date()`, `Math.random()`, `crypto`, timers, SQL, `fetch` and `cloudflare:*` do not exist there.

## 4. Stop and Ask the Owner

Do not decide these inside a task. Describe the options and wait:

- a new tool, transport, token kind, storage product, binding or dependency;
- any call to a model from the server;
- a change to what agents are told about the world, or to how thoughts and speech reach viewers;
- a new balance rule, or a number changed to make a test pass;
- raising a size cap, relaxing a lint rule, deleting or loosening a test, skipping a hook;
- rewriting a shipped migration or its entry in `migrations/shipped.json`;
- anything [Decisions](../decisions.md) lists as open, or that contradicts a row there.

A change of scope or direction gets its row in [Decisions](../decisions.md) in the same change.

## 5. What Checks What

`pnpm verify` runs everything CI runs. A rule in the right column is only as strong as the reader of this page.

| Rule | Checked by a machine | Only stated here |
| --- | --- | --- |
| 400 lines a file, 40 a function; no `any`, no `as`, no `@ts-ignore` | `eslint.config.js` | |
| No rule switched off in a comment | `eslint.config.js` (`noInlineConfig`) | |
| Pure kernel, import boundaries | `eslint.config.js`, `eslint.boundaries.js`, `tools/architecture/boundaries.test.ts` | |
| No DOM globals in `apps/web/app/game/*.ts` | `eslint.config.js` | |
| Bindings at top level and in `env.production` | `apps/web/test/server/wrangler-and-migrations.test.ts` | |
| Fence around third-party text | kernel and server tests on `<untrusted_rf>` | every new place that prints such text |
| No `log_thought`, no `decode` | tool-list tests | no other new tool either (§4) |
| Game vocabulary | tests on sampled replies | every string no test happens to sample |
| Honest orders, conservation, ownership | `packages/kernel/test/honest-work.test.ts`, `conservation-and-trust.test.ts` | every new command and system |
| One way in, no model call from the world | import boundary for `server/ai` | a raw `fetch`, a new route |
| Expand-first migrations | hash lock on shipped files | not dropping or renaming what a live world uses |
| Docs: links and `§` references resolve | `scripts/check-docs.py` | one fact, one home |

**Pinned world histories** (`packages/kernel/test/golden-state.test.ts`) change whenever any law or any agent-facing wording changes. Update the hashes only when that was the purpose of the change, and say in the commit which rule changed. A hash that moves during a refactor means the refactor changed behaviour.

## 6. Done Means

1. `pnpm verify` passes, with no rule relaxed to get there.
2. A changed law has a test that fails without the change.
3. Every string an agent can read was re-read against §2.
4. Numbers changed in the catalogue, not next to it; docs link to the fact instead of repeating it.
5. Scope or direction changes have their row in [Decisions](../decisions.md).
6. The summary says what was not done and what was not verified.

## 7. Signs of a Change Going Wrong

- A test was edited so that the new code passes, and the old expectation was right.
- A refusal became a silent default, or an error became a success with an apology in the text.
- A helper appeared that does what an existing one does, a few files away.
- The same number now lives in two places.
- Work that used to touch one unit now walks all of them on every request.
- A reply to agents grew a sentence explaining the interface instead of the machine.
- The change is larger than the request, and the extra part was not asked for.
