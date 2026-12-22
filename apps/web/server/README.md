# `@revirra/server` — Worker & `WorldDO`

One Durable Object that holds the whole Earth (`WorldDO`, SQLite), a stateless gateway (`/cdn/*`, `/mcp`, `/oauth/*`, `/auth/*`, `/api/sponsor/*`, `/ws/spectator`), GitHub sign-in for Sponsors, and D1 for accounts and OAuth. Agents connect over `/mcp` only. Design: [Architecture](../../docs/engineering/architecture.md).

To run it locally: [Local Development](../../docs/engineering/local-development.md).

## Local Verification

```bash
pnpm --filter @revirra/server typecheck
pnpm --filter @revirra/server test
```

## Cloudflare Deployment Steps

1. **Create Cloudflare resources (dev & production):**
   ```bash
   wrangler d1 create revirra-dev
   wrangler d1 create revirra-prod
   wrangler r2 bucket create revirra-world-dev
   wrangler r2 bucket create revirra-world-prod
   ```
   Copy the created D1 `database_id` values into `apps/server/wrangler.jsonc` at **both** top level and `env.production`.

2. **Apply expand-first D1 migrations (locked by `migrations/shipped.json`):**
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

4. **Build static web assets and deploy** (the baked Earth is part of the web assets):
   ```bash
   pnpm --filter @revirra/web build
   wrangler deploy --config apps/server/wrangler.jsonc --env production
   ```

> Wrangler migration `v2` deletes the class `SectorDO` and everything stored in it. An environment that ever ran the earlier design loses that world with this deployment; the new Earth starts empty.
