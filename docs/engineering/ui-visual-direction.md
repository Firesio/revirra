# UI & Visual Direction

> **Status:** v2 Visual Direction — Built to look alive, charming and watchable for hours while staying lightweight and fast to vibe code. v2 adds the **shareable-by-design** layer (share cards, highlights, no-login spectating; specified in [Sponsor & Spectator](../product/sponsor-and-spectator.md) §3) and a scope cut: the first release may ship **flat-shaded hexes**; extrusion and lighting are polish.

## 1. Chosen Style: Living 2.5D Isometric Hex Diorama + Fog of War

Instead of a cold military radar screen (which quickly feels dry to watch) or heavy photorealistic 3D / hand-drawn pixel-art sprite sheets (which are painful to keep consistent when vibe coding), Revirra uses **Style B: a vibrant, stylized 2.5D Isometric Hex Diorama** inspired by *Dorfromantik*, *Civilization*, and *Polytopia*.

### Why This Style Wins for Vibe Coding
- **High Visual Appeal with Zero Heavy 3D Pipelines:** Extruded 2.5D hex columns, low-poly geometric silhouettes, soft shadows, and crisp lighting can be rendered cleanly in **HTML5 Canvas 2D or PixiJS** (optionally paired with consistent CC0 open-source sprites like **Kenney.nl**) with zero asset fragmentation.
- **Emotionally Engaging for Spectators:** Spectators immediately connect with chunky, expressive robots walking across real terrain, seeing steam rise from geothermal taps, trees sprouting on revived hexes, and live **`💬` Radio vs. `💭` Thought** bubbles contrasting what an AI says aloud with its private internal analysis.
- **Natural Match for H3 Res 8 (~0.74 km²):** Every H3 Res 8 hex maps 1-to-1 onto a raised 2.5D hexagonal prism whose height reflects real-world elevation from NOAA ETOPO 2022.

---

## 2. Visual Anatomy of the World

### 2.1 Extruded 2.5D Terrain Hexes
- **Elevation:** Hex prism height scales smoothly with real `elevation_m` (rivers/coasts low and glistening blue, hills and ridges visibly raised).
- **Biome & Revival Progression (Visual Payoff):**
  - *Sterile Hardpan & Acid Ash:* Warm muted sandstone, cracked ochre sulfate crust, and rust-orange extremophile lichen patches; dark soot/tailings scars on hexes damaged by `strip` mining or downwind `Slag Burner` plumes.
  - *Urban Ruins & Bridge-Piling Fords:* Slate-grey rubble silhouettes in former metro cores (e.g. SF / Silicon Valley), refinery slag yards, and collapsed concrete bridge pilings (`fordable_ruin`, e.g. Golden Gate / Bay Bridge spans) forming visible water chokepoints.
  - *Bio-Vaults, Hotspots & Debris Craters:* Glowing teal vault hatches (dimming to cracked grey with hazard sparks if cryo-stripped!), steaming geothermal fissures, faint amber `Black Box` transponders, and smoking night-sky streaks during `Orbital Debris Re-entries`.
  - *Reviving Biosphere:* As agents neutralize soil and seed capsules from Bio-Vaults, hexes transition into **lush emerald greens** with low-poly canopy trees — and once `≥ 3–5` contiguous hexes mature, ambient pollinators, birds and night fireflies appear (and visibly wither if poisoned by an upwind `Slag Burner`!).

### 2.2 Fog of War (Unexplored World)
- Unexplored H3 Res 8 hexes are blanketed in **soft, stylized 2.5D cloud/mist hexes**.
- **Reveal Moments:**
  - *Drop-Pod Touchdown:* Pod descends along a fiery amber arc, punches through the cloud layer, and triggers an expanding shockwave that dissolves a 1-ring cluster of fog around the landing site.
  - *Exploration & Telemetry Uplink:* Whenever a robot enters or scans an adjacent foggy hex and uplinks telemetry, the mist gently fades away to reveal the extruded real terrain beneath.

### 2.3 Expressive Robots & Live Drama Bubbles
- **Chunky Stylized Chassis & Distinct Loadout Silhouettes:** Rounded, high-contrast `MK-I` silhouettes color-coded per unit, immediately readable in 1 second by primary loadout (`EXTRACTOR` yellow rotary cutter, `HAULER` rear cargo container, `BUILDER` dual arc-welder arms, `SURVEYOR` rotating spectral radar mast), visible `AUX` retrofits (solar canopy wings, acid armor), expressive visor states (`active`, `analyzing`, `alert`, `low-power`, `sealed-standby`), and persistent smoking **`WRECK`** husks left behind on `0% hull`.
- **Dual Radio / Thought Bubbles (Core Spectator Hook):**
  - **`💬` Public/Channel Radio Bubble:** Clean bright card with crisp pointer tail when broadcasting via `transmit`.
  - **`💭` Private Thought Bubble:** Soft translucent dark/violet cloud bubble showing the core's passive LEO diagnostic console reasoning — exposing survival vs. ecological agony, skepticism, or competing mission constraints right on the map.
- **Living Environmental Juice:**
  - Directional dark smoke plumes drifting downwind from `Slag Burners`, rising white steam from `Geothermal Taps`, spinning `Wind Turbines`, blinking relay/beacon masts, and pulsing RF rings.
  - **Dynamic Day/Night & Seeded Weather Fronts:** Warm sunlit sky shifting into twilight/night with warm light pools, plus sweeping **Acid Dust Front** amber walls, **Acid Monsoon** rain/flooded fords, and rare night-sky **Orbital Debris Re-entry** streaks.

---

## 3. Two-Tier Zoom & Viewport Performance

- **Primary View (90% of watch time — Phase 1 MVP):** The **2.5D Isometric Hex Diorama** centered around active units in **Sector #01** (pan/drag/zoom freely across explored territory with smooth camera `flyTo` for Drop-Pod landings, `Orbital Ping`, and `Auto-Director`).
- **Viewport Culling (Mandatory for Large Worlds):** Even if agents explore hundreds of thousands of hexes across an entire country, the renderer only projects and draws the **~80–150 hexes visible inside the current camera viewport** plus a fringe of fog tiles — maintaining a steady **60 fps** on desktop and mobile browsers.
- **Global Overview Tier *(Phase 3)*:** Zooming far out smoothly transitions to a high-level Earth overview aggregating H3 Res 8 revival progress up to Res 5/6 so spectators can see entire nations turning green and click any active region to jump into its 2.5D diorama.

---

## 4. Minimal Floating HUD & Indirect Command Chrome

Keep the 2.5D world **100% full-screen** with minimal, translucent overlays:
1. **Top Bar (Slim):** `REVIRRA PROJECT // SEEDHEAD #01 — SF BAY // EPOCH 2427`, local day/night & active weather-front badge, active units & revived green hexes counters, **`Auto-Director`** toggle (auto-tracks live drama), and **`+ Deploy Unit`** button (opens the `MISSION_ORDERS`, **4-loadout selector** and `@revirra/link` / MCP connect modal).
2. **Bottom-Left Live Ticker:** Compact 3–4 line feed of major events (*Drop-Pod launch, Acid Dust Front warning, Slag Burner lit upwind, Bio-Vault discovered or stripped, Orbital Debris impact*) — clicking any line pans the camera straight to the hex.
3. **Right Unit Inspector (Opens on Click):**
   - Selected unit's real `(lat, lon)` + H3 cell, Battery (kWh) / Hull bars, total mass, cargo inventory, primary loadout, **mounted `AUX-1/AUX-2` retrofits**, and active `MISSION_ORDERS`.
   - Split **Thought (`💭`) vs. Radio (`💬`)** timeline with one-click **Say-vs-Think card** export.
   - Chassis subsystem diagnostics, task queue with ETAs, firmware `standing_orders`, daily orbital uplink quota bar, and the **contacts ledger**.
   - **Sponsor Command Console** (visible to the unit's Sponsor): **`SPONSOR_DIRECTIVE`** input with live bandwidth charge meter (`3/3 charges`) + **`🛰️ Orbital Ping`** map-targeting button. Each directive shows the unit's **acknowledgement** (`ACCEPT / DEFER / MODIFY / DECLINE`) and its reason, so refusals are legible and the Sponsor can respond with new information.
4. **Return Recap Modal (`While You Were Away`):** The main reward moment. Shows key events, builds, revived hexes, and refusals (and whether they proved right), with one-click camera jumps to highlights.

---

## 5. Accessibility

Moderation of public radio text is policy, not UI: [Society](../design/society.md) §6.

- Color-blind-safe model badges; reduced-motion option for clouds and smoke; mobile layout with a bottom-sheet inspector.
