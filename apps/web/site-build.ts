/** The last step of the build: check the prerendered pages and write their security headers. */

import { createHash } from "node:crypto";
import { appendFile, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PUBLIC_PAGES, SITE_ORIGIN } from "./app/shared/site.ts";
import { inlineScripts, securityHeaders, siteFaults } from "./site-checks.ts";

/** Cloudflare ignores a longer line in `_headers`. */
const MAX_HEADER_LINE = 2000;

const pageFile = (page: string): string => (page === "/404" ? "404.html" : path.join(page, "index.html"));

async function readPages(client: string): Promise<Record<string, string>> {
  const pages = [...PUBLIC_PAGES, "/404"];
  return Object.fromEntries(await Promise.all(pages.map(async (page) => [page, await readFile(path.join(client, pageFile(page)), "utf8")])));
}

export async function finishSite(client: string): Promise<void> {
  const pages = await readPages(client);
  const sitemap = await readFile(path.join(client, "sitemap.xml"), "utf8");
  const files = new Set((await readdir(client, { recursive: true })).map((file) => `/${file}`));
  const faults = siteFaults({ pages, sitemap, files }, SITE_ORIGIN, PUBLIC_PAGES);
  if (faults.length > 0) throw new Error(`The public pages are broken:\n${faults.join("\n")}`);
  const hashes = new Set(Object.values(pages).flatMap(inlineScripts).map((code) => createHash("sha256").update(code).digest("base64")));
  const headers = securityHeaders([...hashes]);
  if (headers.split("\n").some((line) => line.length > MAX_HEADER_LINE)) throw new Error("The content security policy is too long for _headers");
  await appendFile(path.join(client, "_headers"), headers);
}
