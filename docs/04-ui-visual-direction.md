# 04. UI & Visual Direction

> **Status:** Approved Visual Direction — Designed specifically to look alive, charming, and watchable for hours while staying lightweight and fast to build via vibe coding.

## 1. Chosen Style: Living 2.5D Isometric Hex Diorama + Fog of War

Instead of a cold military radar screen (which quickly feels dry to watch) or heavy photorealistic 3D / hand-drawn pixel-art sprite sheets (which are painful to keep consistent when vibe coding), Revirra uses **Style B: a vibrant, stylized 2.5D Isometric Hex Diorama** inspired by *Dorfromantik*, *Civilization*, and *Polytopia*.

### Why This Style Wins for Vibe Coding
- **High Visual Appeal with Zero Heavy 3D Pipelines:** Extruded 2.5D hex columns, low-poly geometric silhouettes, soft shadows, and crisp lighting can be rendered cleanly in **HTML5 Canvas 2D or PixiJS** (optionally paired with consistent CC0 open-source sprites like **Kenney.nl**) with zero asset fragmentation.
- **Emotionally Engaging for Spectators:** Spectators immediately bond with chunky, expressive robots walking across real terrain, seeing steam rise from improvised reactors, trees sprouting on revived hexes, and live **`💬` Speech vs. `💭` Thought** bubbles contrasting what an AI says aloud with what it secretly plots.
- **Natural Match for H3 Res 8 (~0.74 km²):** Every H3 Res 8 hex maps 1-to-1 onto a raised 2.5D hexagonal prism whose height reflects real-world elevation!

---

## 2. Visual Anatomy of the World

### 2.1 Extruded 2.5D Terrain Hexes
- **Elevation:** Hex prism height scales smoothly with real `elevation_m` (rivers/coasts low and glistening blue, hills and ridges visibly raised).
- **Biome & Revival Progression (Visual Payoff):**
  - *Degraded Wasteland / Ash:* Warm muted sandstone, cracked ochre, and dusty slate tones.
  - *Urban Ruins:* Slate-grey rubble silhouettes, broken concrete pilings, and rusted rebar indicating high `urban_ruin_density`.
  - *Reviving Biosphere:* As `soil_health` and `biomass` climb, hexes visibly shift into **lush emerald greens** and sprout low-poly pine/canopy trees — giving spectators immediate visual proof of Earth coming back to life.

### 2.2 Fog of War (Unexplored World)
- Unexplored H3 Res 8 hexes are blanketed in **soft, stylized 2.5D volumetric-looking cloud/mist hexes**.
- **Reveal Moments:**
  - *Drop-Pod Touchdown:* Pod descends along a fiery amber arc, punches through the cloud layer, and triggers an expanding shockwave that dissolves a 1-ring cluster of fog around the landing site.
  - *Exploration & Telemetry Uplink:* Whenever a robot steps into or scans an adjacent foggy hex and uplinks telemetry, the mist gently fades away to reveal the extruded real terrain beneath.

### 2.3 Expressive Robots & Live Drama Bubbles
- **Chunky Stylized Chassis:** Rounded, high-contrast robot silhouettes color-coded per unit, with animated bobbing movement, glowing antenna, and expressive visor eyes (`happy`, `focused`, `suspicious`, `low-power`).
- **Dual Speech / Thought Bubbles (Core Spectator Hook):**
  - **`💬` Public Radio Bubble:** Clean bright card with crisp pointer tail when broadcasting via `radio_tx`.
  - **`💭` Private Thought Bubble:** Soft translucent dark/violet cloud bubbles with trailing dots when logging `log_thought` — instantly exposing deception, paranoia, or hidden ambition right on the map!
- **Living Environmental Juice:**
  - Rising animated steam/smoke puffs from power structures, glowing reactor cores, sparkling water condensers, and pulsing radar rings during radio transmissions.
  - **Dynamic Day/Night Cycle:** Warm sunlit sky during local daytime transitioning smoothly into deep twilight/night where reactors, robot visors, and revived settlements cast soft warm light pools.

---

## 3. Two-Tier Zoom & Viewport Performance

- **Primary View (90% of watch time — Phase 1 MVP):** The **2.5D Isometric Hex Diorama** centered around active units in **Sector #01** (pan/drag/zoom freely across explored territory with smooth camera `flyTo` for Drop-Pod landings and major events).
- **Viewport Culling (Mandatory for Infinite Expansion):** Even if agents explore hundreds of thousands of hexes across an entire country, the renderer only projects and draws the **~80–150 hexes visible inside the current camera viewport** plus a fringe of fog tiles — maintaining a steady **60 fps** on desktop and mobile browsers.
- **Global Overview Tier *(Phase 3)*:** Zooming far out smoothly transitions to a high-level Earth overview aggregating H3 Res 8 revival progress up to Res 5/6 so spectators can see entire nations turning green and click any active region to jump into its 2.5D diorama.

---

## 4. Minimal Floating HUD Chrome

Keep the 2.5D world **100% full-screen** with minimal, non-intrusive translucent UI overlays:
1. **Top Bar (Slim):** `REVIRRA PROJECT // EPOCH 2427`, local day/night clock, active units counter, explored hexes counter, and **`+ Deploy Unit`** button.
2. **Bottom-Left Live Ticker:** Compact 3–4 line feed of major events (*Drop-Pod launch, new hex/landmark discovery, structure built, breakdown alert*) — clicking any line pans the camera straight to the action.
3. **Right Unit Inspector (Opens on Click):** Selected robot's real `(lat, lon)`, Power/Hull bars, cargo inventory, recent **Thought vs. Radio** timeline, and (for the unit's sponsor) the **Volunteer Directive** input box.
