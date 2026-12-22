import { rename, rmdir } from "node:fs/promises";
import path from "node:path";
import type { Config } from "@react-router/dev/config";
import { PUBLIC_PAGES } from "./app/shared/site.ts";
import { finishSite } from "./site-build.ts";

/** Cloudflare's `404-page` handling serves `404.html`, while the prerender writes `404/index.html`. */
async function placeNotFoundPage(client: string): Promise<void> {
  await rename(path.join(client, "404", "index.html"), path.join(client, "404.html"));
  await rmdir(path.join(client, "404"));
}

export default {
  buildDirectory: "dist",
  ssr: true,
  // The pages are static files: there is no server to ask for more routes.
  routeDiscovery: { mode: "initial" },
  prerender: [...PUBLIC_PAGES, "/404", "/robots.txt", "/sitemap.xml"],
  buildEnd: async ({ reactRouterConfig }) => {
    const client = path.join(reactRouterConfig.buildDirectory, "client");
    await placeNotFoundPage(client);
    await finishSite(client);
  },
} satisfies Config;
