import { useState, type ReactElement } from "react";
import { postSponsorDeploy } from "../data-client.js";
import type { LoadoutId } from "../types.js";

const LOADOUTS: readonly { id: LoadoutId; label: string; desc: string }[] = [
  { id: "EXTRACTOR", label: "Extractor", desc: "150 kg cargo · fast ore & salvage rigs" },
  { id: "HAULER", label: "Hauler", desc: "320 kg cargo · long-range supply transport" },
  { id: "BUILDER", label: "Builder", desc: "150 kg cargo · rapid construction & repair" },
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
      <code className="mono" style={{ flex: 1, wordBreak: "break-all", background: "#040d18", padding: "6px 8px", borderRadius: 7 }}>{props.command}</code>
      <button type="button" className="btn" aria-label={`Copy ${props.label}`} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

function DeployFormBody(props: {
  readonly loadout: LoadoutId; readonly hostingMode: "mcp" | "house"; readonly callsign: string; readonly rank0: string; readonly rank1: string;
  readonly err: string | null; readonly launching: boolean;
  readonly onLoadout: (l: LoadoutId) => void; readonly onHostingMode: (m: "mcp" | "house") => void; readonly onCallsign: (v: string) => void;
  readonly onRank0: (v: string) => void; readonly onRank1: (v: string) => void; readonly onLaunch: () => void;
}): ReactElement {
  return (
    <>
      <div className="card">
        <h4>1. AI Brain Mode</h4>
        <div className="chip-row">
          <button type="button" className={props.hostingMode === "mcp" ? "btn btn-active" : "btn"} onClick={() => props.onHostingMode("mcp")}>Claude Code / MCP</button>
          <button type="button" className={props.hostingMode === "house" ? "btn btn-active" : "btn"} onClick={() => props.onHostingMode("house")}>Cloud AI (24/7)</button>
        </div>
        <p className="muted" style={{ margin: "6px 0 0" }}>{props.hostingMode === "house" ? "Runs autonomously on server Workers AI 24/7 — zero setup." : "Get a ready-to-paste Claude Code MCP command + PAT token."}</p>
      </div>
      <div className="card">
        <h4>2. Chassis Role</h4>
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
  readonly label: string; readonly mode: "mcp" | "house"; readonly token?: string; readonly mcpUrl: string;
}

function LaunchedPanel(props: { readonly info: LaunchedInfo; readonly origin: string; readonly sectorId: string; readonly loadout: LoadoutId }): ReactElement {
  const { info } = props;
  if (info.mode === "house") {
    return <div className="card"><h4 style={{ color: "#5eead4" }}>Drop-Pod Deployed: {info.label}</h4><p className="muted" style={{ margin: "6px 0 0" }}>Autonomous Cloud AI (24/7) active — your bot will move, survey, and build automatically!</p></div>;
  }
  const mcpCmd = info.token ? `claude mcp add --transport http revirra ${info.mcpUrl} --header "Authorization: Bearer ${info.token}"` : `claude mcp add --transport http revirra ${info.mcpUrl}`;
  const cliCmd = info.token ? `npx @revirra/link --url ${props.origin} --token ${info.token}` : `npx @revirra/link --sector ${props.sectorId} --loadout ${props.loadout}`;
  return (
    <div className="card">
      <h4 style={{ color: "#5eead4" }}>Drop-Pod Deployed: {info.label}</h4>
      <p className="muted" style={{ margin: "4px 0 6px" }}><strong>Option A — Claude Code (Session MCP):</strong></p>
      <div className="muted" style={{ fontSize: 11.5 }}>1. Add server{info.token ? " with your issued unit token" : ""}:</div>
      <CopySnippetRow label="Claude MCP" command={mcpCmd} />
      <div className="muted" style={{ fontSize: 11.5, marginTop: 8 }}>2. Inside Claude Code, run:</div>
      <CopySnippetRow label="Cold Boot" command="/mcp__revirra__cold_boot" />
      <p className="muted" style={{ margin: "12px 0 4px" }}><strong>Option B — 24/7 Local / BYOK Daemon (WebSocket push):</strong></p>
      <CopySnippetRow label="CLI Daemon" command={cliCmd} />
    </div>
  );
}

export function DeployModal(props: { readonly sectorId: string; readonly onDeployed: () => void; readonly onClose: () => void }): ReactElement {
  const [loadout, setLoadout] = useState<LoadoutId>("BUILDER");
  const [hostingMode, setHostingMode] = useState<"mcp" | "house">("mcp");
  const [callsign, setCallsign] = useState("");
  const [rank0, setRank0] = useState("Preserve chassis above 15% battery outside shelter.");
  const [rank1, setRank1] = useState("Expand clean power and revive acid-scarred soil.");
  const [launching, setLaunching] = useState(false);
  const [launched, setLaunched] = useState<LaunchedInfo | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://revirra.org";
  const launch = async (): Promise<void> => {
    setLaunching(true); setErr(null);
    const res = await postSponsorDeploy(props.sectorId, { loadout, hosting_mode: hostingMode, rank0, rank1, callsign: callsign.trim() || undefined });
    setLaunching(false);
    if (res.ok) { setLaunched({ label: res.callsign ?? (callsign.trim() || loadout), mode: hostingMode, token: res.token, mcpUrl: res.mcpUrl ?? `${origin}/mcp` }); props.onDeployed(); }
    else setErr(res.status === 401 ? "Sign in required on production to launch units." : "Could not launch drop-pod.");
  };
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Deploy Unit" onClick={props.onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Launch Drop-Pod ({props.sectorId})</h3>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
        {launched ? <LaunchedPanel info={launched} origin={origin} sectorId={props.sectorId} loadout={loadout} /> : <DeployFormBody loadout={loadout} hostingMode={hostingMode} callsign={callsign} rank0={rank0} rank1={rank1} err={err} launching={launching} onLoadout={setLoadout} onHostingMode={setHostingMode} onCallsign={setCallsign} onRank0={setRank0} onRank1={setRank1} onLaunch={() => void launch()} />}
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
