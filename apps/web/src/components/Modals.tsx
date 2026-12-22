import { useState, type ReactElement } from "react";
import { postSponsorDeploy } from "../data-client.js";
import type { LoadoutId } from "../types.js";

export type McpMode = "multi_core" | "unified_detachment";

const LOADOUTS: readonly { id: LoadoutId; label: string; desc: string }[] = [
  { id: "EXTRACTOR", label: "Extractor", desc: "150 kg cargo · fast ore & salvage rigs" },
  { id: "HAULER", label: "Hauler", desc: "320 kg cargo · long-range supply & tow" },
  { id: "BUILDER", label: "Builder", desc: "150 kg cargo · rapid construction & refits" },
  { id: "SURVEYOR", label: "Surveyor", desc: "110 kg cargo · wide radar & storm warnings" },
];

function CopySnippetRow(props: { readonly label: string; readonly command: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    if (typeof navigator !== "undefined" && navigator.clipboard !== undefined) {
      void navigator.clipboard.writeText(props.command).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); });
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6 }}>
      <code className="mono" style={{ flex: 1, wordBreak: "break-all", background: "#040d18", padding: "6px 8px", borderRadius: 7, fontSize: 10.5 }}>{props.command}</code>
      <button type="button" className="btn" aria-label={`Copy ${props.label}`} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

function DetachmentSlotHeader(props: { readonly activeUnits: number; readonly maxUnits: number }): ReactElement {
  const full = props.activeUnits >= props.maxUnits;
  return (
    <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 11px" }}>
      <div>
        <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>LEO Node Detachment</div>
        <div className="muted" style={{ fontSize: 11 }}>Choose any chassis role freely per slot.</div>
      </div>
      <span className={full ? "pill pill-warn mono" : "pill pill-green mono"}>{props.activeUnits} / {props.maxUnits} slots</span>
    </div>
  );
}

function McpModeCard(props: { readonly mcpMode: McpMode; readonly onMcpMode: (m: McpMode) => void }): ReactElement {
  return (
    <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid rgba(148, 163, 184, 0.18)" }}>
      <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>MCP Token Mode</div>
      <div className="chip-row">
        <button type="button" className={props.mcpMode === "multi_core" ? "btn btn-active" : "btn"} onClick={() => props.onMcpMode("multi_core")}>
          Multi-Core (1 token / unit)
        </button>
        <button type="button" className={props.mcpMode === "unified_detachment" ? "btn btn-active" : "btn"} onClick={() => props.onMcpMode("unified_detachment")}>
          Unified Detachment (1 token / all 4 units)
        </button>
      </div>
      <p className="muted" style={{ margin: "5px 0 0", fontSize: 11 }}>
        {props.mcpMode === "unified_detachment"
          ? "One Node token orchestrates all 4 of your chassis from a single MCP session."
          : "Each unit gets its own isolated token and independent AI session."}
      </p>
    </div>
  );
}

interface DeployFormProps {
  readonly activeUnits: number; readonly maxUnits: number;
  readonly loadout: LoadoutId; readonly hostingMode: "mcp" | "house"; readonly mcpMode: McpMode;
  readonly callsign: string; readonly rank0: string; readonly rank1: string;
  readonly err: string | null; readonly launching: boolean;
  readonly onLoadout: (l: LoadoutId) => void; readonly onHostingMode: (m: "mcp" | "house") => void;
  readonly onMcpMode: (m: McpMode) => void; readonly onCallsign: (v: string) => void;
  readonly onRank0: (v: string) => void; readonly onRank1: (v: string) => void; readonly onLaunch: () => void;
}

function DeployFormBody(props: DeployFormProps): ReactElement {
  return (
    <>
      <DetachmentSlotHeader activeUnits={props.activeUnits} maxUnits={props.maxUnits} />
      <div className="card">
        <h4>1. AI Brain Mode</h4>
        <div className="chip-row">
          <button type="button" className={props.hostingMode === "mcp" ? "btn btn-active" : "btn"} onClick={() => props.onHostingMode("mcp")}>Claude Code / Cursor MCP</button>
          <button type="button" className={props.hostingMode === "house" ? "btn btn-active" : "btn"} onClick={() => props.onHostingMode("house")}>Cloud AI (24/7)</button>
        </div>
        {props.hostingMode === "mcp" ? <McpModeCard mcpMode={props.mcpMode} onMcpMode={props.onMcpMode} /> : (
          <p className="muted" style={{ margin: "6px 0 0" }}>Runs autonomously on server Workers AI 24/7 — zero setup.</p>
        )}
      </div>
      <div className="card">
        <h4>2. Chassis Role (Free Choice)</h4>
        <div className="chip-row">{LOADOUTS.map((l) => <button key={l.id} type="button" className={props.loadout === l.id ? "btn btn-active" : "btn"} onClick={() => props.onLoadout(l.id)}>{l.label}</button>)}</div>
        <p className="muted" style={{ margin: "6px 0 0" }}>{LOADOUTS.find((l) => l.id === props.loadout)?.desc}</p>
      </div>
      <div className="card">
        <h4>3. Callsign &amp; Core Directives</h4>
        <input className="input" style={{ marginBottom: 8 }} placeholder="Optional callsign (e.g. AURORA-05)" value={props.callsign} onChange={(e) => props.onCallsign(e.target.value)} />
        <label className="muted" htmlFor="deploy-r0">Safety Rule</label>
        <textarea id="deploy-r0" className="input" rows={2} value={props.rank0} onChange={(e) => props.onRank0(e.target.value)} />
        <label className="muted" htmlFor="deploy-r1" style={{ display: "block", marginTop: 8 }}>Primary Mission</label>
        <textarea id="deploy-r1" className="input" rows={2} value={props.rank1} onChange={(e) => props.onRank1(e.target.value)} />
      </div>
      {props.err ? <div className="pill pill-warn" style={{ marginBottom: 8, width: "100%" }}>{props.err}</div> : null}
      <button type="button" className="btn btn-primary" style={{ width: "100%" }} disabled={props.launching} onClick={props.onLaunch}>{props.launching ? "Launching Drop-Pod..." : "🚀 Launch Drop-Pod"}</button>
    </>
  );
}

interface LaunchedInfo {
  readonly label: string; readonly mode: "mcp" | "house"; readonly mcpMode: McpMode;
  readonly token?: string; readonly mcpUrl: string;
}

function buildCursorJson(mcpUrl: string, token: string | undefined, mcpMode: McpMode): string {
  const modeParam = mcpMode === "unified_detachment" ? "?mode=detachment" : "";
  const url = `${mcpUrl}${modeParam}`;
  const header = token ? `, "headers": { "Authorization": "Bearer ${token}" }` : "";
  return `{"mcpServers":{"revirra":{"url":"${url}"${header}}}}`;
}

function LaunchedPanel(props: { readonly info: LaunchedInfo; readonly origin: string; readonly sectorId: string; readonly loadout: LoadoutId }): ReactElement {
  const { info } = props;
  if (info.mode === "house") {
    return <div className="card"><h4 style={{ color: "#5eead4" }}>Drop-Pod Deployed: {info.label}</h4><p className="muted" style={{ margin: "6px 0 0" }}>Autonomous Cloud AI (24/7) active — your bot will move, survey, and build automatically!</p></div>;
  }
  const urlWithMode = info.mcpMode === "unified_detachment" ? `${info.mcpUrl}?mode=detachment` : info.mcpUrl;
  const mcpCmd = info.token ? `claude mcp add --transport http revirra ${urlWithMode} --header "Authorization: Bearer ${info.token}"` : `claude mcp add --transport http revirra ${urlWithMode}`;
  const cursorCfg = buildCursorJson(info.mcpUrl, info.token, info.mcpMode);
  const cliCmd = info.token ? `npx @revirra/link --url ${props.origin} --token ${info.token}` : `npx @revirra/link --sector ${props.sectorId} --loadout ${props.loadout}`;
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h4 style={{ color: "#5eead4", margin: 0 }}>Drop-Pod Deployed: {info.label}</h4>
        <span className="pill pill-green mono">{info.mcpMode === "unified_detachment" ? "Unified 4-Unit" : "Multi-Core"}</span>
      </div>
      <p className="muted" style={{ margin: "8px 0 4px" }}><strong>Option A — Claude Code (HTTP MCP):</strong></p>
      <CopySnippetRow label="Claude MCP" command={mcpCmd} />
      <p className="muted" style={{ margin: "10px 0 4px" }}><strong>Option B — Cursor (`.cursor/mcp.json`):</strong></p>
      <CopySnippetRow label="Cursor Config" command={cursorCfg} />
      <p className="muted" style={{ margin: "10px 0 4px" }}><strong>Option C — 24/7 Local / BYOK Daemon:</strong></p>
      <CopySnippetRow label="CLI Daemon" command={cliCmd} />
    </div>
  );
}

export function DeployModal(props: {
  readonly sectorId: string; readonly activeUnits?: number; readonly maxUnits?: number;
  readonly onDeployed: () => void; readonly onClose: () => void;
}): ReactElement {
  const [loadout, setLoadout] = useState<LoadoutId>("BUILDER");
  const [hostingMode, setHostingMode] = useState<"mcp" | "house">("mcp");
  const [mcpMode, setMcpMode] = useState<McpMode>("multi_core");
  const [callsign, setCallsign] = useState("");
  const [rank0, setRank0] = useState("Preserve chassis above 15% battery outside shelter.");
  const [rank1, setRank1] = useState("Expand clean power and revive acid-scarred soil.");
  const [launching, setLaunching] = useState(false);
  const [launched, setLaunched] = useState<LaunchedInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://revirra.org";
  const maxUnits = props.maxUnits ?? 4;
  const activeUnits = props.activeUnits ?? 0;
  const launch = async (): Promise<void> => {
    setLaunching(true); setErr(null);
    const res = await postSponsorDeploy(props.sectorId, { loadout, hosting_mode: hostingMode, mcp_mode: mcpMode, rank0, rank1, callsign: callsign.trim() || undefined });
    setLaunching(false);
    if (res.ok) { setLaunched({ label: res.callsign ?? (callsign.trim() || loadout), mode: hostingMode, mcpMode, token: res.token, mcpUrl: res.mcpUrl ?? `${origin}/mcp` }); props.onDeployed(); }
    else setErr(res.status === 401 ? "Sign in required on production to launch units." : "Could not launch drop-pod.");
  };
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Deploy Unit" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Launch Drop-Pod ({props.sectorId})</h3>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        {launched ? <LaunchedPanel info={launched} origin={origin} sectorId={props.sectorId} loadout={loadout} /> : (
          <DeployFormBody activeUnits={activeUnits} maxUnits={maxUnits} loadout={loadout} hostingMode={hostingMode} mcpMode={mcpMode} callsign={callsign} rank0={rank0} rank1={rank1} err={err} launching={launching} onLoadout={setLoadout} onHostingMode={setHostingMode} onMcpMode={setMcpMode} onCallsign={setCallsign} onRank0={setRank0} onRank1={setRank1} onLaunch={() => void launch()} />
        )}
      </div>
    </div>
  );
}

export function SharePreviewModal(props: { readonly dataUrl: string; readonly onClose: () => void }): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Share Card" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Say-vs-Think Card</h3>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        <img src={props.dataUrl} alt="Say vs Think Share Card" style={{ width: "100%", borderRadius: 10, border: "1px solid #334155" }} />
        <div style={{ marginTop: 10 }}>
          <a className="btn btn-primary" href={props.dataUrl} download="revirra-say-vs-think.png">Download PNG</a>
        </div>
      </div>
    </div>
  );
}
