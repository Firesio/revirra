/** What every build of the public pages must hold, and the content security policy that fits it. */

export interface SiteFiles {
  /** Built pages by path; the 404 page is `/404`. */
  readonly pages: Readonly<Record<string, string>>;
  readonly sitemap: string;
  /** Paths of every other file the site serves. */
  readonly files: ReadonlySet<string>;
}

/** Answered by the Worker, not by a file. */
const WORKER_PREFIXES = ["/api/", "/auth/", "/oauth/", "/cdn/", "/mcp", "/ws/", "/s/"];

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;

export function inlineScripts(html: string): string[] {
  return [...html.matchAll(INLINE_SCRIPT)].map((match) => match[1] ?? "").filter((code) => code.length > 0);
}

/** Only `/play` runs scripts from files. */
function scriptFaults(page: string, html: string): string[] {
  const loadsFiles = /<script[^>]*\ssrc=|<link[^>]*rel="modulepreload"|<script[^>]*type="module"/.test(html);
  return page !== "/play" && loadsFiles ? [`${page} loads a script file`] : [];
}

function metaFaults(page: string, html: string, origin: string): string[] {
  const wanted: [string, boolean][] = [
    ["title", /<title>[^<]+<\/title>/.test(html)],
    ["description", /<meta name="description" content="[^"]+"/.test(html)],
    ["canonical", page === "/404" || html.includes(`<link rel="canonical" href="${origin}${page}"/>`)],
  ];
  return wanted.filter(([, found]) => !found).map(([name]) => `${page} has no ${name}`);
}

function linkFaults(page: string, html: string, site: SiteFiles): string[] {
  const links = [...html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)].map((match) => match[1] ?? "");
  const known = (link: string): boolean => link in site.pages || site.files.has(link) || WORKER_PREFIXES.some((p) => link.startsWith(p));
  return links.filter((link) => !known(link)).map((link) => `${page} links to ${link}, which does not exist`);
}

function sitemapFaults(sitemap: string, expected: readonly string[]): string[] {
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1] ?? "");
  return listed.join() === expected.join() ? [] : [`sitemap lists ${listed.join()} instead of ${expected.join()}`];
}

export function siteFaults(site: SiteFiles, origin: string, publicPages: readonly string[]): string[] {
  const perPage = Object.entries(site.pages).flatMap(([page, html]) => [...scriptFaults(page, html), ...metaFaults(page, html, origin), ...linkFaults(page, html, site)]);
  return [...perPage, ...sitemapFaults(site.sitemap, publicPages.map((page) => `${origin}${page}`))];
}

/** `_headers` rule for every page: inline scripts run only if their hash is listed. */
export function securityHeaders(hashes: readonly string[]): string {
  const scripts = ["'self'", ...[...hashes].sort().map((hash) => `'sha256-${hash}'`)].join(" ");
  const policy = [
    "default-src 'self'", `script-src ${scripts}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
  const rules = [
    `Content-Security-Policy: ${policy}`, "Strict-Transport-Security: max-age=31536000", "X-Content-Type-Options: nosniff",
    "X-Frame-Options: DENY", "Referrer-Policy: strict-origin-when-cross-origin", "Permissions-Policy: camera=(), microphone=(), geolocation=()",
  ];
  return `\n# Written by the build.\n/*\n${rules.map((rule) => `  ${rule}`).join("\n")}\n`;
}
