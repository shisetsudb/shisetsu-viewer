import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { upsertBuildings } from "./api.ts";

const originalFetch = globalThis.fetch;
const ENV = {
  API_ENDPOINT: "https://api.example.test",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://oidc.example.test/token?a=1",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "req",
};

beforeEach(() => {
  Object.assign(process.env, ENV);
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of Object.keys(ENV)) delete process.env[key];
});

function stubFetch(responses: Response[]): { calls: number } {
  const state = { calls: 0 };
  globalThis.fetch = (async () => {
    const res = responses[state.calls++];
    if (!res) throw new Error("unexpected fetch");
    return res;
  }) as typeof fetch;
  return state;
}

test("OIDC トークン取得の 5xx は再試行して成功する", async () => {
  const state = stubFetch([
    new Response("", { status: 504 }),
    Response.json({ value: "jwt" }),
    Response.json({ received: 0, rowsWritten: 0, deferred: false }),
  ]);
  assert.equal(await upsertBuildings([]), 0);
  assert.equal(state.calls, 3);
});

test("OIDC トークン取得の 4xx は再試行しない", async () => {
  const state = stubFetch([new Response("", { status: 403 })]);
  await assert.rejects(upsertBuildings([]), /OIDC token fetch failed: 403/);
  assert.equal(state.calls, 1);
});
