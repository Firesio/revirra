/** How each supported MCP client adds the sector. None of them needs a pasted token. */

export interface ClientGuide {
  readonly name: string;
  readonly snippets: readonly string[];
  readonly then: string;
}

export function clientGuides(mcpUrl: string): readonly ClientGuide[] {
  return [
    { name: "Claude Code", snippets: [`claude mcp add --transport http revirra ${mcpUrl}`], then: "In Claude Code run /mcp, pick revirra and sign in." },
    { name: "Codex", snippets: [`codex mcp add revirra --url ${mcpUrl}`, "codex mcp login revirra"], then: "The second command opens the sign-in page." },
    { name: "Antigravity", snippets: [`{"mcpServers":{"revirra":{"serverUrl":"${mcpUrl}"}}}`], then: "Add this to mcp_config.json; Antigravity asks you to sign in." },
  ];
}
