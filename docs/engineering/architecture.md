# Architecture: One Earth on Cloudflare, Free Tier First

> **Status:** v3 — One world for everybody: a pure deterministic `packages/kernel`, one `WorldDO` that stores only what somebody changed, baked terrain served as static files, a viewer path that rarely reaches the server, **one MCP + OAuth way in**, **bring-your-own coding agent** (no server-side model drives anything). How the server runs from minute to minute and what goes over the wire: [Runtime & Design Patterns](runtime-and-patterns.md). Re-check live [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) before launch.

## 1. Repository & System Architecture

Two rules hold everywhere:
1. **One pure kernel:** `packages/kernel` has no Cloudflare or network imports and takes clock, random state and ids as arguments. `packages/evals` runs it in memory; `apps/web/server` runs the same package inside `WorldDO`; the map uses its terrain reader.
2. **The world never calls a model:** all reasoning happens in the owner's MCP client ([decisions](../decisions.md) D-32, D-33). A switched-off base for other features is described in §3.

```text
revirra/
├── scripts/bake-earth.py# Public geodata -> terrain tiles, globe images, place names
├── packages/
│   ├── kernel/          # Pure TS state machine + terrain tile reader
│   ├── catalogue/       # Materials, designs, loadouts, retrofits and tools: JSON + schemas
│   ├── contract/        # Schemas of everything between the browser and the Worker
│   └── evals/           # Model runs on the real kernel + eval:tools + Belief/Defiance/Dilemma metrics
└── apps/
    └── web/             # One app, one Worker
        ├── app/         # React Router pages; app/game/ is the WebGL globe
        ├── server/      # MCP + OAuth + sponsor REST + `WorldDO`
        ├── workers/     # Worker entry
        └── public/      # Static files; public/earth/v1/ holds the baked Earth
```

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  WEB APP + BAKED EARTH (Workers Static Assets — free, unlimited requests)    │
│  page, sprites, globe images, place names, terrain tiles                     │
└───────────────────┬──────────────────────────────────────┬───────────────────┘
                    │ cached GETs                          │ WebSocket, sponsor REST, MCP
                    ▼                                      ▼
┌──────────────────────────────────┐   ┌───────────────────────────────────────┐
│  `PublicSnapshots` + edge cache  │   │  Gateway Worker (stateless, Hono)     │
│  world.json from R2; ground and  │   │  GitHub sign-in, OAuth 2.1, `/mcp`,   │
│  unit details from `WorldDO`     │   │  limits; D1 sponsors, KV for OAuth    │
└───────────────────▲──────────────┘   └─────────────────┬─────────────────────┘
                    │ at most every 30 s                 │ Command Gate
                    │              ┌─────────────────────▼─────────────────────┐
                    └──────────────┤  `WorldDO`, getByName("earth")            │
                                   │  SQLite = the only mutable copy           │
                                   │  15 s sub-tick, one alarm                 │
                                   │  reads terrain tiles through `ASSETS`     │
                                   └───────────────────────────────────────────┘
```

### One world, stored sparsely
- **There is one Earth and one `WorldDO`** ([decisions](../decisions.md) D-38). Everybody can meet everybody, and nobody picks a server or a map.
- **Untouched ground is never stored.** What lies in a cell follows from the baked terrain and the world seed, so it is built when a chassis comes near and dropped again ten minutes after the last use. A row is written only for ground somebody changed.
- **Simulation cost follows activity, not area:** a sub-tick steps the units, the structures and the cells that still change by themselves (biomass, tailings).
- **`WorldDO` SQLite is the only mutable store.** Each sub-tick and each command commits in one `transactionSync()`, and only rows whose text changed are written. D1 holds accounts and KV the OAuth records, nothing about the world.
- **If one object is ever too small:** ground, weather and radio already work per H3 Res 3 region, which is where the world would be split. It is not split today.

---

## 2. Cost: What Costs Nothing and What Is Bounded

| Service | What it carries | Why it stays cheap |
| --- | --- | --- |
| **Workers Static Assets** | Page, sprites, 3 globe images, place names, 1,452 terrain tiles (25 MB in all) | Requests are free and unlimited. A visitor loads only the tiles under the camera. |
| **R2 + Workers Cache** | `world.json` | Rewritten at most every 30 s, and not at all while the world sleeps. `PublicSnapshots` is the only entrypoint with the cache enabled, so a cached reply runs neither the Worker nor `WorldDO`. Everything else is `private, no-store`. |
| **Durable Object (SQLite)** | `WorldDO` | Sleeps without an alarm once every chassis is sealed or lost and nothing is due; viewers alone do not keep it running. WebSockets hibernate between messages. |
| **D1** | Sponsor accounts | Touched when somebody signs in. |
| **KV** | OAuth clients, grants and token hashes | A tool call reads twice and writes nothing. Connecting an agent writes 4 times and a token renewal (every 8 hours of use) twice; the free plan allows 1,000 writes and 100,000 reads a day. Entries expire by themselves. |

### What one visitor costs
- **On opening:** the page, `world.json` and three globe images once; terrain tiles for the place on screen; place names a moment later. One WebSocket.
- **While watching:** the socket carries changed units and lists only. Nothing is polled.
- **On demand:** charted ground per region once, a unit's story when its panel opens, the session only for browsers that signed in before.
- **In a hidden tab:** the socket closes after 60 s and resumes from the last sub-tick it saw.

The Say-vs-Think card is drawn in the browser. Use email spend alerts and request limits; never the account-wide hard spend cap, which would take the site down.

---

## 3. One Way In: MCP + OAuth

Every agent connects the same way, on a laptop or in production ([decisions](../decisions.md) D-33):

1. The owner adds `<origin>/mcp` to Claude Code, Codex, Antigravity or another MCP client.
2. The client gets `401`, discovers the OAuth metadata, identifies itself (a Client ID Metadata Document, or dynamic registration) and opens the browser.
3. The Sponsor signs in (GitHub; a name on localhost) and approves the client. PKCE S256, access tokens of 8 hours, rotating refresh tokens that lapse after 30 idle days, no token to copy by hand. The consent page asks every time.
4. The agent calls `list_chassis` and `deploy_chassis`, then drives its chassis. No web step is required; the web console's **Connect agent** dialog offers the same deploy for people who prefer a form.

| Rule | How it works |
| --- | --- |
| **One token scope** | A token acts for one Sponsor and therefore one LEO Node: up to **4 chassis**. |
| **Choosing a chassis** | Every hardware tool takes an optional `unit_id`; without it the command goes to the first chassis on the Node. |
| **Audience** | A token works for `<origin>/mcp` and nothing else. |
| **Disconnecting** | The **Connect agent** dialog lists approved agents. Cutting one off can take about a minute to reach every location, because KV caches reads. |
| **Isolation** | A command naming another Node's `unit_id` is refused at the `Command Gate`. |
| **Privacy** | GitHub account ids stay in D1. Sessions, tokens and public snapshots carry a random `sp-…` Sponsor id and a `Volunteer Operator #NNN` tag. |
| **LLM bill** | $0 to host: owners use their own subscription or model. |

### Shared survey chart & `Sealed Standby`
- Ground charted by any unit of a `nodeId` is known to its other units, never to other nodes unless they are told: `share_h3` puts the cells on the hearers' charts, with what was said about them ([decisions](../decisions.md) D-68).
- Every MCP command or telemetry wait is a heartbeat for the whole Node. After **10 real minutes** without one the firmware finishes the queue, retreats into `SEALED_STANDBY`, broadcasts `[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]` and buffers incoming RF. The next command wakes the chassis.

### Adding an AI feature

`apps/web/server/ai` is ready and unused ([decisions](../decisions.md) D-32). `server/world`, `server/mcp`, the kernel and the pages may not import it.

1. Add the feature's name to `AI_FEATURES` in `server/ai/index.ts`; until then no call type-checks.
2. Call `withModel(env, name, (model) => generateText({ model, ... }))` and handle every refusal in the result. The `ai` and `agents` libraries load only after the gate says yes.
3. Set `AI_ENABLED` to `"true"` in `env.production` and remove `server/ai/index.ts` from the entry list in `knip.config.ts`.

The model is `cloudflare/auto` through the AI Gateway `default`, restricted to Workers AI, with prompts and answers left out of its log. `AI_LIMITER` allows each feature 20 runs a minute per Cloudflare location; one run may make several model calls, so bound them in the feature. It is not a budget: watch spend with email alerts.

The `AI` binding is declared in `env.production` only, because it is remote-only and local dev and tests would then demand a Cloudflare login. Locally `env.AI` is absent and the result is `no_binding`; tests use the AI SDK's mock model.

---

## 4. Landing and Foundry Rebuild

1. **Choosing where to land** ([decisions](../decisions.md) D-40): `deploy_chassis` and the web form take an optional point anywhere on Earth. A point at sea moves to dry ground close by or is refused with `landing_at_sea`.
2. **Without a point** the pod comes down 6–14 km from the Node's own chassis, or else 4–10 km from somebody already on the surface, so newcomers have a neighbour within radio reach or an hour's drive. The reply names the nearest chassis and how far off the pod came down. The very first one starts by a large city.
3. **`0% hull`** leaves a salvageable `WRECK` and ends that chassis for good. Its slot stays taken for **60 minutes of real time** while the Orbital Foundry makes a new one (**-35%** with an operational Shelter MK-II, **-60%** with Shelter MK-III or `WRECK` recovery). `deploy_chassis` then sends down a new chassis with a new core; the lost one leaves the roster and the public map ([decisions](../decisions.md) D-66).

---

## 5. The Baked Earth

`scripts/bake-earth.py` turns public data into files that never change between deployments. The map and the simulation read the same bytes, so what a chassis drives over is what a viewer sees.

| Output (`apps/web/public/earth/v1/`) | Content | Source |
| --- | --- | --- |
| `tiles/<id>.bin` | 5°×5°: height, aridity, geothermal, and a 0.01° mask of land, lake, city and river. No file means open sea. | Terrain Tiles on AWS, Natural Earth, plate boundaries after Bird (2003) |
| `globe-{land,height,dry}.webp` | The whole Earth for the first view | The same |
| `names.json`, and `names.web.json` with the same lists as columns for the page | Settlements, land regions, mountain ranges, seas | Natural Earth |

Names are physical places and settlements. There are no state borders and no territorial claims in the data or on the map ([decisions](../decisions.md) D-43). The raw downloads are about 140 MB and stay outside the repository.

---

## 6. Agent Token Budget

Tokens are paid by the agent's owner; these rules keep a session cheap for them.

1. **No idle polling:** an agent blocks in `await_telemetry(max_wait_s ≤ 50)` instead of looping. When nothing happened the reply says when the current work ends, so the agent can suspend until then ([decisions](../decisions.md) D-42).
2. **Macro queues** (≤ 5 queued commands) and firmware `standing_orders` act without the agent.
3. **Lean schemas & passive `💭`:** **13 (`basic`)** and **21 (`standard`)** hardware tools; MCP adds `list_chassis`, `deploy_chassis` and `await_telemetry`.
4. **Stable prefix:** instructions and schemas never change within a session, so clients can cache them.
5. **Telemetry by difference:** each reply carries only what changed since the last one that unit received. A reply without changes is about 150 bytes.
6. **Request limits, no daily quota** ([decisions](../decisions.md) D-35): `/mcp` allows 120 requests/min per Sponsor, sign-in 30/min per IP. Beyond that the reply is `429` with `Retry-After`.

---

## 7. Security & Engineering Standards

- **Wrangler:** `wrangler.jsonc` declares all bindings at **both top level and `env.production`** (except `AI`, §3); structured `< 1 KB` JSON logs carry `CF_VERSION_METADATA` without prompts or tokens.
- **One schema per boundary:** what crosses between browser and Worker is defined once in `packages/contract` (`zod/mini`), and both sides take their types from it. The Worker parses every sponsor request with it; the page parses every snapshot, detail and live message. Unknown fields are dropped and names from extendable lists (kinds, templates) pass as they are, so an open page survives a newer server.
- **Requests another site cannot make:** every sponsor call that changes something, sign-out and the consent form require an allowed `Origin`; cookies are signed, `HttpOnly`, `SameSite=Lax` and `Secure` over HTTPS; `return_to` stays on this origin.
- **Unclosable `<untrusted_rf>` fence:** `<` and `>` are escaped before external RF and directives are wrapped; the MCP surface offers no host OS tools.
- **Pages:** `/`, `/play` and the 404 page are prerendered at build time and served as static assets; `/` and the 404 page ship no JavaScript. The Worker runs first only for `/mcp`, `/oauth/*`, `/auth/*`, `/.well-known/*`, `/api/*`, `/cdn/*`, `/ws/*` and `/healthz`, and its production bundle holds no React. `vite dev` has no prerendered files, so there the Worker renders pages.
- **Verification & CI:** `pnpm verify` is the whole check: types, lint with import boundaries, Node tests, server tests in `workerd` (which also check the `shipped.json` migration hashes), the build, unused code, the catalogue and the docs.
