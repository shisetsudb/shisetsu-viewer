import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { APP_CLAIMS, readClaims } from "./auth.ts";

describe("readClaims", () => {
  it("app の role が user なら user", () => {
    assert.deepEqual(readClaims({ [APP_CLAIMS]: { role: "user" } }), {
      role: "user",
      trial: "none",
    });
  });

  it("app の role が anonymous なら anonymous", () => {
    assert.equal(readClaims({ [APP_CLAIMS]: { role: "anonymous" } }).role, "anonymous");
  });

  it("trial はロールに影響しない", () => {
    assert.deepEqual(readClaims({ [APP_CLAIMS]: { role: "user", trial: "active" } }), {
      role: "user",
      trial: "active",
    });
    assert.deepEqual(readClaims({ [APP_CLAIMS]: { role: "anonymous", trial: "expired" } }), {
      role: "anonymous",
      trial: "expired",
    });
  });

  it("boolean の trial は旧形式として読む", () => {
    assert.equal(readClaims({ [APP_CLAIMS]: { role: "user", trial: true } }).trial, "active");
    assert.equal(readClaims({ [APP_CLAIMS]: { role: "user", trial: false } }).trial, "none");
  });

  it("未知の trial は none", () => {
    assert.equal(readClaims({ [APP_CLAIMS]: { role: "user", trial: "promoted" } }).trial, "none");
  });

  it("Hasura のクレームだけでは user にしない", () => {
    assert.equal(
      readClaims({ "https://hasura.io/jwt/claims": { "x-hasura-default-role": "user" } }).role,
      "anonymous"
    );
  });

  it("クレームが無ければ anonymous", () => {
    assert.deepEqual(readClaims({}), { role: "anonymous", trial: "none" });
  });
});
