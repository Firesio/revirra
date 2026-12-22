import { rename, rmdir } from "node:fs/promises";
import path from "node:path";
import type { Config } from "@react-router/dev/config";

/** Cloudflare's `404-page` handling serves `404.html`, while the prerender writes `404/index.html`. */
async function placeNotFoundPage(buildDirectory: string): Promise<void> {
  const client = path.join(buildDirectory, "client");
  await rename(path.join(client, "404", "index.html"), path.join(client, "404.html"));
  await rmdir(path.join(client, "404"));
}

export default {
  buildDirectory: "dist",
  ssr: true,
  prerender: ["/", "/play", "/404"],
  buildEnd: ({ reactRouterConfig }) => placeNotFoundPage(reactRouterConfig.buildDirectory),
} satisfies Config;
