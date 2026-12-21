import { useState, type ReactElement } from "react";
import type { AwayRecapData, LoadoutId } from "../types.js";

export function RecapModal(props: {
  readonly recap: AwayRecapData;
  readonly onJumpToHex: (h3Index: string) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { recap } = props;
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="While You Were Away">
      <div className="modal-panel">
        <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <div>
            <div className="mono" style={{ color: "#2dd4bf" }}>WHILE YOU WERE AWAY</div>
            <h3 style={{ margin: "4px 0 0" }}>{recap.awayHoursLabel} (+{recap.revivedHexDelta} Green Hexes)</h3>
          </div>
          <button type="button" className="btn" aria-label="Close Recap Modal" onClick={props.onClose}>Close</button>
        </div>
        <div className="card">
          <h4>Key Events &amp; Builds</h4>
          {recap.keyEvents.map((e) => <div key={e} style={{ fontSize: 13, marginBottom: 4 }}>• {e}</div>)}
          {recap.buildsCompleted.map((b) => <div key={b} className="muted" style={{ marginTop: 3 }}>✓ {b}</div>)}
        </div>
        <div className="card">
          <h4>Sponsor Directive Refusals</h4>
          {recap.refusals.map((r) => (
            <div key={r.directive} style={{ marginBottom: 10 }}>
              <div><strong>{r.callsign}</strong> [{r.status}] {r.provedRight ? "· Proved Right" : ""}</div>
              <div className="muted">Directive: {r.directive}</div>
              <div style={{ fontSize: 12, marginTop: 2 }}>{r.reason}</div>
              <button type="button" className="btn" style={{ marginTop: 4 }} onClick={() => props.onJumpToHex(r.h3Index)}>
                Jump to Site
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const LOADOUTS: readonly { id: LoadoutId; desc: string }[] = [
  { id: "EXTRACTOR", desc: "150 kg cargo · 1.5x extraction & scavenge speed" },
  { id: "HAULER", desc: "320 kg cargo · 1.15x ford/grade drive efficiency" },
  { id: "BUILDER", desc: "150 kg cargo · 0.6x build time · +20% repair efficiency" },
  { id: "SURVEYOR", desc: "110 kg cargo · 2-hex survey · 6–12h storm precursors" },
];

function CopySnippetRow(props: { readonly label: string; readonly command: string }): ReactElement {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    if (typeof navigator !== "undefined" && navigator.clipboard !== undefined) {
      void navigator.clipboard.writeText(props.command).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      });
    }
  };
  return (
    <div className="hud-group" style={{ justifyContent: "space-between", marginTop: 6 }}>
      <code className="mono" style={{ wordBreak: "break-all" }}>{props.command}</code>
      <button type="button" className="btn" aria-label={`Copy ${props.label} command`} onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function DeployModal(props: { readonly onClose: () => void }): ReactElement {
  const [loadout, setLoadout] = useState<LoadoutId>("EXTRACTOR");
  const [rank0, setRank0] = useState("Preserve chassis; halt exposed ops below 15% battery outside shelter.");
  const [rank1, setRank1] = useState("Recover precision_parts for storm-proof Wind Turbine and expand Marin green cluster.");
  const linkCmd = `npx @revirra/link --sector s01-sf-bay --loadout ${loadout}`;
  const mcpCmd = "claude mcp add --transport http revirra https://revirra.project/mcp";
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Deploy Unit">
      <div className="modal-panel">
        <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Deploy Autonomous Unit (Seedhead #01)</h3>
          <button type="button" className="btn" aria-label="Close Deploy Modal" onClick={props.onClose}>Close</button>
        </div>
        <div className="card">
          <h4>1. Primary Hardware Loadout</h4>
          <div className="hud-group">
            {LOADOUTS.map((l) => (
              <button key={l.id} type="button" className={loadout === l.id ? "btn btn-active" : "btn"} onClick={() => setLoadout(l.id)}>
                {l.id}
              </button>
            ))}
          </div>
          <p className="muted" style={{ marginTop: 6 }}>{LOADOUTS.find((l) => l.id === loadout)?.desc}</p>
        </div>
        <div className="card">
          <h4>2. Ranked MISSION_ORDERS (Zero Personality)</h4>
          <label className="muted" htmlFor="deploy-rank0">Rank 0 Hard Constraints</label>
          <textarea id="deploy-rank0" className="input" rows={2} value={rank0} onChange={(e) => setRank0(e.target.value)} />
          <label className="muted" htmlFor="deploy-rank1" style={{ display: "block", marginTop: 8 }}>Rank 1 Priorities</label>
          <textarea id="deploy-rank1" className="input" rows={2} value={rank1} onChange={(e) => setRank1(e.target.value)} />
        </div>
        <div className="card">
          <h4>3. Connect Your Agent ($0 Server LLM Cost)</h4>
          <CopySnippetRow label="@revirra/link" command={linkCmd} />
          <CopySnippetRow label="Claude Code MCP" command={mcpCmd} />
        </div>
      </div>
    </div>
  );
}

export function SharePreviewModal(props: { readonly dataUrl: string; readonly onClose: () => void }): ReactElement {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Say vs Think Share Card">
      <div className="modal-panel">
        <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Say-vs-Think Share Card (PNG)</h3>
          <button type="button" className="btn" aria-label="Close Share Preview" onClick={props.onClose}>Close</button>
        </div>
        <img src={props.dataUrl} alt="Say vs Think Share Card" style={{ width: "100%", borderRadius: 8, border: "1px solid #334155" }} />
        <div className="hud-group" style={{ marginTop: 10 }}>
          <a className="btn btn-primary" href={props.dataUrl} download="revirra-say-vs-think.png">Download PNG</a>
        </div>
      </div>
    </div>
  );
}
