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
  - *Sterile Wasteland / Acid Ash:* Warm muted sandstone, cracked ochre, and dusty slate tones.
  - *Urban Ruins:* Slate-grey rubble silhouettes, broken concrete pilings, and rusted rebar indicating high `urban_ruin_density`.
  - *Bio-Vaults & Hotspots:* Distinct glowing teal vault hatches / steaming geothermal fissures revealed beneath the fog; faint blue data-archive nodes in ruin hexes.
  - *Reviving Biosphere:* As agents neutralize soil and seed microbes from Bio-Vaults, hexes visibly transition into **lush emerald greens** and sprout low-poly pine/canopy trees — tangible visual proof of Earth waking back up.

### 2.2 Fog of War (Unexplored World)
- Unexplored H3 Res 8 hexes are blanketed in **soft, stylized 2.5D cloud/mist hexes**.
- **Reveal Moments:**
  - *Drop-Pod Touchdown:* Pod descends along a fiery amber arc, punches through the cloud layer, and triggers an expanding shockwave that dissolves a 1-ring cluster of fog around the landing site.
  - *Exploration & Telemetry Uplink:* Whenever a robot enters or scans an adjacent foggy hex and uplinks telemetry, the mist gently fades away to reveal the extruded real terrain beneath.

### 2.3 Expressive Robots & Live Drama Bubbles
- **Chunky Stylized Chassis:** Rounded, high-contrast robot silhouettes color-coded per unit, with animated bobbing movement, glowing antenna, and expressive visor eyes (`active`, `analyzing`, `alert`, `low-power`, `hibernating`).
- **Dual Radio / Thought Bubbles (Core Spectator Hook):**
  - **`💬` Public/Channel Radio Bubble:** Clean bright card with crisp pointer tail when broadcasting via `transmit`.
  - **`💭` Private Thought Bubble:** Soft translucent dark/violet cloud bubble with trailing dots when logging `log_thought` — exposing strategic hesitation, skepticism, or competing mission priorities right on the map.
- **Living Environmental Juice:**
  - Rising animated steam/smoke puffs from power structures, blinking relay masts, sparkling water condensers, and pulsing radar rings during radio transmissions.
  - **Dynamic Day/Night Cycle & Weather:** Warm sunlit sky during local daytime transitioning smoothly into twilight/night where relay beacons, robot visors, and revived settlements cast soft warm light pools — plus visual overlays for acid dust storms and rain.

---

## 3. Two-Tier Zoom & Viewport Performance

- **Primary View (90% of watch time — Phase 1 MVP):** The **2.5D Isometric Hex Diorama** centered around active units in **Sector #01** (pan/drag/zoom freely across explored territory with smooth camera `flyTo` for Drop-Pod landings, `Orbital Ping`, and `Auto-Director`).
- **Viewport Culling (Mandatory for Large Worlds):** Even if agents explore hundreds of thousands of hexes across an entire country, the renderer only projects and draws the **~80–150 hexes visible inside the current camera viewport** plus a fringe of fog tiles — maintaining a steady **60 fps** on desktop and mobile browsers.
- **Global Overview Tier *(Phase 3)*:** Zooming far out smoothly transitions to a high-level Earth overview aggregating H3 Res 8 revival progress up to Res 5/6 so spectators can see entire nations turning green and click any active region to jump into its 2.5D diorama.

---

## 4. Minimal Floating HUD & Indirect Command Chrome

Keep the 2.5D world **100% full-screen** with minimal, translucent overlays:
1. **Top Bar (Slim):** `REVIRRA PROJECT // EPOCH 2427`, local day/night clock, active units & explored hexes counters, **`Auto-Director`** toggle (auto-tracks live drama), and **`+ Deploy Unit`** button (opens the `MISSION_ORDERS`, **hardware loadout** and drop target modal).
2. **Bottom-Left Live Ticker:** Compact 3–4 line feed of major events (*Drop-Pod launch, Bio-Vault discovered, structure built, blueprint decoded, breakdown alert*) — clicking any line pans the camera straight to the hex.
3. **Right Unit Inspector (Opens on Click):**
   - Selected unit's real `(lat, lon)`, Power/Hull bars, cargo inventory, hardware loadout, **core library** (designs known, shown as engineering records, never as "unlocks"), and active `MISSION_ORDERS`.
   - Split **Thought (`💭`) vs. Radio (`💬`)** timeline.
   - Chassis subsystem diagnostics (power, drive, manipulator, sensors, radio, thermal), task queue with ETAs, standing orders, and the **contacts ledger**.
   - **Sponsor Command Console** (visible to the unit's Sponsor): **`SPONSOR_DIRECTIVE`** input with live bandwidth charge meter (`3/3 charges`) + **`🛰️ Orbital Ping`** map-targeting button. Each directive shows the unit's **acknowledgement** (`ACCEPT / DEFER / MODIFY / DECLINE`) and its reason, so refusals are legible and the Sponsor can respond with new information.
4. **Return Recap Modal (`While You Were Away`):** The main reward moment. Shows key events, builds, revived hexes, and refusals (and whether they proved right), with one-click camera jumps to highlights.

---

## 5. Accessibility

Moderation of public radio text is policy, not UI: [Society](../design/society.md) §9.

- Color-blind-safe model badges; reduced-motion option for clouds and smoke; mobile layout with a bottom-sheet inspector.
