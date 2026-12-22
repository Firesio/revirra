/** Secrets are not in `wrangler.jsonc`, so `wrangler types` cannot list them. Unset until `wrangler secret put`. */
interface Env {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
}
