import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { SITE_ORIGIN } from "../../app/shared/site.ts";
import { inlineScripts, securityHeaders, siteFaults, type SiteFiles } from "../../site-checks.ts";

const ORIGIN = "https://example.test";

const page = (address: string, body = ""): string =>
  `<title>T</title><meta name="description" content="D"/><link rel="canonical" href="${ORIGIN}${address}"/>${body}`;

const site = (home: string, sitemap = `<loc>${ORIGIN}/</loc>`): SiteFiles => ({
  pages: { "/": home, "/404": `<title>T</title><meta name="description" content="D"/>` },
  sitemap,
  files: new Set(["/a.png"]),
});

test("a sound site has no faults", () => {
  expect(siteFaults(site(page("/", `<a href="/">x</a><img src="/a.png"><a href="/auth/login?x=1">y</a>`)), ORIGIN, ["/"])).toEqual([]);
});

test("script files, missing tags, dead links and a wrong sitemap are faults", () => {
  const faults = siteFaults(site(`<script type="module" src="/a.js"></script><a href="/gone">x</a>`, ""), ORIGIN, ["/"]);
  expect(faults.join("\n")).toMatch(/loads a script file[\s\S]*no title[\s\S]*no description[\s\S]*no canonical[\s\S]*\/gone[\s\S]*sitemap/);
});

test("the policy lists a hash for each inline script and never allows any inline script", () => {
  expect(inlineScripts(`<script>a()</script><script src="/x.js"></script>`)).toEqual(["a()"]);
  const headers = securityHeaders(["abc="]);
  expect(headers).toContain("script-src 'self' 'sha256-abc=';");
  expect(headers).not.toMatch(/script-src[^;]*unsafe/);
});

test("the site's address is the production origin of the Worker", () => {
  const config = readFileSync(path.resolve(import.meta.dirname, "../../wrangler.jsonc"), "utf8");
  expect(config).toContain(`"PUBLIC_ORIGIN": "${SITE_ORIGIN}"`);
});
