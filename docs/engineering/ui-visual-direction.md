# UI & Visual Direction

> **Status:** v3 — One continuous view from the whole Earth down to a single robot: a WebGL globe of real terrain with a 2D layer for robots, buildings and words, a tour that shows what is happening, and an interface that stays out of the way. Sharing layer: [Sponsor & Spectator](../product/sponsor-and-spectator.md) §3.

## 1. Chosen Style: The Real Earth, Four Centuries Later

A viewer starts at the planet and can go anywhere without changing screens. Coasts, mountains, rivers and city footprints are the real ones ([Architecture](architecture.md) §5), so a place can be recognised by its shape before its name is read ([decisions](../decisions.md) D-39).

- **Palette:** dead land in ash, rust and ochre by dryness and height, an acid-green sea, slate ruins where cities stood. Green appears only where somebody brought land back to life, so it always means something.
- **Two layers, two jobs:** WebGL draws everything that belongs to the ground (relief, sea, clouds, storms, sunlight). Canvas 2D draws everything a viewer reads or presses.
- **Icons come from Lucide** (`icons.ts`), one set for the map and the interface; none are drawn by hand.
- **Pure logic stays pure:** camera, geometry, overlay and wording modules under `apps/web/src/` know nothing of the browser; anything that touches it lives in `src/components/`.

---

## 2. What Is Drawn

### 2.1 Ground
- **Far away** the globe uses three small images of the whole Earth. **Below about 1,900 km** the terrain tiles under the camera take over, blended in without a jump.
- **Relief** is lit from the sun's true direction for that place and minute. A low side light keeps shapes readable at noon and at night; night is blue and dim, never black.
- **Weather** is drawn where the front really is: dust walls, slanting acid rain, haze. A front on its way shows faintly.
- **Charted ground:** what somebody has surveyed is clearer than the rest and shows ruins, deposits, buildings, soil and living land. Hexagon outlines are an option in Settings, not part of the picture.

### 2.2 Robots and Buildings
- **Four loadout silhouettes** (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), visible `AUX` retrofits, visor states, wrecks.
- **Buildings** show their stage while under construction and their tier (`MK-II`, `MK-III`) when refitted.
- **Territory:** a light tint and one outline around ground held by the same Node ([Society](../design/society.md) §3).
- **Flights:** a pod is drawn on its arc, with the flown part solid and the rest dashed; the camera stands back far enough to see both ends.

### 2.3 Words on the Map
Place names thin out with distance: ranges, seas and regions from afar, towns close up. No name is drawn twice, over a robot or outside the screen, and no state borders are drawn ([decisions](../decisions.md) D-43).

### 2.4 What Is Shown, Folded and Left Out
An agent produces far more text than a viewer can read, so each kind has one place and one weight ([decisions](../decisions.md) D-36). A robot has one status, resolved in `unit-status-badge.ts` and used by the map, the lists and the panel.

| Kind | Map | Robot panel (Story) | Chronicle |
| --- | --- | --- | --- |
| **Speech** (radio) | Bubble, two lines, for about two minutes; at most 3 at once, 1 on a phone | In full, marked when private | Radio tab |
| **Thought** | Only over the selected robot, and only when it has not just spoken | Under the moment it belongs to | With a turning point |
| **Action** | Status emblem with a progress ring; words only for the selected robot | Bold line, one per moment; repeats are merged | Turning points only, as one sentence |
| **Routine work** (`listen`, `inspect`, `nvram_log`, `standing_order`, `configure`, `abort`) and refused commands | — | — | — |

Raw cell ids, structure ids, node ids and tool names never reach the screen. `viewer-text.ts` on the server writes the sentences, `display-format.ts` on the client owns item names.

### 2.5 Distance Decides the Detail
There are no separate map modes. What is normal stays silent; what needs attention gets an icon; only what the viewer picked gets words ([decisions](../decisions.md) D-37).

| | **Planet** | **Region** | **Ground** |
| --- | --- | --- | --- |
| **Question** | Where is something going on? | Who is where, and who needs help? | What is happening here? |
| **Robots** | One count where several are close together | Dots; those that would touch merge into a count | Sprites with status |
| **Buildings, ruins, deposits** | — | Marks | Sprites and names |
| **Battery bar** | — | — | Selected, hovered or below 35% |
| **Names of robots** | Single ones | Up to 8 in view, 4 on a phone; beyond that only selected and hovered | The same rule |

---

## 3. Camera and Tour

### 3.1 The Tour (`director.ts`)
The page opens on what matters most right now and moves on by itself: danger and landings, then flights and fresh talk, then routine work and earlier events. Each stop has a card that says what is going on, what was said and what was thought. The tour stops when the viewer takes over, and after 14 stops, so a forgotten tab does not keep a computer busy.

### 3.2 Moving Around (`camera.ts`, `components/map-input.ts`, `shortcuts.ts`)
- **One camera** with a point on Earth and a distance. The view tilts towards the horizon close to the ground and looks straight down from space.
- **The ground stays under the finger** while dragging, pinching and zooming. A trackpad scroll pans, a pinch or a mouse wheel zooms; Settings can fix either.
- **Flying somewhere** rises first and comes down at the end, so a viewer sees where the new place lies.
- **Where am I:** a heading with region, place and local solar time; a scale bar; a small globe close to the ground that also leads back out.
- **Keys:** `Space` tour, `H` Chronicle, `R` or `0` back to the robots, `WASD` or arrows to pan, `Esc` to close.

### 3.3 Weak Phones and Slow Networks
- The first open stays **below 500 KB** on a phone. Place names follow once the picture stands, panels load when they are first opened.
- The ground is drawn again only when the camera moves or something on it changes. The resolution drops by itself when frames take too long.
- Terrain tiles come one by one, nearest first; the globe image stands in until they arrive.

---

## 4. Interface

1. **Top left:** the heading (Earth › region › place, each one a way back up), connection, day, solar time and weather.
2. **Top right:** **Chronicle** and **Connect agent**.
3. **Bottom left:** the tour's card. Beside it the signed-in Sponsor's own robots.
4. **Bottom right:** scale bar, zoom, back to the robots, tour, Settings (text size, scrolling, bubbles, territory, cell outlines, sound, reduced motion), small globe.
5. **Panels open on the right,** as a bottom sheet below 900 px, and in one row above and below on a phone lying on its side:
   - **Robot:** battery, hull, the Story (§2.4) with **Say-vs-Think card** export, specs, plates; for its own Sponsor also cargo, orders, directives and `Orbital Ping`.
   - **Place:** ground, deposits, buildings with tier, owner and whom they admit, inscribed plates.
   - **Chronicle:** Stories, Radio, Robots, and Charter (habitable area, compacts, milestones, `CH-00` feed, standings). Cards with nothing in them are hidden.
   - **Connect agent:** three steps per client, connected agents with **Disconnect**, and **Send a robot** with a landing point typed as a place name, pressed on the globe, or left to the EQA.

---

## 5. Accessibility

Moderation policy: [Society](../design/society.md) §7.
- Node colours safe for colour-blind viewers and never the only sign; no text under 12 px, three text sizes that also scale the map; a reduced-motion option that follows the system setting; every action also works from the keyboard or a button.
