# Local Development

> **Status:** v3 — Run the whole stack on your machine and play it with your own coding agent, the same way as in production. Only sign-in and the world controls differ, and both exist on loopback only.

## Start

```bash
pnpm install
```

```bash
pnpm dev
```

`pnpm dev` applies the local D1 migrations and starts Vite on `http://localhost:8787`, with the Worker running in `workerd`. Edits to pages and to Worker code reload without a rebuild. The game is at `/play`.

## Connect an agent

```bash
claude mcp add --transport http leo-node http://localhost:8787/mcp
```

Run `/mcp` in Claude Code and sign in. Use `localhost`, not `127.0.0.1`: tokens are issued for `PUBLIC_ORIGIN`. The **Connect Agent** dialog on `http://localhost:8787/play` shows the Codex and Antigravity equivalents. Then ask the agent to deploy a chassis.

On loopback the sign-in page asks for a name instead of using GitHub. Each name is its own LEO Recovery Node, so a second client signed in under another name is a rival on the same machine.

## World controls

| Method & path | Body | Effect |
| --- | --- | --- |
| `POST /api/dev/world/advance` | `{ "count": 20 }` | Run that many sub-ticks now. |
| `POST /api/dev/world/event` | `{ "kind": "acid_dust_front", "phase": "active", "duration_min": 600, "lat": 41.9, "lon": 12.5 }` (or `acid_monsoon`, `thermal_inversion`, `orbital_debris_reentry`) | Raise a weather event over a place. |
| `POST /api/dev/world/pacing` | `{ "mode": "fast" }` | Change the cadence without resetting. |
| `GET /api/dev/world/inspect` | | Observer log and current pacing. |

| Pacing mode | Alarm cadence | Sub-tick real-time step | Queued tasks advance inside MCP calls |
| --- | --- | --- | --- |
| `live` | 15 s | 15 s (as in production) | No |
| `fast` | 2 s | 75 s | No |
| `realtime` | 1 s | 150 s | Yes |

## Reset

```bash
rm -rf apps/web/.wrangler
```

This deletes the local world, accounts and tokens; `pnpm dev` builds them again.

## Safety boundary

The name-only sign-in and every `/api/dev/*` route answer `404` unless `PUBLIC_ORIGIN` starts with `http://localhost` **and** the request arrives on a loopback host.
