import console from 'node:console';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const WORLD_DATA_ROOT = dirname(fileURLToPath(import.meta.url));
const ROOT = join(WORLD_DATA_ROOT, 'catalogue');
const FORBIDDEN_RE =
  /\b(game|games|player|players|turn|turns|score|scores|level|levels|xp|class|classes|unlock|unlocks|unlocked|blueprint|blueprints|quest|quests|menu|menus|charges|credits|hp|build complete)\b/i;

const EXPECTED_MVP_MATERIALS = [
  'scrap_steel', 'copper', 'silicon_waste', 'aggregate', 'carbon_slag',
  'precision_parts', 'neutralizer_chem', 'fresh_water', 'bio_sample',
];
const EXPECTED_PHASE2_MATERIALS = [
  'steel_plate', 'copper_wire', 'circuit_board', 'battery_cell', 'filter_media', 'fertilizer_mix',
];
const EXPECTED_DESIGNS = [
  'solar_pad', 'slag_burner', 'geothermal_tap', 'water_condenser', 'storage_depot',
  'radio_relay', 'soil_neutralizer', 'seed_bed', 'shelter_repair_bay',
  'wind_turbine', 'battery_bank', 'sensor_mast',
];
const EXPECTED_PHASE2_DESIGNS = [
  'smelter', 'fabricator', 'air_purifier', 'greenhouse',
  'trade_post', 'escrow_locker', 'bulletin_cache', 'gate',
];
const PRECISION_GATED = { wind_turbine: 2, battery_bank: 2, sensor_mast: 1 };
const CANONICAL_CHANNELS = new Set([
  'PowerProducer', 'PowerStorage', 'Emission', 'SoilRemediation', 'BiomassGrowth',
  'DepotStorage', 'ShelterRetrofitBay', 'RfRelay', 'SensorPrecursor', 'WaterSupply',
]);
const PHASE2_CHANNELS = new Set([
  ...CANONICAL_CHANNELS, 'MaterialProcessing', 'AirScrubbing', 'Institution',
]);
const EXPECTED_EVENTS = [
  'acid_dust_front', 'acid_monsoon', 'thermal_inversion',
  'orbital_debris_reentry', 'subsurface_collapse',
];

const errors = [];
const checks = [];

function assert(cond, msg) {
  if (!cond) errors.push(msg);
  else checks.push(msg);
}

function readJson(relPath) {
  const fullPath = join(ROOT, relPath);
  return JSON.parse(readFileSync(fullPath, 'utf8'));
}

function scanStrings(value, pathPrefix) {
  if (typeof value === 'string') {
    const match = value.match(FORBIDDEN_RE);
    if (match) {
      errors.push(`Forbidden vocabulary "${match[0]}" at ${pathPrefix}: ${value}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => scanStrings(item, `${pathPrefix}[${idx}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      scanStrings(v, `${pathPrefix}.${k}`);
    }
  }
}

function validateMaterials(data) {
  const map = new Map();
  assert(Array.isArray(data.materials) && data.materials.length === 15, 'materials.json has 15 entries (9 MVP + 6 Phase 2)');
  for (const m of data.materials) {
    assert(typeof m.id === 'string' && !map.has(m.id), `unique material id ${m.id}`);
    assert(typeof m.density_kg_per_unit === 'number' && m.density_kg_per_unit > 0, `material ${m.id} density > 0`);
    assert(typeof m.category === 'string' && typeof m.physical_notes === 'string', `material ${m.id} metadata complete`);
    map.set(m.id, m);
    scanStrings({ name: m.name, role: m.engineering_role, notes: m.physical_notes }, `materials.${m.id}`);
  }
  for (const id of EXPECTED_MVP_MATERIALS) {
    assert(map.get(id)?.phase === 'mvp' && map.get(id)?.tier === 'base', `MVP base material ${id}`);
  }
  for (const id of EXPECTED_PHASE2_MATERIALS) {
    const m = map.get(id);
    assert(m?.phase === 'phase2' && m?.tier === 'derived', `Phase 2 derived material ${id}`);
    const inputMass = Object.entries(m.input_materials ?? {}).reduce((sum, [k, qty]) => {
      assert(map.has(k), `derived ${id} input ${k} exists`);
      return sum + qty * (map.get(k)?.density_kg_per_unit ?? 0);
    }, 0);
    assert(inputMass >= m.density_kg_per_unit, `derived ${id} mass conservation (${inputMass} >= ${m.density_kg_per_unit})`);
  }
  return map;
}

function validateLoadouts(data) {
  const ds = data.chassis_datasheet;
  assert(ds?.model === 'MK-I' && ds.dry_mass_kg === 380 && ds.battery_kwh === 12.0, 'MK-I base datasheet dry_mass/battery');
  assert(ds?.drive_speed_m_s === 0.5 && ds?.solar_skin?.peak_w === 150, 'MK-I speed and solar skin');
  assert(ds?.power_draw_kw?.sealed_standby === 0.003 && ds?.power_draw_kw?.idle === 0.025, 'MK-I standby/idle draw');
  assert(ds?.slots?.aux_retrofit_slots?.length === 2, 'MK-I has 2 AUX slots');
  const expectedCargo = { EXTRACTOR: 150, HAULER: 320, BUILDER: 150, SURVEYOR: 110 };
  const ids = new Set();
  for (const l of data.loadouts ?? []) {
    ids.add(l.id);
    assert(l.cargo_capacity_kg === expectedCargo[l.id], `loadout ${l.id} cargo=${expectedCargo[l.id]}`);
    assert(l.total_dry_mass_kg === ds.dry_mass_kg + l.payload_bay_mass_kg, `loadout ${l.id} dry mass conservation`);
    scanStrings({ name: l.name, bay: l.hardware_bay, desc: l.description }, `loadouts.${l.id}`);
  }
  assert(ids.size === 4 && Object.keys(expectedCargo).every((k) => ids.has(k)), 'all 4 loadouts present');
  return ids;
}

function validateRetrofits(data, matMap) {
  const expected = ['aux_battery', 'acid_plating', 'solar_canopy', 'high_gain_rf', 'cargo_rack_ext'];
  const map = new Map();
  for (const r of data.retrofits ?? []) {
    map.set(r.id, r);
    const bomMass = Object.entries(r.bom ?? {}).reduce((sum, [k, qty]) => {
      assert(matMap.has(k) && qty > 0, `retrofit ${r.id} BOM material ${k} valid`);
      return sum + qty * (matMap.get(k)?.density_kg_per_unit ?? 0);
    }, 0);
    const massDelta = r.modifiers?.chassis_mass_delta_kg ?? 0;
    assert(massDelta > 0 && massDelta <= bomMass, `retrofit ${r.id} mass conservation (${massDelta} <= ${bomMass})`);
    scanStrings({ name: r.name, desc: r.description }, `retrofits.${r.id}`);
  }
  assert(expected.every((id) => map.has(id)) && map.size === 5, 'all 5 AUX retrofits present');
  assert(map.get('aux_battery')?.modifiers?.battery_cap_delta_kwh === 6.0, 'aux_battery +6 kWh');
  assert(map.get('acid_plating')?.modifiers?.drive_speed_mult === 0.92, 'acid_plating -8% speed');
  assert(map.get('solar_canopy')?.modifiers?.solar_peak_total_w === 320, 'solar_canopy 320W');
  assert(map.get('high_gain_rf')?.modifiers?.rf_range_km_override === 12.0, 'high_gain_rf 12 km');
  assert(map.get('cargo_rack_ext')?.modifiers?.cargo_capacity_delta_kg === 100, 'cargo_rack_ext +100 kg');
  return map;
}

function validateSkills(data) {
  const basic = data.presets?.basic ?? [];
  const standard = data.presets?.standard ?? [];
  assert(basic.length === 13, `basic preset has 13 skills (got ${basic.length})`);
  assert(standard.length === 20, `standard preset has 20 skills (got ${standard.length})`);
  const map = new Map();
  const classCounts = { 0: 0, 1: 0, 2: 0 };
  for (const s of data.skills ?? []) {
    assert(!['decode', 'log_thought'].includes(s.name), `forbidden skill ${s.name} absent`);
    assert([0, 1, 2].includes(s.execution_class), `skill ${s.name} valid execution_class`);
    classCounts[s.execution_class] += 1;
    assert(typeof s.subsystem === 'string' && s.parameters?.type === 'object', `skill ${s.name} schema valid`);
    map.set(s.name, s);
    scanStrings({ name: s.name, description: s.description, parameters: s.parameters }, `skills.${s.name}`);
  }
  assert(map.size === 20, `skills array has 20 entries (got ${map.size})`);
  assert(classCounts[0] === 5 && classCounts[1] === 4 && classCounts[2] === 11, 'execution class distribution 5/4/11');
  for (const name of [...basic, ...standard]) assert(map.has(name), `preset skill ${name} defined`);
  for (const name of basic) assert(standard.includes(name), `basic skill ${name} included in standard`);
}

function validateDesignChannels(d, usedChannels, matMap, allowedChannels = CANONICAL_CHANNELS) {
  assert(Array.isArray(d.channels) && d.channels.length > 0, `design ${d.id} declares EffectChannels`);
  for (const ch of d.channels ?? []) {
    assert(allowedChannels.has(ch.type), `design ${d.id} channel ${ch.type} canonical`);
    usedChannels.add(ch.type);
    if (ch.type === 'PowerStorage') {
      assert(ch.round_trip_efficiency > 0 && ch.round_trip_efficiency <= 1.0, `design ${d.id} storage efficiency <= 1`);
    }
    if (ch.type === 'PowerProducer' && ch.kind === 'fuel_burn') {
      assert(matMap.has(ch.fuel_material), `design ${d.id} fuel_material ${ch.fuel_material} valid`);
      assert(ch.kwh_per_kg_fuel > 0 && ch.kwh_per_kg_fuel <= 8.0, `design ${d.id} fuel energy conservation`);
      const expectedBurn = ch.rated_kw / ch.kwh_per_kg_fuel;
      assert(Math.abs(ch.fuel_kg_per_hour_at_rated - expectedBurn) < 0.05, `design ${d.id} fuel rate matches kW/efficiency`);
    }
    for (const mat of Object.keys(ch.inputs_per_hour ?? {})) {
      assert(matMap.has(mat), `design ${d.id} channel ${ch.type} input ${mat} valid`);
    }
    for (const rec of ch.recipes ?? []) {
      assert(matMap.has(rec.output) && rec.output_qty_per_hour > 0, `design ${d.id} recipe output ${rec.output} valid`);
      for (const [inMat, qty] of Object.entries(rec.inputs ?? {})) {
        assert(matMap.has(inMat) && qty > 0, `design ${d.id} recipe input ${inMat} valid`);
      }
    }
  }
}

function validateDesignStages(d, matMap) {
  const stageSums = {};
  for (const st of d.stages ?? []) {
    assert(st.duration_min > 0, `design ${d.id} stage ${st.id} positive duration`);
    scanStrings({ name: st.name }, `designs.${d.id}.stages.${st.id}`);
    for (const [mat, qty] of Object.entries(st.bom ?? {})) {
      assert(matMap.has(mat) && qty > 0, `design ${d.id} stage material ${mat} valid`);
      stageSums[mat] = (stageSums[mat] ?? 0) + qty;
    }
  }
  for (const [mat, qty] of Object.entries(d.base_bom ?? {})) {
    assert(matMap.has(mat) && qty > 0, `design ${d.id} base_bom ${mat} valid`);
    assert(stageSums[mat] === qty, `design ${d.id} stage sum for ${mat} (${stageSums[mat]}) === base_bom (${qty})`);
  }
  assert(Object.keys(stageSums).length === Object.keys(d.base_bom ?? {}).length, `design ${d.id} exact stage BOM parity`);
  for (const [mat, ratio] of Object.entries(d.dismantle_recovery_ratio ?? {})) {
    assert(matMap.has(mat) && ratio > 0 && ratio <= 1.0, `design ${d.id} dismantle ratio ${mat} in (0, 1]`);
  }
}

function validateDesigns(matMap) {
  const files = readdirSync(join(ROOT, 'designs')).filter((f) => f.endsWith('.json')).sort();
  assert(files.length === 12, `designs/ contains 12 MVP JSON files (got ${files.length})`);
  const usedChannels = new Set();
  const designs = new Map();
  for (const file of files) {
    const d = readJson(`designs/${file}`);
    designs.set(d.id, d);
    const reqParts = PRECISION_GATED[d.id] ?? 0;
    assert(d.precision_parts_required === reqParts, `design ${d.id} precision_parts_required === ${reqParts}`);
    assert((d.base_bom?.precision_parts ?? 0) === reqParts, `design ${d.id} base_bom precision_parts matches`);
    validateDesignStages(d, matMap);
    validateDesignChannels(d, usedChannels, matMap);
    scanStrings({ name: d.name, desc: d.description, warn: d.diegetic_warning }, `designs.${d.id}`);
  }
  for (const id of EXPECTED_DESIGNS) assert(designs.has(id), `MVP design ${id} present`);
  for (const ch of CANONICAL_CHANNELS) assert(usedChannels.has(ch), `channel ${ch} used in MVP designs`);
  const relay = designs.get('radio_relay');
  assert(relay?.base_bom?.scrap_steel === 640 && relay?.base_bom?.copper === 24 && relay?.base_bom?.aggregate === 400,
    'radio_relay BOM matches embodiment spec');
  return designs;
}

function validatePoisAndEvents(poisData, eventsData, matMap) {
  const poiMap = new Map();
  for (const p of poisData.pois ?? []) {
    poiMap.set(p.id, p);
    for (const mat of Object.keys(p.deposit_ranges ?? {})) assert(matMap.has(mat), `POI ${p.id} deposit ${mat} valid`);
    scanStrings({ name: p.name, desc: p.description, warn: p.cryo_core_salvage?.diegetic_warning, forensic: p.cryo_core_salvage?.forensic_marker_template }, `pois.${p.id}`);
  }
  const requiredPois = [
    'urban_ruin', 'tech_ruin', 'refinery_slag_yard', 'fordable_ruin', 'black_box',
    'bio_vault', 'geothermal_vent', 'clean_spring', 'alkaline_ridge', 'orbital_debris_crater',
  ];
  for (const id of requiredPois) assert(poiMap.has(id), `POI ${id} defined`);
  const bv = poiMap.get('bio_vault')?.cryo_core_salvage;
  assert(bv?.immediate_charge_kwh === 4.5 && bv?.kills_remaining_bio_samples === true && bv?.requires_confirmation === true,
    'Bio-Vault 4.5 kWh cryo-core salvage spec intact');
  for (const mat of Object.keys(bv?.yields ?? {})) assert(matMap.has(mat), `Bio-Vault cryo yield ${mat} valid`);

  const eventMap = new Map();
  for (const ev of eventsData.events ?? []) {
    eventMap.set(ev.id, ev);
    assert(ev.precursor_window_hours?.min > 0 && ev.precursor_window_hours?.max >= ev.precursor_window_hours?.min, `event ${ev.id} precursor window`);
    scanStrings({ name: ev.name, pre: ev.precursor_telemetry, active: ev.active_telemetry }, `events.${ev.id}`);
  }
  for (const id of EXPECTED_EVENTS) assert(eventMap.has(id), `event ${id} defined`);
  return { poiMap, eventMap };
}

function validatePack(relPath, deps) {
  const pack = readJson(relPath);
  const { poiMap, eventMap, loadoutIds, designs, retrofits } = deps;
  const guaranteed = new Set(pack.placement_guarantees?.guaranteed_materials ?? []);
  const poiMins = pack.placement_guarantees?.poi_minimums ?? {};
  const reachable = new Set();
  for (const [poiId, count] of Object.entries(poiMins)) {
    assert(poiMap.has(poiId) && count >= 1, `${pack.pack_id} POI ${poiId} valid`);
    for (const mat of Object.keys(poiMap.get(poiId)?.deposit_ranges ?? {})) reachable.add(mat);
  }
  for (const mat of guaranteed) assert(reachable.has(mat), `${pack.pack_id} guaranteed material ${mat} reachable via POIs`);
  const partsBudgetMin = pack.placement_guarantees?.precision_parts_budget?.min ?? 0;
  for (const d of designs.values()) {
    for (const mat of Object.keys(d.base_bom)) assert(reachable.has(mat), `${pack.pack_id} BOM ${d.id}.${mat} reachable`);
    assert(partsBudgetMin >= d.precision_parts_required, `${pack.pack_id} precision_parts budget covers ${d.id}`);
  }
  if (pack.aux_retrofits_enabled) {
    for (const r of retrofits.values()) {
      for (const mat of Object.keys(r.bom)) assert(reachable.has(mat), `${pack.pack_id} retrofit ${r.id}.${mat} reachable`);
    }
  }
  for (const evId of pack.event_pool ?? []) assert(eventMap.has(evId), `${pack.pack_id} event_pool ${evId} valid`);
  for (const se of pack.scheduled_events ?? []) assert(eventMap.has(se.event_id), `${pack.pack_id} scheduled event ${se.event_id} valid`);
  const tmplIds = new Set();
  for (const tmpl of pack.mission_orders_templates ?? []) {
    tmplIds.add(tmpl.id);
    assert(loadoutIds.has(tmpl.loadout), `${pack.pack_id} mission template ${tmpl.id} loadout valid`);
    scanStrings({ tag: tmpl.sponsor_operator_tag, hc: tmpl.hard_constraints, pr: tmpl.priorities }, `${pack.pack_id}.mission_orders.${tmpl.id}`);
  }
  for (const unit of pack.unit_roster ?? []) {
    assert(loadoutIds.has(unit.loadout) && tmplIds.has(unit.template_id), `${pack.pack_id} roster slot ${unit.slot} valid`);
  }
  for (const dir of pack.sponsor_directive_templates ?? []) {
    scanStrings({ text: dir.text }, `${pack.pack_id}.directives.${dir.id}`);
  }
}

function validatePhase2Designs(matMap) {
  const files = readdirSync(join(ROOT, 'designs-phase2')).filter((f) => f.endsWith('.json')).sort();
  assert(files.length === 8, `designs-phase2/ contains 8 Phase 2 JSON files (got ${files.length})`);
  const usedChannels = new Set();
  const designs = new Map();
  for (const file of files) {
    const d = readJson(`designs-phase2/${file}`);
    designs.set(d.id, d);
    assert(d.phase === 'phase2', `phase2 design ${d.id} phase === phase2`);
    assert((d.base_bom?.precision_parts ?? 0) === d.precision_parts_required, `phase2 ${d.id} precision_parts matches`);
    validateDesignStages(d, matMap);
    validateDesignChannels(d, usedChannels, matMap, PHASE2_CHANNELS);
    scanStrings({ name: d.name, desc: d.description, warn: d.diegetic_warning }, `designs-phase2.${d.id}`);
  }
  for (const id of EXPECTED_PHASE2_DESIGNS) assert(designs.has(id), `Phase 2 design ${id} present`);
  return designs;
}

function validateLandmarks(poiMap) {
  const dir = join(WORLD_DATA_ROOT, 'landmarks');
  const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  assert(files.includes('sf-bay.json') && files.includes('tokyo-fuji.json'), 'sf-bay and tokyo-fuji landmarks present');
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    assert(typeof data.sector_id === 'string' && Array.isArray(data.landmarks) && data.landmarks.length >= 6,
      `landmarks/${file} has >= 6 entries`);
    const ids = new Set();
    for (const lm of data.landmarks ?? []) {
      assert(typeof lm.id === 'string' && !ids.has(lm.id), `landmarks/${file} unique id ${lm.id}`);
      ids.add(lm.id);
      assert(poiMap.has(lm.poi_type), `landmarks/${file} ${lm.id} poi_type ${lm.poi_type} valid`);
      assert(lm.lat >= -90 && lm.lat <= 90 && lm.lon >= -180 && lm.lon <= 180, `landmarks/${file} ${lm.id} valid coords`);
      scanStrings({ name: lm.name, role: lm.strategic_role, notes: lm.historical_notes }, `landmarks.${file}.${lm.id}`);
    }
  }
}

function main() {
  const matMap = validateMaterials(readJson('materials.json'));
  const loadoutIds = validateLoadouts(readJson('loadouts.json'));
  const retrofits = validateRetrofits(readJson('retrofits.json'), matMap);
  validateSkills(readJson('skills.json'));
  const designs = validateDesigns(matMap);
  validatePhase2Designs(matMap);
  const { poiMap, eventMap } = validatePoisAndEvents(readJson('poi/pois.json'), readJson('events.json'), matMap);
  validateLandmarks(poiMap);
  const deps = { poiMap, eventMap, loadoutIds, designs, retrofits };
  validatePack('packs/season-0-sf-bay.json', deps);
  validatePack('packs/season-1-tokyo-fuji.json', deps);
  validatePack('packs/season-2-naples-vesuvius.json', deps);
  validatePack('packs/spike-0.json', deps);

  if (errors.length > 0) {
    console.error(`Catalogue validation FAILED (${errors.length} error(s), ${checks.length} passed):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`Catalogue validation PASSED: ${checks.length} checks green, 0 errors.`);
}

main();
