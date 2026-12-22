/** Client ID Metadata Documents: a client whose id is the address of its own description. */

import { afterEach, expect, test, vi } from "vitest";
import * as client from "./oauth-client.ts";
import { createTestEnv } from "./test-env.ts";

const ORIGIN = "http://localhost:8787";

afterEach(() => vi.restoreAllMocks());

/** Answers every outbound `fetch` with `reply`, and records where it went. */
function outbound(reply: (url: string) => Response) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => reply(input instanceof Request ? input.url : String(input)));
}

const documentAt = (url: string, extra: Record<string, unknown> = {}): Response =>
  Response.json({ client_id: url, client_name: "Claude <b>Code</b>", redirect_uris: ["http://localhost/callback"], token_endpoint_auth_method: "none", ...extra });

async function setup() {
  const env = await createTestEnv({ PUBLIC_ORIGIN: ORIGIN, ALLOWED_ORIGINS: ORIGIN });
  const send = client.gateway(env, ORIGIN);
  const cookie = await client.signInLocally(send, ORIGIN, "nova");
  const query = (clientId: string) => client.authorizeQuery(clientId, { redirect_uri: "http://localhost:41999/callback" });
  const authorize = async (clientId: string) => send(`/oauth/authorize?${(await query(clientId)).toString()}`, { headers: { cookie } });
  return { send, cookie, query, authorize };
}

test("such a client connects, and consent shows the domain that published it", async () => {
  const { send, cookie, query, authorize } = await setup();
  const id = "https://agent.example/oauth/client.json";
  outbound((url) => documentAt(url));
  const page = await (await authorize(id)).text();
  expect(page).toContain("Published by <strong>agent.example</strong>");
  expect(page).toContain("Claude &lt;b&gt;Code&lt;/b&gt;");
  expect(page).toContain("an app on your computer");

  const approved = await client.decide(send, ORIGIN, cookie, await query(id));
  const tokens = await client.jsonOf(await client.exchange(send, await query(id), approved));
  expect((await client.listTools(send, String(tokens["access_token"]))).status).toBe(200);
});

test("only an https document that names itself is believed, and redirects are not followed", async () => {
  const { authorize } = await setup();
  const calls = outbound((url) => {
    if (url.includes("redirects")) return new Response(null, { status: 302, headers: { location: "https://inside.example/secret" } });
    if (url.includes("impostor")) return documentAt("https://agent.example/oauth/client.json");
    return documentAt(url);
  });
  for (const id of ["http://agent.example/client.json", "https://agent.example", "file:///etc/passwd"]) {
    expect((await authorize(id)).status, id).toBe(400);
  }
  expect(calls).not.toHaveBeenCalled();
  for (const id of ["https://redirects.example/client.json", "https://impostor.example/client.json"]) {
    const res = await authorize(id);
    expect([res.status, res.headers.get("location")], id).toEqual([400, null]);
  }
  expect(calls.mock.calls.length).toBe(2);
  expect(calls.mock.calls.every(([, init]) => init?.redirect === "manual")).toBe(true);
});
