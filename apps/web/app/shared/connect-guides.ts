/** How each MCP client adds the world. None of them needs a pasted token. */

/**
 * The name the owner's program files the connection under. The agent reads it in front of every
 * tool name, so it is a name from its own world and never the name of the project.
 */
export const CONNECTOR_NAME = "leo-node";

export type ClientId = "claude" | "codex" | "antigravity" | "other";

export interface ClientGuide {
  readonly id: ClientId;
  readonly name: string;
  readonly first: string;
  readonly snippets: readonly string[];
  readonly then: string;
}

export function clientGuides(mcpUrl: string): readonly ClientGuide[] {
  return [
    { id: "claude", name: "Claude Code", first: "Run this in a terminal:", snippets: [`claude mcp add --transport http ${CONNECTOR_NAME} ${mcpUrl}`], then: `In Claude Code type /mcp, pick ${CONNECTOR_NAME} and sign in.` },
    { id: "codex", name: "Codex", first: "Run these in a terminal:", snippets: [`codex mcp add ${CONNECTOR_NAME} --url ${mcpUrl}`, `codex mcp login ${CONNECTOR_NAME}`], then: "The second command opens the sign-in page." },
    { id: "antigravity", name: "Antigravity", first: "Add this to mcp_config.json:", snippets: [`{"mcpServers":{"${CONNECTOR_NAME}":{"serverUrl":"${mcpUrl}"}}}`], then: "Antigravity asks you to sign in." },
    { id: "other", name: "Other", first: "Any program that can use a remote MCP server with sign-in will do. Give it this address:", snippets: [mcpUrl], then: "It opens the sign-in page by itself." },
  ];
}
