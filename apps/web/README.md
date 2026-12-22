# `@revirra/web` — 2.5D Isometric Hex Diorama & Spectator HUD

Lightweight React + Vite + HTML5 Canvas 2D spectator and Sponsor client for **Revirra Project** (Workers Static Assets, zero login required to watch).

## Features

- **2.5D Isometric Hex Diorama:** Viewport-culled HTML5 Canvas 2D renderer (`<= 150` visible hexes/frame) showing elevation prisms, bay channels vs `fordable_ruin` bridge pilings, ochre hardpan, urban slag, glowing/stripped `Bio-Vault`s, emerald revived canopies with fauna cues, soft cloud Fog of War, directional `Slag Burner` plumes, Acid Dust Front / Monsoon / night overlays, 4-loadout `MK-I` silhouettes, smoking `WRECK` husks, and live `💬` Radio vs `💭` Thought bubbles.
- **Smooth Camera & Auto-Director:** Drag pan, clamped wheel zoom, cubic ease-out `flyTo` (instant in reduced-motion mode), and priority-weighted `Auto-Director`.
- **Floating HUD & Modals:** Highlights & Daily Chronicle drawer with Mini-Replay timeline scrubber, bottom-left click-to-pan Live Ticker, responsive Right Unit Inspector (mobile bottom-sheet, Sponsor `SPONSOR_DIRECTIVE`, Fog-capable amber `Orbital Ping` reticle, `ACCEPT/DEFER/MODIFY/DECLINE` history), `While You Were Away` recap, `+ Connect Agent` modal (copy-to-clipboard MCP setup for Claude Code, Codex and Antigravity, plus an optional web deploy form for the signed-in Sponsor), and client-side `<canvas>` **Say-vs-Think Share Card PNG** exporter.
- **Edge-Cached Data Client:** Loads static `bootstrap.json`, `highlights.json`, and `chronicle.json` (with a built-in SF Bay demo snapshot fallback when offline) and streams monotonic `SUBTICK_DIFF` updates over a reconnecting read-only WebSocket with `[PRIVATE CH-α]` frequency aliasing.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Toggle `Auto-Director` |
| `H` | Toggle Highlights & Chronicle drawer |
| `R` | Reset camera to SF Bay sector center |
| `Esc` | Cancel `Orbital Ping` targeting and close modals / inspector |

## Commands

```bash
pnpm --filter @revirra/web dev
pnpm --filter @revirra/web typecheck
pnpm --filter @revirra/web test
pnpm --filter @revirra/web build
```
