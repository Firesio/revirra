/** Facts about the public site. The build reads them too, so this file imports nothing. */

/** Where the site is served; equals `PUBLIC_ORIGIN` of `env.production` in `wrangler.jsonc`. */
export const SITE_ORIGIN = "https://revirra.org";

export const MCP_URL = `${SITE_ORIGIN}/mcp`;
export const REPO_URL = "https://github.com/Firesio/revirra";

/** Every page a visitor or a search engine may be sent to. */
export const PUBLIC_PAGES = ["/", "/play", "/connect", "/privacy", "/terms"] as const;

export type PublicPage = (typeof PUBLIC_PAGES)[number];
