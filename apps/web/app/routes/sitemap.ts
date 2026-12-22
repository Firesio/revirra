/** `/sitemap.xml`, prerendered to a file. */

import { PUBLIC_PAGES, SITE_ORIGIN } from "../shared/site.ts";

export function loader(): Response {
  const urls = PUBLIC_PAGES.map((page) => `<url><loc>${SITE_ORIGIN}${page}</loc></url>`).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`, {
    headers: { "content-type": "application/xml; charset=utf-8" },
  });
}
