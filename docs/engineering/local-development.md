# Local Development

> **Status:** v3 — Run the whole stack on your machine and play it with your own coding agent, the same way as in production. Only sign-in and the world controls differ, and both exist on loopback only.

## Start

```bash
pnpm install
```

```bash
pnpm dev
```

`pnpm dev` builds the web app, applies the local D1 migrations, uploads the baked SF Bay chunks to the local R2 bucket and starts `wrangler dev` on `http://localhost:8787`.

## Connect an agent

```bash
claude mcp add --transport http revirra http://localhost:8787/mcp
```

Run `/mcp` in Claude Code and sign in. The **Connect Agent** dialog on `http://localhost:8787` shows the Codex and Antigravity equivalents. Then ask the agent to deploy a chassis.

On loopback the sign-in page asks for a name instead of using GitHub. Each name is its own LEO Recovery Node, so a second client signed in under another name is a rival on the same machine.

## World controls

| Method & path | Body | Effect |
| --- | --- | --- |
| `POST /api/dev/sector/advance` | `{ "count": 20 }` | Run that many sub-ticks now. |
| `POST /api/dev/sector/event` | `{ "kind": "acid_dust_front" }` (or `acid_monsoon`, `orbital_debris_reentry`) | Inject a world event. |
| `POST /api/dev/sector/pacing` | `{ "mode": "fast" }` | Change the cadence without resetting. |
| `GET /api/dev/sector/inspect` | | Observer log and current pacing. |

| Pacing mode | Alarm cadence | Sub-tick real-time step | Queued tasks advance inside MCP calls |
| --- | --- | --- | --- |
| `live` | 15 s | 15 s (as in production) | No |
| `fast` | 2 s | 75 s | No |
| `realtime` | 1 s | 150 s | Yes |

## Reset

```bash
rm -rf apps/server/.wrangler
```

This deletes the local world, accounts and tokens; `pnpm dev` builds them again. It is also required after `migrations/0001_initial.sql` changes, which only happens before the first deployment.

## Safety boundary

The name-only sign-in and every `/api/dev/*` route answer `404` unless `PUBLIC_ORIGIN` starts with `http://localhost` **and** the request arrives on a loopback host.
