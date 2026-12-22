import { useState, type ReactElement } from "react";
import { postDevSandbox, postDevSandboxSpawn } from "../data-client.js";

interface SandboxUnitCred {
  readonly unit_id: string;
  readonly callsign: string;
  readonly loadout: string;
  readonly token: string;
}

interface SandboxPlayerCred {
  readonly sponsor_id: string;
  readonly sponsor_tag: string;
  readonly node_id: string;
  readonly node_token: string;
  readonly units: readonly SandboxUnitCred[];
}

const TRUST_IDS = ["mars-trust", "ceres-syndicate", "l5-coalition", "jovian-compact", "luna-archive", "vesta-foundry"] as const;
const LOADOUTS = ["SURVEYOR", "EXTRACTOR", "HAULER", "BUILDER"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseUnitCred(raw: unknown): SandboxUnitCred | null {
  if (!isRecord(raw)) return null;
  const unitId = raw["unit_id"];
  const token = raw["token"];
  if (typeof unitId !== "string" || typeof token !== "string") return null;
  return {
    unit_id: unitId,
    callsign: typeof raw["callsign"] === "string" ? raw["callsign"] : unitId,
    loadout: typeof raw["loadout"] === "string" ? raw["loadout"] : "SURVEYOR",
    token,
  };
}

function parsePlayers(raw: unknown): SandboxPlayerCred[] {
  if (!Array.isArray(raw)) return [];
  const out: SandboxPlayerCred[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const sponsorId = item["sponsor_id"];
    const nodeToken = item["node_token"];
    if (typeof sponsorId !== "string" || typeof nodeToken !== "string") continue;
    const units = Array.isArray(item["units"])
      ? item["units"].map(parseUnitCred).filter((u): u is SandboxUnitCred => u !== null)
      : [];
    out.push({
      sponsor_id: sponsorId,
      sponsor_tag: typeof item["sponsor_tag"] === "string" ? item["sponsor_tag"] : sponsorId,
      node_id: typeof item["node_id"] === "string" ? item["node_id"] : sponsorId,
      node_token: nodeToken,
      units,
    });
  }
  return out;
}

function PlayerCredentialsList(props: {
  readonly mcpUrl: string;
  readonly players: readonly SandboxPlayerCred[];
  readonly copiedId: string;
  readonly onCopy: (id: string, text: string) => void;
}): ReactElement {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
      {props.players.map((p) => {
        const snippet = JSON.stringify({ url: props.mcpUrl, headers: { Authorization: `Bearer ${p.node_token}` } }, null, 2);
        return (
          <div key={p.node_id} className="kv-box" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span className="mono" style={{ color: "#5eead4", fontSize: 11 }}>{p.sponsor_id}</span>
              <button type="button" className="mini-btn" onClick={() => props.onCopy(p.node_id, snippet)}>
                {props.copiedId === p.node_id ? "Copied MCP JSON" : "Copy Unified MCP"}
              </button>
            </div>
            <div className="muted" style={{ fontSize: 10.5 }}>Header: <code>X-Dev-Sponsor: {p.sponsor_id}</code> · {p.units.map((u) => `${u.callsign}(${u.loadout.slice(0, 4)})`).join(", ")}</div>
          </div>
        );
      })}
    </div>
  );
}

export interface DevSandboxModalProps {
  readonly onUpdated: () => void;
  readonly onClose: () => void;
}

function SandboxControlsBody(props: {
  readonly players: number; readonly agentsPerPlayer: number; readonly mode: "house" | "mcp" | "link";
  readonly spawnSponsor: string; readonly spawnLoadout: string; readonly busy: boolean;
  readonly onSetPlayers: (n: number) => void; readonly onSetAgents: (n: number) => void;
  readonly onSetMode: (m: "house" | "mcp" | "link") => void;
  readonly onSetSpawnSponsor: (s: string) => void; readonly onSetSpawnLoadout: (l: string) => void;
  readonly onReset: () => void; readonly onSpawn: () => void;
}): ReactElement {
  return (
    <>
      <div className="kv-grid" style={{ marginBottom: 8 }}>
        <label className="kv-box">Players (1–6)<select value={props.players} onChange={(e) => props.onSetPlayers(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="kv-box">Agents / Player<select value={props.agentsPerPlayer} onChange={(e) => props.onSetAgents(Number(e.target.value))}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="kv-box">Mode<select value={props.mode} onChange={(e) => props.onSetMode(e.target.value === "mcp" ? "mcp" : e.target.value === "link" ? "link" : "house")}><option value="house">Cloud AI 24/7</option><option value="mcp">External MCP</option><option value="link">Link WS</option></select></label>
      </div>
      <button type="button" className="btn btn-primary" style={{ width: "100%", marginBottom: 12 }} disabled={props.busy} onClick={props.onReset}>
        Clear &amp; Spawn {props.players * props.agentsPerPlayer} Agents
      </button>
      <div className="kv-box" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 11, fontWeight: 700 }}>Spawn Extra Agent</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <select value={props.spawnSponsor} onChange={(e) => props.onSetSpawnSponsor(e.target.value)}>{TRUST_IDS.map((id) => <option key={id} value={id}>{id}</option>)}</select>
          <select value={props.spawnLoadout} onChange={(e) => props.onSetSpawnLoadout(e.target.value)}>{LOADOUTS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
          <button type="button" className="btn" disabled={props.busy} onClick={props.onSpawn}>+ Spawn</button>
        </div>
      </div>
    </>
  );
}

function SandboxModalShell(props: {
  readonly players: number; readonly agentsPerPlayer: number; readonly mode: "house" | "mcp" | "link";
  readonly spawnSponsor: string; readonly spawnLoadout: string; readonly busy: boolean;
  readonly statusMsg: string; readonly mcpUrl: string; readonly creds: readonly SandboxPlayerCred[]; readonly copiedId: string;
  readonly onSetPlayers: (n: number) => void; readonly onSetAgents: (n: number) => void;
  readonly onSetMode: (m: "house" | "mcp" | "link") => void; readonly onSetSpawnSponsor: (s: string) => void;
  readonly onSetSpawnLoadout: (l: string) => void; readonly onReset: () => void; readonly onSpawn: () => void;
  readonly onCopy: (id: string, text: string) => void; readonly onClose: () => void;
}): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Localhost Dev Sandbox">
      <div className="modal-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>🧪 Localhost Dev Sandbox</h3>
          <button type="button" className="mini-btn" onClick={props.onClose}>Close</button>
        </div>
        <p className="muted" style={{ fontSize: 11.5, marginTop: 0 }}>Tool-agnostic multi-player simulator (disabled outside <code>localhost</code>). Use any MCP client, coding agent, or script with <code>X-Dev-Sponsor</code>.</p>
        <SandboxControlsBody {...props} />
        {props.statusMsg ? <div className="mono" style={{ marginTop: 8, fontSize: 11, color: "#fde047" }}>{props.statusMsg}</div> : null}
        {props.creds.length > 0 ? <PlayerCredentialsList mcpUrl={props.mcpUrl} players={props.creds} copiedId={props.copiedId} onCopy={props.onCopy} /> : null}
      </div>
    </div>
  );
}

export function DevSandboxModal(props: DevSandboxModalProps): ReactElement {
  const [players, setPlayers] = useState(3);
  const [agentsPerPlayer, setAgentsPerPlayer] = useState(2);
  const [mode, setMode] = useState<"house" | "mcp" | "link">("house");
  const [spawnSponsor, setSpawnSponsor] = useState<string>(TRUST_IDS[0]);
  const [spawnLoadout, setSpawnLoadout] = useState<string>(LOADOUTS[0]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [mcpUrl, setMcpUrl] = useState("http://localhost:8787/mcp");
  const [creds, setCreds] = useState<readonly SandboxPlayerCred[]>([]);
  const [copiedId, setCopiedId] = useState("");
  const handleReset = async (): Promise<void> => {
    setBusy(true); setStatusMsg("");
    const res = await postDevSandbox({ players, agents_per_player: agentsPerPlayer, hosting_mode: mode });
    setBusy(false);
    if (!res.ok) { setStatusMsg(`Reset failed (${String(res.status)})`); return; }
    if (typeof res.data["mcp_url"] === "string") setMcpUrl(res.data["mcp_url"]);
    setCreds(parsePlayers(res.data["players"]));
    setStatusMsg(`Reset ready: ${String(players)} players × ${String(agentsPerPlayer)} agents (${mode})`);
    props.onUpdated();
  };
  const handleSpawn = async (): Promise<void> => {
    setBusy(true); setStatusMsg("");
    const res = await postDevSandboxSpawn({ sponsor_id: spawnSponsor, loadout: spawnLoadout, hosting_mode: mode });
    setBusy(false);
    if (!res.ok) { setStatusMsg(res.status === 409 ? "Node reached 4-unit cap (409)" : `Spawn failed (${String(res.status)})`); return; }
    setStatusMsg(`Spawned ${typeof res.data["callsign"] === "string" ? res.data["callsign"] : "unit"} (${spawnLoadout}) for ${spawnSponsor}`);
    props.onUpdated();
  };
  const onCopy = (id: string, text: string): void => { void navigator.clipboard?.writeText(text); setCopiedId(id); window.setTimeout(() => setCopiedId(""), 1600); };
  return <SandboxModalShell players={players} agentsPerPlayer={agentsPerPlayer} mode={mode} spawnSponsor={spawnSponsor} spawnLoadout={spawnLoadout} busy={busy} statusMsg={statusMsg} mcpUrl={mcpUrl} creds={creds} copiedId={copiedId} onSetPlayers={setPlayers} onSetAgents={setAgentsPerPlayer} onSetMode={setMode} onSetSpawnSponsor={setSpawnSponsor} onSetSpawnLoadout={setSpawnLoadout} onReset={() => void handleReset()} onSpawn={() => void handleSpawn()} onCopy={onCopy} onClose={props.onClose} />;
}
