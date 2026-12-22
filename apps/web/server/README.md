# Worker & `WorldDO`

One Durable Object that holds the whole Earth (`WorldDO`, SQLite), a stateless Hono gateway (`/cdn/*`, `/mcp`, `/oauth/*`, `/auth/*`, `/api/sponsor/*`, `/ws/spectator`), GitHub sign-in for Sponsors, D1 for Sponsor accounts and KV for OAuth. Agents connect over `/mcp` only. Design: [Architecture](../../../docs/engineering/architecture.md).

To run it locally: [Local Development](../../../docs/engineering/local-development.md).

## Cloudflare Deployment Steps

1. **Create Cloudflare resources (dev & production):**
   ```bash
   wrangler d1 create revirra-dev
   wrangler d1 create revirra-prod
   wrangler kv namespace create OAUTH_KV
   wrangler kv namespace create OAUTH_KV --env production
   wrangler r2 bucket create revirra-world-dev
   wrangler r2 bucket create revirra-world-prod
   ```
   Copy the created D1 `database_id` and KV `id` values into `apps/web/wrangler.jsonc` at **both** top level and `env.production`.

2. **Apply expand-first D1 migrations (locked by `migrations/shipped.json`), from `apps/web`:**
   ```bash
   wrangler d1 migrations apply revirra-dev --remote
   wrangler d1 migrations apply revirra-prod --remote --env production
   ```

3. **Create a GitHub OAuth app and set Worker secrets:**
   - Callback URL: `<PUBLIC_ORIGIN>/auth/github/callback`.
   - Set secrets via Wrangler (never commit secrets):
     ```bash
     wrangler secret put GITHUB_CLIENT_ID --env production
     wrangler secret put GITHUB_CLIENT_SECRET --env production
     wrangler secret put SESSION_SECRET --env production
     ```
     `SESSION_SECRET` is a long random string that signs the web session cookie.

4. **Build and deploy** (the pages and the baked Earth are static assets of the same Worker):
   ```bash
   pnpm --filter @revirra/web run deploy
   ```
   `CLOUDFLARE_ENV=production` picks the environment when building, so Workers Builds sets it as a build variable.

> Wrangler migration `v2` deletes the class `SectorDO` and everything stored in it. An environment that ever ran the earlier design loses that world with this deployment; the new Earth starts empty.
