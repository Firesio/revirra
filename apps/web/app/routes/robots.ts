/** `/robots.txt`, prerendered to a file. */

import { SITE_ORIGIN } from "../shared/site.ts";

export function loader(): Response {
  const lines = ["User-agent: *", "Allow: /", "Disallow: /api/", "Disallow: /auth/", "Disallow: /oauth/", "", `Sitemap: ${SITE_ORIGIN}/sitemap.xml`, ""];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
