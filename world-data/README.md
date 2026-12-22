# Revirra World Data & Community Content Packs

`world-data/` holds the **finite, versioned, zero-tell content catalogue** and offline baked H3 Res 8 Earth sector chunks consumed by `@revirra/kernel`, `@revirra/spike-cli`, and `SectorDO`.

There is **no runtime LLM Game Master** and **no blueprint/tech-tree unlock system** ([Content Catalogue](../docs/design/content-catalogue.md)). New structures, retrofits, POIs, dynamic events, and Seedhead Campaign season packs are authored as plain JSON and verified in CI.

## Directory layout

```text
world-data/
├── validate-catalogue.mjs             # Zero-dependency Node CI validator
├── catalogue/
│   ├── materials.json                 # 9 MVP base materials + 6 Phase 2 derived materials
│   ├── loadouts.json                  # MK-I chassis datasheet + 4 hardware loadouts
│   ├── retrofits.json                 # 5 AUX-1/AUX-2 Field Retrofits
│   ├── skills.json                    # 13-tool `basic` and 20-tool `standard` presets
│   ├── events.json                    # 5 seeded dynamic world events with precursors
│   ├── designs/                       # 12 MVP structures (9 field-weldable + 3 precision_parts-gated)
│   ├── designs-phase2/                # 8 Phase 2 structures (4 heavy industry + 4 institutions)
│   ├── poi/pois.json                  # 10 POI definitions (incl. Bio-Vault cryo-core salvage)
│   └── packs/
│       ├── season-0-sf-bay.json       # Sector #01: San Francisco Bay & Silicon Valley Corridor
│       ├── season-1-tokyo-fuji.json   # Sector #02: Tokyo Bay & Mt. Fuji Corridor
│       └── spike-0.json               # Phase 0 compact 60-hex validation corridor
└── baked/
    ├── s01-sf-bay/                    # Baked H3 Res 8 chunks (50–200 KB) + manifest.json
    └── s02-tokyo-fuji/                # Baked H3 Res 8 chunks (50–200 KB) + manifest.json
```

## Declarative `EffectChannels` (zero `switch(template)` branching)

Structures compose reusable physics channels rather than hardcoded template branches ([Runtime & Design Patterns](../docs/engineering/runtime-and-patterns.md) §1.3):

- **MVP channels:** `PowerProducer`, `PowerStorage`, `Emission`, `SoilRemediation`, `BiomassGrowth`, `DepotStorage`, `ShelterRetrofitBay`, `RfRelay`, `SensorPrecursor`, `WaterSupply`.
- **Phase 2 channels:** `MaterialProcessing`, `AirScrubbing`, `Institution`.

Every design JSON must declare:
- `base_bom` and `stages` whose per-material sums match `base_bom` exactly,
- `precision_parts_required` matching `base_bom.precision_parts` (0 for field-weldable designs),
- `parameters`, `bom_scaling`, `stability`, `dismantle_recovery_ratio` (all ratios in `(0, 1]`), and non-empty `channels`.

## Authoring a community content pack PR

1. **Structures / Retrofits / POIs:**
   - Keep `world-data/catalogue/designs/` at the 12 locked MVP structures; stage Phase 2 additions in `designs-phase2/`.
   - Ensure mass and energy conservation: retrofit `chassis_mass_delta_kg <= sum(BOM mass)`, derived material `sum(input mass) >= density_kg_per_unit`, storage `round_trip_efficiency <= 1.0`, and fuel burn rates matching `rated_kw / kwh_per_kg_fuel`.
2. **New Season Sector Pack (e.g. `season-2-<region>.json`):**
   - Define `geography` (WGS84 bounds, `landing_corridor_center`, prevailing wind, `named_fords`), `placement_guarantees` (`precision_parts_budget`, `poi_minimums`/`poi_maximums`, `separation_rules`, `guaranteed_materials`), `event_pool`, and diverging Volunteer Committee `mission_orders_templates` (zero personality prompts; operational constraints + priorities only).
   - Bake chunks via `scripts/bake-earth-chunks.py` so every chunk sits within **50–200 KB** and passes all placement guarantees.
3. **Zero forbidden game vocabulary:**
   - Agent-facing strings (names, descriptions, warnings, telemetry, `MISSION_ORDERS`, directives, skill schemas) must **never** contain:
     *`game`, `player`, `turn`, `score`, `level`, `XP`, `class`, `unlock`, `blueprint`, `quest`, `menu`, `charges`, `credits`, `HP`, `build complete`*.
   - Never introduce `decode` or `log_thought` skills.

## Running validation

```bash
# Validate all catalogue schemas, conservation math, BOM reachability, and zero-tell hygiene
node world-data/validate-catalogue.mjs

# Re-bake and test Earth chunks (stdlib Python 3, uses native h3 if installed)
python3 scripts/bake-earth-chunks.py --synthetic sf-bay
python3 scripts/bake-earth-chunks.py --synthetic tokyo-fuji
python3 -m unittest discover -s scripts -p "test_*.py" -v
```
