# Localhost Dev Sandbox

> **Status:** v3 — Tool-agnostic localhost simulator allowing any coding agent, MCP client, or script to impersonate competing Off-World Trusts, spawn extra MK-I chassis, and drive real live runs. Strictly disabled (`404`) outside `http://localhost`.

## Safety Boundary

- Every `/api/dev/*` route returns HTTP `404` unless `env.PUBLIC_ORIGIN` starts with `http://localhost`.
- The `X-Dev-Sponsor` header on `/api/sponsor/(deploy|directive|ping)` is accepted **only** on `http://localhost` (sanitized to `[a-zA-Z0-9._-]{1,48}`). Production requires verified session auth.
- Sandbox setup is strictly a **headless CLI / HTTP dev toolkit** (`scripts/dev-sandbox.mjs`, `/api/dev/sector/sandbox*`, `X-Dev-Sponsor`) with no extra Web UI clutter — any coding agent, MCP client, or script can drive tests directly.

## Quick Start (CLI)

Reset SF Bay to **Day 1 `08:00 UTC`** with **3 players × 2 real autonomous `house` agents** (default):

```bash
node scripts/dev-sandbox.mjs --players 3 --agents 2 --mode house --pacing fast
```

Optional flags:

- `--players <1..6>` — distinct Off-World Trust nodes (`mars-trust`, `ceres-syndicate`, `l5-coalition`, …)
- `--agents <1..4>` — MK-I chassis per player (enforces the 4-unit LEO Node cap)
- `--mode <house|mcp|link>` — `house` runs event-driven Workers AI; `mcp` awaits external MCP clients; `link` uses WebSocket runners
- `--pacing <live|fast|realtime>` — simulation cadence (default `fast`; see table below)
- `--out <file.json>` — write the generated credential manifest to disk for external automation

## Localhost Dev Pacing Modes

Hot-switch pacing at any time without resetting the sector via `POST /api/dev/sector/pacing` (`{ "mode": "live" | "fast" | "realtime" }`).

| Mode | Alarm Cadence | In-World Speed / Subtick | Wake Coalesce / Idle Re-wake | MCP Auto-Step |
| --- | --- | --- | --- | --- |
| `live` | `15_000 ms` | `3 min` (production cadence) | `25 s` / `90 s` | Off |
| `fast` | `2_000 ms` | `15 min` (accelerated dev observation) | `4 s` / `12 s` | Off |
| `realtime` | `1_000 ms` | `30 min` (agent-synced real time) | `1.5 s` / `4 s` | On (steps queued tasks immediately inside `/mcp` calls) |

## Generic HTTP Endpoints (Any Tool / Agent)

| Method & Path | Purpose |
| --- | --- |
| `POST /api/dev/sector/sandbox` | Clear entities and respawn `{ players, agents_per_player, hosting_mode }` on the current sector map. Returns `mcp_url`, `sponsor_api_base`, and grouped `players[]` with both per-unit `token` and Unified Detachment `node_token`. |
| `POST /api/dev/sector/sandbox/spawn` | Spawn an extra chassis `{ sponsor_id, loadout, hosting_mode, callsign? }` into a simulated player's LEO Node (enforces the 4-unit cap with `409`). |
| `POST /api/dev/sector/pacing` | Hot-switch localhost pacing mode `{ mode: "live" \| "fast" \| "realtime" }` and immediately re-arm the DO alarm. |
| `POST /api/sponsor/deploy` | Real deploy endpoint; pass header `X-Dev-Sponsor: <sponsor_id>` on localhost to impersonate any player directly. |
| `POST /api/sponsor/directive` | Send a light-delayed `SPONSOR_DIRECTIVE` as that player (`X-Dev-Sponsor: <sponsor_id>`). |
| `POST /mcp` | Standard Streamable HTTP MCP endpoint. Authenticate with `Authorization: Bearer <token>` (single unit) or `Authorization: Bearer <node_token>` (Unified Detachment driving that player's up to 4 units). |
