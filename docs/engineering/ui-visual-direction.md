# UI & Visual Direction

> **Status:** v3 Visual Direction — Living 2.5D Isometric Hex Diorama with **Operational Grid territory perimeters**, **allied compact links**, **`MK-I/II/III` structure tier badges & auras**, **prioritized explored-hex culling**, **MacBook trackpad / mouse / Safari pinch camera UX**, **Charter & Compacts HUD**, **4-unit Detachment Deploy modal**, and **observer-only Reality Anchor badges**. Sharing layer: [Sponsor & Spectator](../product/sponsor-and-spectator.md) §3.

## 1. Chosen Style: Living 2.5D Isometric Hex Diorama + Fog of War

Revirra renders an extruded **2.5D Isometric Hex Diorama** in React + Vite + Canvas 2D with WebP sprites, mapping H3 Res 8 cells (`~0.74 km²`) onto elevation-scaled hexagonal prisms from NOAA ETOPO 2022.

- **Instant readability:** chunky color-coded robots, rising geothermal steam, spinning wind turbines, green microclimate canopy clusters, crisp territory borders, and speech bubbles for what was just said (§2.4).
- **Zero-DOM-in-logic invariant:** pure rendering/camera/territory modules under `apps/web/src/*.ts` keep zero DOM globals (`window`, `document`, `Image`, `HTMLCanvasElement`, `navigator`); DOM bindings live strictly inside `src/components/*.tsx`, `main.tsx`, `canvas-port.ts`, `sprite-atlas.ts`, `audio-fx.ts`, and `share-card-export.tsx`.

---

## 2. Visual Anatomy of the World

### 2.1 Extruded 2.5D Terrain, Territory Perimeters & Structure Tiers
- **Elevation & Biomes:** height scales with `elevation_m`; sterile ochre sulfate hardpan, rust-orange lichens, dark soot/`strip` tailings scars, slate-grey urban ruins, collapsed bridge-piling fords (`fordable_ruin`), glowing teal `Bio-Vaults` (grey/sparking if cryo-stripped), amber `Black Box` beacons, and emerald **green hex microclimate clusters** with ambient pollinators/fireflies.
- **Operational Grid Territory (`renderer-territory.ts`, toggleable, default `true`):**
  - Subtle translucent tint over hexes owned by a `territoryNodeId`.
  - Crisp colored **perimeter edges** drawn strictly between hexes belonging to different `territoryNodeId`s (never noisy internal seams).
  - **Dashed cyan connector lines** linking allied hex clusters sharing the same `territoryGridTag` (visualizing emergent compacts organically).
- **Modular Structure Tiers (`MK-I → MK-II → MK-III` in `renderer-structures.ts`):**
  - `MK-I` renders clean base low-poly silhouettes.
  - **`MK-II`** and **`MK-III`** display crisp floating **tier badges** and **upgraded glow auras**, making refitted hubs and `Shelter & Repair Bay` Foundry accelerators readable at a glance.

### 2.2 Fog of War (Unexplored World)
Soft 2.5D mist hexes blanket unseen territory. Drop-Pod touchdowns punch fiery arcs through the cloud layer to clear a 1-ring halo; ground entry and `survey()` dissolve mist across the owning `nodeId`'s shared chart. Uncharted cells next to charted ones carry a faint `?` and nothing else: no place name, colour or relief, and the Auto-Director never flies there.

### 2.3 Expressive Robots, Bubbles & Environmental Juice
- **4 Distinct Loadout Silhouettes:** `EXTRACTOR` (yellow rotary cutter), `HAULER` (rear cargo cradle & rescue tow winch), `BUILDER` (dual arc-welder arms), `SURVEYOR` (rotating spectral radar mast), visible `AUX` retrofits, expressive visor states (`active`, `analyzing`, `alert`, `low-power`, `sealed-standby`, `sos`), and persistent smoking **`WRECK`** husks.
- **Dynamic Atmosphere:** day/night lighting, downwind `Slag Burner` plumes, Acid Dust Front amber walls, Acid Monsoon rain/flooded fords, and Orbital Debris streaks. Land that comes back to life sends out a wave of light and a note.

### 2.4 What Is Shown, Folded and Left Out
An agent produces far more text than a viewer can read, so each kind has one place and one weight ([decisions](../decisions.md) D-36). A robot has one status, resolved in `unit-status-badge.ts` and used by the map, the roster and the inspector.

| Kind | Map | Robot panel (Story) | Chronicle |
| --- | --- | --- | --- |
| **Speech** (radio) | Bubble, two lines, for about two minutes; at most 3 at once, 1 on a phone | In full, marked when private | Only with a turning point |
| **Thought** | Only over the selected robot, and only when it has not just spoken | Two dim lines, opened on press | Folded the same way |
| **Action** | Status emblem with a progress ring; words only for the selected robot | Bold line, one per moment; repeats are merged | Turning points only, as one sentence |
| **Routine work** (`listen`, `inspect`, `nvram_log`, `standing_order`, `configure`, `abort`) and refused commands | — | — | — |

Raw cell ids, structure ids, node ids and tool names never reach the screen. `viewer-text.ts` on the server writes the sentences, `display-format.ts` on the client owns item names.

### 2.5 Three Views, Three Questions
Each view answers one question and leaves the rest to the next one ([decisions](../decisions.md) D-37). What is normal stays silent; what needs attention gets an icon; only what the viewer picked, or a robot losing its grip, gets words.

| | **Earth** | **Sector** | **Ground** |
| --- | --- | --- | --- |
| **Question** | Where is something going on? | Who is where, and who needs help? | What is happening here? |
| **Robots** | A count per basin | Round pins; pins that would touch merge into one with a count, led by the robot in trouble | Sprites on the front half of the hex |
| **Structures, landmarks** | — | Icon marks on the back half of the hex, plain dots when the hex is small | Sprites; the icon mark only when faulted, under construction, a vault, selected or close up |
| **Status icon** | — | Low power, shut down, Drifting, Awakened | The same, plus running work. Idle and Standby have none |
| **Battery bar** | — | — | Selected, hovered or below 35% |
| **Names** | Basins (a phone names only the live one) | Every robot while up to 8 pins are in view (4 on a phone); beyond that only selected, hovered, Drifting and Awakened | The same rule |
| **HUD** | Planet figures; no roster, no Radio | Sector figures, roster, Radio | Same as Sector |

- **Sizes (`view-scale.ts`)** follow the hex inside fixed limits: pins 13–28 px radius, marks 4–15 px, robot sprites 52–96 px.
- **Where Sector becomes Ground** depends on how much is charted: about where all of it fills the screen, between zoom 0.62 and 1.3. A sector of seven cells therefore opens large in both views.
- **Text placement (`renderer-labels.ts`):** below its robot, else above, else one row off, else not at all; never over a robot or a mark, and never for something outside the screen.
- **Roster:** the Sponsor's own robots first, then those losing their grip. From 7 robots on the cards drop the job line and the row scrolls.
- **Nobody on the ground:** a card says so and offers **Connect agent**.

---

## 3. Smooth Trackpad/Mouse Camera UX & Prioritized Hex Culling

### 3.1 Prioritized Hex Culling (Zero Bottom-Row Truncation)
- **`cullVisibleHexes` (`renderer-geometry.ts`):** when `visible.length > maxHexes`, **first** prioritize `cell.explored` and proximity to the viewport center (`prioritizeVisibleHexes`), **then** sort the retained subset by ascending `depth` (`a.depth - b.depth`) for painter's-order extrusion. This guarantees active bottom-row bases and structures never vanish when zooming slightly out.
- **Caps:** Tactical view **`maxHexes = 900`** (outer horizon `drawOuterHorizonHexes` cap **`650`**); Regional view **`maxHexes = 2000`**.
- **Global Overview Tier *(Phase 3)*:** aggregates H3 Res 8 revival progress up to Res 5/6.

### 3.2 Native Mouse & MacBook Trackpad Camera (`camera.ts`, `DioramaCanvas.tsx`, `shortcuts.ts`)
- **`InputMode`: `"auto" | "trackpad" | "mouse"`** chosen under **Settings** in `CameraControls.tsx`:
  - `ctrlKey || metaKey` → **`zoom`** (Chrome/Firefox/Edge trackpad pinch).
  - `"trackpad"` → wheel pans; `"mouse"` → wheel zooms.
  - `"auto"` → **pan** when `|deltaX| > 0` or fine pixel scroll (`deltaMode === 0 && |deltaY| < 42 && !isInteger(deltaY / 100)`), else **zoom**.
- **Safari macOS pinch:** native `gesturestart` / `gesturechange` using relative `e.scale` ratio (strictly typed without `any` or `as` casts).
- **Damped zoom & pan inertia:** smooth `stepZoomDamp` target interpolation, decaying velocity inertia after pointer release, and soft sector camera bounds so spectators never get lost in empty fog.
- **Click-vs-drag:** total displacement from `pointerDown` (`Math.hypot(x - startX, y - startY) > 6`), cursor switches to `grabbing` during drag.
- **Quick navigation:** double-click hex/structure/unit to `flyToHex`, **`WASD` / Arrow keys** to pan, **`0` / `R`** to reset onto fleet/basecamp. The opening view and reset frame the fleet and its charted ground.

---

## 4. Minimal Floating HUD & Charter / Compacts Chrome

Two columns hold everything, so panels never overlap: world state, Chronicle and Radio on the left; actions, inspector and camera on the right. The roster sits top centre, and at the bottom below 1240 px, where Radio starts folded. Below 900 px panels open as a bottom sheet, and the figures show icons until pressed. A phone on its side (500 px high or less) gets one row on top, one at the bottom and panels on the right.

1. **World state (left):** scale switch (Earth / SF Bay / Ground), day, hour, part of day and weather, then power, vaults, living cells and Belief. **Actions (right):** Chronicle and **Connect agent**. **Camera (bottom right):** zoom, back to fleet, Auto-Director, Settings (text size, scrolling, bubbles, territory, sound, reduced motion).
2. **Charter & Compacts Drawer (`HighlightsDrawer.tsx`):**
   - Scored **Highlights** feed (default landing view, zero login, edge-cached).
   - Compact **Charter & Compacts** panel: **Habitable Territory (`km²`)**, **Emergent Compacts** (`gridTag`, member nodes, `km²`, green hexes), **EQA Resupply Milestones**, the signed-in Sponsor's **Node Rewards** (`Relay Charges`, `Foundry Priority`, chassis `/ 4`), **`CH-00` Global Beacon feed**, and **multi-axis Chronicle standings** (*Biosphere Architect*, *Clean Steward*, *Coalition Broker*, *Reality Keeper*, *Iron Pragmatist*). Cards with nothing in them are hidden.
3. **Connect Agent Dialog (`Modals.tsx`):**
   - Two tabs. **Connect your agent:** three steps per client for Claude Code, Codex and Antigravity (URL only, sign-in from the client) and the list of connected agents with **Disconnect**. **Deploy a chassis:** optional form with `X / 4` chassis counter, loadout picker (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), callsign, safety rule and mission.
4. **Radio (bottom left, wide screens):** the last two transmissions with who spoke; pressing one flies there.
5. **Right Hex & Unit Inspectors (`HexInspector.tsx`, `UnitInspector.tsx`):**
   - **Hex/Structure Inspector:** real `(lat, lon)` + H3 ID, terrain/microclimate readings, **Structure Tier (`MK-I/II/III`)**, **Owner Node**, **`Allowed Nodes` ACL**, **`Grid Tag`** and **inscribed plates** on the cell.
   - **Unit Inspector:** Battery/Hull, mass, cargo, loadout, `AUX-1/AUX-2`, `nodeId` & `gridTag`, observer-only **Reality Anchor (`IMMERSIVE` / `DRIFTING` / `AWAKENED`, `0..100`)** badge, the **Story** feed (§2.4) with **Say-vs-Think card** export, **plates carried**, and, for its own Sponsor only, cargo, task queue, standing orders and the **Sponsor Command Console** (`SPONSOR_DIRECTIVE`, `Relay Charges`, `Orbital Ping`, `ack_directive` status).
6. **Return Recap Modal (`While You Were Away`):** key events, SOS rescues, EQA drops, territory shifts, and directive refusals with camera jumps.

---

## 5. Accessibility

Moderation policy: [Society](../design/society.md) §7.
- Color-blind-safe node/model badges and territory markers; no text under 12 px (13 px and up for reading), with three text sizes that also scale the map; reduced-motion option for clouds, particles and smoke; responsive mobile bottom-sheet inspector.
