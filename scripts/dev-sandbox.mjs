#!/usr/bin/env node
/**
 * Tool-agnostic localhost Dev Sandbox launcher for Revirra.
 * Resets a sector to Day 1 08:00 UTC with N simulated players x M agents
 * and prints generic credentials usable from any coding agent, MCP client, or script.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TRUST_PROFILES = [
  { sponsorId: "mars-trust", sponsorTag: "Volunteer Operator #101 // Mars Trust", callsigns: ["KESTREL", "ANVIL", "MULE", "FORGE"] },
  { sponsorId: "ceres-syndicate", sponsorTag: "Volunteer Operator #202 // Ceres Syndicate", callsigns: ["ORION", "VEGA", "ATLAS", "NOMAD"] },
  { sponsorId: "l5-coalition", sponsorTag: "Volunteer Operator #303 // L5 Coalition", callsigns: ["LYRA", "DRACO", "AQUILA", "TITAN"] },
  { sponsorId: "jovian-compact", sponsorTag: "Volunteer Operator #404 // Jovian Compact", callsigns: ["SOLARIS", "TALOS", "HELIOS", "CRONOS"] },
  { sponsorId: "luna-archive", sponsorTag: "Volunteer Operator #505 // Luna Archive", callsigns: ["SELENE", "ARGUS", "PYRENE", "VULCAN"] },
  { sponsorId: "vesta-foundry", sponsorTag: "Volunteer Operator #606 // Vesta Foundry", callsigns: ["IRONCLAD", "BASALT", "CINDER", "QUARTZ"] },
];

const LOADOUTS = ["SURVEYOR", "EXTRACTOR", "HAULER", "BUILDER"];

function parseArgs(argv) {
  const out = { players: 3, agents: 2, mode: "house", pacing: "fast", origin: "http://localhost:8787", sector: "s01-sf-bay", outPath: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === "--players" && next) { out.players = Math.max(1, Math.min(6, Number.parseInt(next, 10) || 3)); i += 1; }
    else if (key === "--agents" && next) { out.agents = Math.max(1, Math.min(4, Number.parseInt(next, 10) || 2)); i += 1; }
    else if (key === "--mode" && (next === "house" || next === "mcp" || next === "link")) { out.mode = next; i += 1; }
    else if (key === "--pacing" && (next === "live" || next === "fast" || next === "realtime")) { out.pacing = next; i += 1; }
    else if (key === "--origin" && next) { out.origin = next.replace(/\/$/, ""); i += 1; }
    else if (key === "--sector" && next) { out.sector = next; i += 1; }
    else if (key === "--out" && next) { out.outPath = next; i += 1; }
  }
  return out;
}

function loadSfBayCells() {
  const chunks = [
    "chunk-8421624000000ff.json",
    "chunk-8421625000000ff.json",
    "chunk-8421626000000ff.json",
    "chunk-8421627000000ff-p0.json",
  ];
  const rawById = new Map();
  for (const file of chunks) {
    const full = path.join(ROOT, "world-data", "baked", "s01-sf-bay", file);
    const parsed = JSON.parse(readFileSync(full, "utf8"));
    const list = Array.isArray(parsed.cells) ? parsed.cells : Array.isArray(parsed) ? parsed : [];
    for (const c of list) {
      if (c && typeof c.h3_index === "string" && !rawById.has(c.h3_index)) rawById.set(c.h3_index, c);
    }
  }
  const all = Array.from(rawById.values());
  const maxLat = Math.max(...all.map((c) => c.lat));
  const minLon = Math.min(...all.map((c) => c.lon));
  const byRC = new Map();
  for (const c of all) {
    const row = Math.round((maxLat - c.lat) / 0.0144);
    const col = Math.round((c.lon - minLon) / 0.03645);
    const key = `${row},${col}`;
    const existing = byRC.get(key);
    if (!existing || (!existing.poi && c.poi)) byRC.set(key, c);
  }
  return Array.from(byRC.values());
}

function distDeg(a, b) {
  return Math.hypot((a.lat || 0) - (b.lat || 0), (a.lon || 0) - (b.lon || 0));
}

function pickAnchorCells(cells, landingH3, count) {
  const land = cells.filter((c) => !c.is_water);
  const start = land.find((c) => c.h3_index === landingH3) || land[0];
  if (!start) return [];
  const chosen = [start];
  const targetOffsets = [
    [-0.032, 0.0],     // South (expands downward 360°!)
    [0.029, 0.036],    // North-East
    [-0.028, 0.038],   // South-East
    [0.030, -0.025],   // North-West
    [0.0, 0.068],      // East
  ];
  for (const [dLat, dLon] of targetOffsets) {
    if (chosen.length >= count) break;
    const tLat = start.lat + dLat;
    const tLon = start.lon + dLon;
    const pick = land
      .filter((c) => !chosen.includes(c))
      .sort((a, b) => Math.hypot(a.lat - tLat, a.lon - tLon) - Math.hypot(b.lat - tLat, b.lon - tLon))[0];
    if (pick) chosen.push(pick);
  }
  for (const cand of land) {
    if (chosen.length >= count) break;
    if (!chosen.includes(cand) && chosen.every((prev) => distDeg(prev, cand) >= 0.025)) chosen.push(cand);
  }
  return chosen.map((c) => c.h3_index);
}

function buildUnits(anchors, players, agents, mode) {
  const units = [];
  let seq = 0;
  for (let p = 0; p < players; p += 1) {
    const profile = TRUST_PROFILES[p % TRUST_PROFILES.length];
    const h3 = anchors[p] || anchors[0];
    for (let a = 0; a < agents; a += 1) {
      seq += 1;
      const suffix = String(a + 1).padStart(2, "0");
      units.push({
        unit_id: `unit-${String(seq).padStart(2, "0")}`,
        callsign: `${profile.callsigns[a % profile.callsigns.length]}-${suffix}`,
        loadout: LOADOUTS[(p + a) % LOADOUTS.length],
        hosting_mode: mode,
        h3_index: h3,
        sponsor_tag: profile.sponsorTag,
        node_id: profile.sponsorId,
        battery_kwh: 12.0,
      });
    }
  }
  return units;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cells = loadSfBayCells();
  const landingH3 = "8821626657fffff";
  const anchors = pickAnchorCells(cells, landingH3, opts.players);
  const units = buildUnits(anchors, opts.players, opts.agents, opts.mode);
  const res = await fetch(`${opts.origin}/api/dev/sector/init`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sector_id: opts.sector, seed: 2427, landing_corridor_h3: landingH3, pacing: opts.pacing, cells, units }),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Sandbox init failed (${res.status}): ${text}`);
    process.exit(1);
  }
  const manifest = JSON.parse(text);
  if (opts.outPath) writeFileSync(opts.outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`\nRevirra Dev Sandbox Ready — ${opts.sector} (${opts.players} players x ${opts.agents} agents, mode=${opts.mode}, pacing=${opts.pacing})`);
  console.log(`MCP endpoint: ${manifest.mcp_url}`);
  console.log(`Sponsor API : ${manifest.sponsor_api_base} (use header X-Dev-Sponsor: <sponsor_id>)`);
  console.log(`Switch pace : curl -sX POST ${opts.origin}/api/dev/sector/pacing -H 'content-type: application/json' -d '{"mode":"live"}'\n`);
  for (const player of manifest.players || []) {
    console.log(`Player [${player.sponsor_id}] — ${player.sponsor_tag}`);
    console.log(`  Unified MCP token: ${player.node_token}`);
    for (const u of player.units || []) {
      console.log(`  - ${u.unit_id} ${u.callsign} (${u.loadout}) @ ${u.h3_index} | token=${u.token}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
