/** What sign-in and a tool call cost in KV, whose free plan allows 1,000 writes a day. */

import { afterEach, expect, test, vi } from "vitest";
import { purgeDeadGrants } from "../../server/auth/provider.ts";
import * as client from "./oauth-client.ts";
import { createTestEnv } from "./test-env.ts";

const ORIGIN = "http://localhost:8787";

afterEach(() => vi.restoreAllMocks());

function meter(kv: KVNamespace) {
  const spies = { get: vi.spyOn(kv, "get"), put: vi.spyOn(kv, "put"), delete: vi.spyOn(kv, "delete"), list: vi.spyOn(kv, "list") };
  return () => {
    const counts = { get: spies.get.mock.calls.length, put: spies.put.mock.calls.length, delete: spies.delete.mock.calls.length, list: spies.list.mock.calls.length };
    vi.clearAllMocks();
    return counts;
  };
}

async function setup() {
  const env = await createTestEnv({ PUBLIC_ORIGIN: ORIGIN, ALLOWED_ORIGINS: ORIGIN });
  const send = client.gateway(env, ORIGIN);
  const cookie = await client.signInLocally(send, ORIGIN, "nova");
  return { env, send, cookie };
}

test("an MCP call writes nothing; connecting and refreshing write a handful", async () => {
  const { env, send, cookie } = await setup();
  const take = meter(env.OAUTH_KV);

  const connection = await client.connect(send, ORIGIN, cookie);
  expect(take()).toEqual({ get: 5, put: 4, delete: 0, list: 1 });

  expect((await client.listTools(send, connection.access)).status).toBe(200);
  expect(take()).toEqual({ get: 2, put: 0, delete: 0, list: 0 });

  const refreshed = await client.token(send, { grant_type: "refresh_token", refresh_token: connection.refresh, client_id: connection.clientId });
  expect(refreshed.status).toBe(200);
  expect(take()).toEqual({ get: 2, put: 2, delete: 0, list: 0 });
});

test("the daily purge removes a grant whose client is gone", async () => {
  const { env, send, cookie } = await setup();
  const { clientId, access } = await client.connect(send, ORIGIN, cookie);
  await purgeDeadGrants(env);
  expect((await client.listTools(send, access)).status).toBe(200);
  await env.OAUTH_KV.delete(`client:${clientId}`);
  await purgeDeadGrants(env);
  expect((await client.listTools(send, access)).status).toBe(401);
  expect((await env.OAUTH_KV.list({ prefix: "grant:" })).keys).toEqual([]);
});
