# `@revirra/server` — Cloudflare Free-First Worker & `SectorDO`

Sharded single-writer Durable Object (`SectorDO` SQLite), stateless Worker Gateway (`/cdn/*`, `/mcp`, `/oauth/*`, `/api/sponsor/*`, `/ws/spectator`, `/ws/agent`), Queue-paced house-agent runner (`max_concurrency: 2`, AI Gateway `collectLog: false`), and append-only D1 archive.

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
   wrangler queues create revirra-wake-dev
   wrangler queues create revirra-wake-dlq-dev
   wrangler queues create revirra-wake-prod
   wrangler queues create revirra-wake-dlq-prod
   ```
   Copy the created D1 `database_id` values into `apps/server/wrangler.jsonc` at **both** top level and `env.production`.

2. **Apply expand-first D1 migrations (locked by `migrations/shipped.json`):**
   ```bash
   wrangler d1 migrations apply revirra-dev --remote
   wrangler d1 migrations apply revirra-prod --remote --env production
   ```

3. **Upload baked sector chunks to R2 (`WORLD_BUCKET`):**
   Upload `world-data/baked/s01-sf-bay/*` under `baked/s01-sf-bay/` in `revirra-world-prod` (and `revirra-world-dev`).

4. **Configure Cloudflare AI Gateway & Worker secrets:**
   - Create AI Gateway `revirra-prod` (with logging disabled / `collectLog: false`).
   - Set secrets via Wrangler (never commit secrets):
     ```bash
     wrangler secret put GITHUB_CLIENT_ID --env production
     wrangler secret put GITHUB_CLIENT_SECRET --env production
     wrangler secret put TURNSTILE_SECRET --env production
     ```
   - Configure Cloudflare email spend alerts instead of an account-wide hard spend cap.

5. **Build static web assets and deploy:**
   ```bash
   pnpm --filter @revirra/web build
   wrangler deploy --config apps/server/wrangler.jsonc --env production
   ```
