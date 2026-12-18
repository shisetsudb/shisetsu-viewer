import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

import { fetchInstitutionKeyMap, upsertBuildings } from "./api.ts";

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

function stubFetch(responses: (Response | Error)[]): { calls: number } {
  const state = { calls: 0 };
  globalThis.fetch = (async () => {
    const res = responses[state.calls++];
    if (!res) throw new Error("unexpected fetch");
    if (res instanceof Error) throw res;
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

function connectionReset(): TypeError {
  return new TypeError("fetch failed", {
    cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }),
  });
}

test("upsert の PUT が通信断で落ちたら再送して成功する", async () => {
  const state = stubFetch([
    Response.json({ value: "jwt" }),
    connectionReset(),
    Response.json({ received: 1, rowsWritten: 1, deferred: false }),
  ]);
  assert.equal(await upsertBuildings([]), 1);
  assert.equal(state.calls, 3);
});

test("施設キーマップの取得が通信断で落ちたら再送して成功する", async () => {
  const state = stubFetch([
    connectionReset(),
    Response.json({
      items: [{ id: "i1", building_system_name: "b", institution_system_name: "r" }],
      pageInfo: { hasNextPage: false, endCursor: null },
    }),
  ]);
  assert.deepEqual(await fetchInstitutionKeyMap("tokyo-chuo", "tokyo-chuo"), { "b-r": "i1" });
  assert.equal(state.calls, 2);
});
