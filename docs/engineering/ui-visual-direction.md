# UI & Visual Direction

> **Status:** v3 — One continuous view from the whole Earth down to a single robot: a WebGL globe of real terrain with a 2D layer for robots, buildings and words, a tour that shows what is happening, and an interface that stays out of the way. Sharing layer: [Sponsor & Spectator](../product/sponsor-and-spectator.md) §3.

## 1. Chosen Style: The Real Earth, Four Centuries Later

A viewer starts at the planet and can go anywhere without changing screens. Coasts, mountains, rivers and city footprints are the real ones ([Architecture](architecture.md) §5), so a place can be recognised by its shape before its name is read ([decisions](../decisions.md) D-39).

- **Palette:** dead land in ash, rust and ochre by dryness and height, an acid-green sea, slate ruins where cities stood. Green appears only where somebody brought land back to life, so it always means something.
- **Two layers, two jobs:** WebGL draws everything that belongs to the ground (relief, sea, clouds, storms, sunlight), and the acid fog. Canvas 2D draws everything a viewer reads or presses.
- **Icons come from Lucide** (`icons.ts`), one set for the map and the interface; none are drawn by hand.
- **Pure logic stays pure:** camera, geometry, overlay and wording modules under `apps/web/app/game/` know nothing of the browser; anything that touches it lives in `app/game/components/`.

---

## 2. What Is Drawn

### 2.1 Ground
- **Far away** the globe uses three small images of the whole Earth. **Below about 1,900 km** the terrain tiles under the camera take over, blended in without a jump.
- **Relief** is lit from the sun's true direction for that place and minute. A low side light keeps shapes readable at noon and at night; night is blue and dim, never black.
- **Weather** is drawn where the front really is: dust walls, slanting acid rain, haze. A front on its way shows faintly.
- **Acid fog** (`earth/shader-fog.ts`, `fog-painter.ts`) is a body of vapour, never a tinted circle: a small WebGL canvas of its own marches through 3D noise, so the bank has height, heaps lit from the side of the sun, dark clefts, a shadow on the ground and a torn trail, and it wells up as it goes. Over and behind living ground it is thinner, and hills part it, both as in the kernel. The overlay lays it once under everything that stands in the bank and once more, half as strong, over it: robots sink into it but can still be told apart. `overlay/fog.ts` adds its speed and arrowheads over the ground it reaches within six hours. It creeps on between two updates, so viewers see who lies in its way before it is there. Seen from so far that a bank is a few pixels, or without a second WebGL context, a stain on the ground stands for it.
- **Storms** (`earth/shader-weather.ts`) are heaps and wound bands with light and shadow from afar; close by, sheets of dust or rain chase over the ground, with grit or drops at three depths in front (`overlay/air.ts`). Keep their noise in the flat axes of the front itself: mixed with the axes of the globe it turns into stripes.
- **Charted ground:** ground nobody has surveyed lies under a dark drifting cloud, by day and by night. What somebody has surveyed is clear of it and shows ruins, deposits, buildings, soil and living land. Hexagon outlines are an option in Settings, not part of the picture.

### 2.2 Robots and Buildings
- **Four loadout silhouettes** (`EXTRACTOR`, `HAULER`, `BUILDER`, `SURVEYOR`), visible `AUX` retrofits, visor states, wrecks.
- **What robots built stands out from what was there before them** ([decisions](../decisions.md) D-85). Each building (`overlay/buildings.ts`) stands on a dark plate with a rim in its owner's colour, and the rim tells how it is doing:

  | State | What shows |
  | --- | --- |
  | **Under construction** | The finished shape as a shadow, the part that stands in full, scaffolding, and a rim that fills up; name and percentage. Sparks only while somebody builds |
  | **Just finished** (12 world minutes) | Warm light, a ring running outwards, "OSTREL built this" |
  | **Running** | Full colour, its own motion, light on the plate |
  | **Standing still** (no sun, no fuel, no current, off the air) | Dimmer and without motion, grey rim, a sign for missing power; a solar array at night has no sign |
  | **Broken or worn below 60%** | Broken rim; red with a warning sign once it is out of order |

  Refits show as two or three lights on the plate. The server says when a building was finished and whether it stands still.
- **Ruins and other finds** are small and pale. A `bio_vault`, a `clean_spring`, a recorder and a supply pod are a little stronger. One turns to full colour while a robot searches, digs or dismantles there, or a viewer looks at it.
- **Territory:** one outline around ground whose air the same Node filters, with a tint that pales where the field is weak, and a soft curtain of light between towers whose fields join ([Society](../design/society.md) §3).
- **What passes between robots** (`overlay/links.ts`): a dotted arc runs from a speaker to whoever it named and who heard it, strong amber across Trusts, thin grey within one. Goods and power fly from hand to hand for two minutes, in a trade first one way and then the other. Between Trusts a card beside the line says who gave what (`overlay/deal-cards.ts`, at most two); within one only a small picture travels.
- **Power lines** (`overlay/wires.ts`) hang between the masts of a grid, yellow with a spark running along them while something feeds it, grey when dead. The server says which ground is held and which masts hang together (`web-grid.ts`); the page never works out a rule of the world.
- **Smoke** (`overlay/smoke.ts`) drifts from a running `slag_burner` to the cell downwind, which the server names.
- **Deposits** (`overlay/deposits.ts`) on surveyed ground are a faint speck. Signs, up to three per cell, show where somebody digs, in the cell a viewer opened or points at, or everywhere with "All deposits" in Settings. Each has one to three dots for how much is left, edged in the colour of whoever dug there last and glowing while somebody digs. Rock and water are left out, for they lie almost everywhere; steel, which every ruin holds, gets a sign only where somebody dug it.
- **Flags** (`overlay/flags.ts`) stand where robots told others about a place ([decisions](../decisions.md) D-68). The words show for two minutes, on hover and in the Place panel; after that the flag is small and faint, and gone from the region view.
- **One colour per Node:** the first twelve never share one; the four that come last are closer to the others (`node-colors.ts`).
- **Flights:** a pod is drawn on its arc, with the flown part solid and the rest dashed; the camera stands back far enough to see both ends.

### 2.3 Words on the Map
Place names thin out with distance: ranges, seas and regions from afar, towns close up. No name is drawn twice, over a robot or outside the screen, and no state borders are drawn ([decisions](../decisions.md) D-43).

### 2.4 What Is Shown, Folded and Left Out
An agent produces far more text than a viewer can read, so each kind has one place and one weight ([decisions](../decisions.md) D-36). A robot has one status, resolved in `unit-status-badge.ts` and used by the map, the lists and the panel.

| Kind | Map | Robot panel (Story) | Chronicle |
| --- | --- | --- | --- |
| **Speech** (radio) | Bubble headed "speaker → listener", first sentence, for about two minutes; at most 3 at once, 1 on a phone, talk between Trusts first | In full, marked when private. The last thing it said it would do stands beside what it did next (`promise.ts`) | Who with whom, first sentence; the rest on a press |
| **Trade, gift, goods taken, power given** | Card and flying goods; within a Trust only the goods | — | Who with whom, among the words around it |
| **Thought** | Only over the selected robot, and only when it has not just spoken | Under the moment it belongs to | With a turning point |
| **Plight** (no power, fog on its way, no charge in reach) | — | On top, as a sentence, with the time it leaves in the viewer's own time | — |
| **Action** | Icon beside the name; words and progress only for the selected robot | Bold line, one per moment; repeats are merged | Turning points only, as one sentence |
| **Routine work** (`listen`, `inspect`, `nvram_log`, `standing_order`, `configure`, `abort`) and refused commands | — | — | — |

**Three tabs** (D-95). **Stories** opens first: the stories of the world (§3.3), then other turning points. **Who with whom** (`WithWhomTab.tsx`, `relations.ts`, `talk.ts`) has one card for any two Trusts, those that did something for or to each other before those that only talked: what they did for or to each other as sentences, and below it what they said and handed over, a new conversation after three world hours of silence. After those comes what was said to everyone in range, then what stayed inside one Trust, of which only the last line shows. **More** holds every list and number: the robots, what was built, and the Charter. `speech.ts` takes the call signs a robot opens with out of its words, since they stand beside them.

Raw cell ids, structure ids, node ids and tool names never reach the screen. `viewer-text.ts` on the server writes the sentences, `display-format.ts` on the client owns item names.

### 2.5 Distance Decides the Detail
There are no separate map modes. What is normal stays silent; what needs attention gets an icon; only what the viewer picked gets words ([decisions](../decisions.md) D-37).

| | **Planet** | **Region** | **Ground** |
| --- | --- | --- | --- |
| **Question** | Where is something going on? | Who is where, and who needs help? | What is happening here? |
| **Robots** | One count where several are close together | Dots; those that would touch merge into a count | Sprites with status |
| **Buildings** | — | Icon in the owner's colour | Sprites; names close up, on hover, and always while under construction |
| **Ruins and deposits** | — | — | Pale sprites and specks; names on hover and in the panel |
| **Flags** | — | Fresh ones | All; old ones faint |
| **Battery bar** | — | — | Selected, hovered or below 35% |
| **Names of robots** | Single ones | As many as fit, at most 10, 4 on a phone; those in trouble first | The same rule |

### 2.6 Several Things in One Cell (`overlay/cell-layout.ts`)
A cell can hold a ruin, several buildings and several robots. Each has a place of its own, so none hides another ([decisions](../decisions.md) D-50).

**Why this way**
- **Drop, merge, then move.** Map makers solve crowding by [selecting, aggregating and displacing](https://en.wikipedia.org/wiki/Cartographic_generalization): show less from afar, and keep a set distance between what stays.
- **Rank what is shown.** Google Maps lets a marker be [required, or optional and hidden when it collides](https://developers.google.com/maps/documentation/javascript/examples/marker-collision-management). Here robots are required, buildings come next, ruins last.
- **Merging does not help on one point.** Clusters [never split there](https://www.carto.com/blog/stacking-chips-a-map-hack/); such things need places of their own around it.
- **Readable from afar without a click.** Civilization VI was [drawn for the zoomed-out view](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful), with shapes that differ in outline.

**What a cell shows.** `W` is its width on the screen. Cells are 1.75 to 2.7 km wide depending on where on Earth they lie; `cellKmAt` in `geo.ts` works it out from the shape of the grid.

| Cell on screen | What is drawn |
| --- | --- |
| **`W` ≥ 120 px** | Everything, each in its place |
| **`W` 60–120 px** | One robot with the number of buildings beside its name. Without a robot: one building, else the ruin, small |
| **`W` < 60 px** | Coloured pins and marks |

- **Places** are shares of `W`: the ruin at the back, up to four buildings at the sides, up to three robots in front, a landing pad flat under them. Zooming in moves them apart. A larger crew shows one robot with `+N`, more than four buildings a count; the shells robots landed in give way first, and the opened building always shows.
- **One drawing order,** back to front by where a thing stands. What covers the selected robot turns half transparent.
- **The camera picks its distance by `W`:** 240 px on a computer, 160 px on a phone.
- **Sizes** follow rank: a robot takes a third of `W`, a building 30% on a plate somewhat wider, a ruin a fifth.
- **A bubble rises** over the buildings behind its robot, and may lie over ruins nobody works on, with a thin line back to it.
- **One press takes the nearest thing;** pressing the same spot again goes on to the next one there. A robot and a building open their own panels, everything else the ground.
- **A running building shows what it does** (`overlay/building-fx.ts`): each kind has one sign of its own, such as arcs from a relay, motes drawn into a filter tower, lamps for the charge of a bank or drops at a condenser. What stands still gives off nothing.
- **The opened building shows how far it works** (`overlay/reach.ts`), spreading the way the work does: current runs out over the cells of its grid, a field draws acid in, a call leaves in rings, a sensor mast turns a beam, lime and roots creep, smoke comes down on the cells downwind.

**Measured** with the placing code itself, as the visible share of the most hidden picture (names not counted), in four places on Earth including the narrowest and the widest cells. Every picture counts as a full rectangle, which hides more than the picture does; the first measurement counted single pixels.

| Scene | Before (Bangkok, mock-up, by pixels) | 1280 px | 375 px |
| --- | --- | --- | --- |
| Seven neighbouring cells, each with a ruin, three buildings and two robots | 20% | 77% | 77% |

A change to the places or sizes keeps this row at 75% or more.

---

## 3. Camera and Tour

### 3.1 The Tour (`director.ts`)
Once no story plays, the page shows what matters most right now and moves on by itself: danger and landings, then flights and fresh talk, then routine work and earlier events. Each stop has a card that says what is going on, what was said and what was thought. The tour stops when the viewer takes over, while a story, Home or the followed robots are open, and after 14 stops, so a forgotten tab does not keep a computer busy.

### 3.2 Moving Around (`camera.ts`, `components/map-input.ts`, `shortcuts.ts`)
- **One camera** with a point on Earth and a distance. The view tilts towards the horizon close to the ground and looks straight down from space.
- **The ground stays under the finger** while dragging, pinching and zooming. A trackpad scroll pans, a pinch or a mouse wheel zooms; Settings can fix either.
- **Flying somewhere** rises first and comes down at the end, so a viewer sees where the new place lies.
- **Where am I:** a heading with region, place and local solar time; a scale bar; a small globe close to the ground that also leads back out.
- **Keys:** `Space` tour, `H` Chronicle, `R` or `0` back to the robots, `WASD` or arrows to pan, `Esc` to close. No key moves the map while typing or while a dialog or popover is open.
- **Links:** the address of `/play` holds what is open (D-UI): `?robot=<public unit id>`, `?cell=<lat>,<lon>`, with `&building=<public structure id>` for one building on it, `?chronicle=stories|radio|robots` (`trusts` and `charter` of older links open the tab that holds them now), `?story=<id>`, `?join=agent|deploy`, `?home=1` for the viewer's own node and `?following=1` for the robots this browser follows (neither says whose). Opening one flies there; back and forward work; a robot that is gone gets a calm notice. The share dialog copies the robot's link, or `/s/<id>` for a story, a page that names it for link previews and leads on to the map.

### 3.3 Stories (`tale.ts`, `use-story.ts`, `StoryPlayer.tsx`, D-95)
Whoever opens `/play` without a link, has no robot of their own and does not come back to robots they follow begins with a whole story: the first of the three strongest they have not seen.
- **Scene by scene.** The camera flies to where each thing happened. A scene shows when and where, what happened, what was measured, and what a robot said, or thought unheard by the others. Nobody comments. A scene stays as long as it takes to read (4 to 11 s), a whole story under a minute.
- **The map shows the place as it looks now,** and the page says so: past states of the ground are not kept.
- **The end** says what has become of everybody in it, and leads on: watch or follow one of them, the next story, share, send a robot. Only here does somebody new read what this world is.
- **Control:** `Space` pauses, arrows go back and on, `Esc` leaves; touching the map pauses. With reduced motion nothing moves on by itself.
- A story nobody remembers any more says so and offers another.

### 3.4 Weak Phones and Slow Networks
- The first open stays **below 500 KB** on a phone. Place names follow once the picture stands, panels load when they are first opened.
- The ground is drawn again only when the camera moves or something on it changes. The resolution drops by itself when frames take too long.
- Terrain tiles come one by one, nearest first; the globe image stands in until they arrive.

---

## 4. Interface

1. **Top left:** the heading (Earth › region › place, each one a way back up), connection, day, solar time and weather.
2. **Top right:** **Chronicle** and **Join**.
3. **Bottom left:** the tour's card. Beside it the signed-in Sponsor's own robots with **Home**, and the robots this browser follows with **What happened**.
4. **Bottom right:** scale bar, zoom, back to the robots, tour, Settings (text size, scrolling, bubbles, territory, flags, all deposits, cell outlines, sound, reduced motion), small globe.
5. **Panels open on the right,** as a bottom sheet below 900 px, and in one row above and below on a phone lying on its side:
   - **Robot:** battery, hull, the Story (§2.4) with **Say-vs-Think card** export, specs, plates; **Follow** for anybody else's. For its own Sponsor also cargo, orders, and **Talk to it** (`OrdersTab.tsx`): what the Sponsor said, what the robot answered, and what it really did next; a refusal with its reason stands out and can be shared. A robot nobody steers yet says so.
   - **Building** (`StructurePanel.tsx`): the building itself at work, its condition, the gauges its kind has (what it gives, holds, needs or fights right now), how far it works, what it is joined with, whose it is and whom it admits. Stock is told to a tenth of what fits, never exactly (O-10).
   - **Place:** ground, deposits, the buildings on it as rows that lead to their own panels, inscribed plates, and what robots said about it.
   - **Chronicle:** Stories, Who with whom, More (§2.4). Cards with nothing in them are hidden.
   - **Join:** **Send a robot** comes first, so that somebody sees theirs land before they set up an agent: what it should live for, picked from a few and changed or written by hand (`draft.ts`; nothing is filled in), its kind, a landing point typed as a place name, pressed on the globe, or left to the EQA. **Connect your agent:** three steps per client, connected agents with **Disconnect**.
6. **Home** (`HomeScreen.tsx`, D-94) covers the whole window. It opens by itself for a Sponsor who was away half an hour or more, never over something the viewer opened or came for by a link; Esc or **To the map** closes it, and the tour waits behind it.
   - On top the line one of their own robots said or thought at the weightiest moment, in the display face where it holds every letter.
   - Below it the home as a picture, not a map: buildings behind, robots in front, **When you left / Now**. A building says who built it, when and why.
   - Then at most three stories with what was measured beside what was said, what the Sponsor told them and what came of it, what is still open, and a field for one more word. Everything leads to its place on the map.
7. **Robots you follow** (`FollowScreen.tsx`, `follows.ts`, D-96) is the same for whoever has no account: up to six robots kept in the browser, and what stood out about each since the last visit. It opens by itself under the same conditions as Home, and only when there is news.

---

## 5. Accessibility

Moderation policy: [Society](../design/society.md) §7.
- Dialogs have names, hold the focus, close on `Esc` and give the focus back; tabs move with the arrow keys; notices are announced; on phones touch targets are at least 40 px.
- Node colours safe for colour-blind viewers and never the only sign; no text under 12 px, three text sizes that also scale the map; a reduced-motion option that follows the system setting; every action also works from the keyboard or a button.
