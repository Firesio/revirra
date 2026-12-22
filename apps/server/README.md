# `@revirra/server` — Cloudflare Free-First Worker & `SectorDO`

Sharded single-writer Durable Object (`SectorDO` SQLite), stateless Worker Gateway (`/cdn/*`, `/mcp`, `/oauth/*`, `/auth/*`, `/api/sponsor/*`, `/ws/spectator`), GitHub sign-in for Sponsors, and append-only D1 archive. Agents connect over `/mcp` only.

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

3. **Upload baked sector chunks to R2** (without them a fresh sector answers `503 sector_not_ready`):
   ```bash
   node scripts/upload-world.mjs --prod
   ```

4. **Create a GitHub OAuth app and set Worker secrets:**
   - Callback URL: `<PUBLIC_ORIGIN>/auth/github/callback`.
   - Set secrets via Wrangler (never commit secrets):
     ```bash
     wrangler secret put GITHUB_CLIENT_ID --env production
     wrangler secret put GITHUB_CLIENT_SECRET --env production
     wrangler secret put SESSION_SECRET --env production
     ```
     `SESSION_SECRET` is a long random string that signs the web session cookie.

5. **Build static web assets and deploy:**
   ```bash
   pnpm --filter @revirra/web build
   wrangler deploy --config apps/server/wrangler.jsonc --env production
   ```
