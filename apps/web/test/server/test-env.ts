/** The Worker's bindings inside workerd, on empty storage with the D1 migrations applied. */

import { applyD1Migrations, env, reset } from "cloudflare:test";

const UNLIMITED: RateLimit = { limit: async () => ({ success: true }) };

export async function createTestEnv(overrides: Partial<Env> = {}): Promise<Env> {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  return {
    ...env,
    CF_VERSION_METADATA: { id: "v-test-001", tag: "", timestamp: "" },
    PUBLIC_ORIGIN: "https://revirra.org",
    ALLOWED_ORIGINS: "https://revirra.org,http://localhost:5173",
    AUTH_LIMITER: UNLIMITED,
    SPONSOR_LIMITER: UNLIMITED,
    ...overrides,
  };
}
