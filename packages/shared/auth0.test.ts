import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import {
  SignJWT,
  exportJWK,
  generateKeyPair,
  importJWK,
  type CryptoKey,
  type JWTVerifyGetKey,
} from "jose";

import { resolveRole, verifyAccessToken } from "./auth0.ts";

const ENV = { AUTH0_DOMAIN: "trfv.jp.auth0.com", AUTH0_AUDIENCE: "https://api.example/" };
const ISSUER = `https://${ENV.AUTH0_DOMAIN}/`;

let privateKey: CryptoKey;
let getKey: JWTVerifyGetKey;

before(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  const pubJwk = await exportJWK(pair.publicKey);
  pubJwk.kid = "test-key";
  pubJwk.alg = "RS256";
  const publicKey = await importJWK(pubJwk, "RS256");
  getKey = (() => publicKey) as unknown as JWTVerifyGetKey;
});

async function sign(claims: Record<string, unknown>, opts?: { aud?: string; expired?: boolean }) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(ISSUER)
    .setAudience(opts?.aud ?? ENV.AUTH0_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(opts?.expired ? now - 60 : now + 3600)
    .sign(privateKey);
}

describe("resolveRole", () => {
  it("x-hasura-default-role: user → user", async () => {
    const token = await sign({
      "https://hasura.io/jwt/claims": { "x-hasura-default-role": "user" },
    });
    assert.equal(await resolveRole(token, ENV, getKey), "user");
  });

  it("x-hasura-default-role: anonymous → anonymous", async () => {
    const token = await sign({
      "https://hasura.io/jwt/claims": { "x-hasura-default-role": "anonymous" },
    });
    assert.equal(await resolveRole(token, ENV, getKey), "anonymous");
  });

  it("カスタムクレーム role: user → user", async () => {
    const token = await sign({ "https://app.shisetsudb.com/token/claims": { role: "user" } });
    assert.equal(await resolveRole(token, ENV, getKey), "user");
  });

  it("trial: true でも role: user なら user（トライアル利用者も予約検索を使える）", async () => {
    const token = await sign({
      "https://app.shisetsudb.com/token/claims": { role: "user", trial: true },
    });
    assert.equal(await resolveRole(token, ENV, getKey), "user");
  });

  it("audience 不一致 → anonymous", async () => {
    const token = await sign(
      { "https://hasura.io/jwt/claims": { "x-hasura-default-role": "user" } },
      {
        aud: "https://wrong/",
      }
    );
    assert.equal(await resolveRole(token, ENV, getKey), "anonymous");
  });

  it("期限切れ → anonymous", async () => {
    const token = await sign(
      { "https://hasura.io/jwt/claims": { "x-hasura-default-role": "user" } },
      { expired: true }
    );
    assert.equal(await resolveRole(token, ENV, getKey), "anonymous");
  });

  it("トークン無し → anonymous", async () => {
    assert.equal(await resolveRole(undefined, ENV, getKey), "anonymous");
  });

  it("壊れた文字列 → anonymous", async () => {
    assert.equal(await resolveRole("not.a.jwt", ENV, getKey), "anonymous");
  });
});

describe("verifyAccessToken", () => {
  it("検証に通れば sub とロールを返す", async () => {
    const token = await sign({
      sub: "auth0|abc",
      "https://app.shisetsudb.com/token/claims": { role: "user" },
    });
    assert.deepEqual(await verifyAccessToken(token, ENV, getKey), {
      sub: "auth0|abc",
      role: "user",
    });
  });

  it("sub の無いトークンでもロールは判定する（sub はレート制限の鍵にだけ使う）", async () => {
    const token = await sign({ "https://app.shisetsudb.com/token/claims": { role: "user" } });
    assert.deepEqual(await verifyAccessToken(token, ENV, getKey), {
      sub: undefined,
      role: "user",
    });
  });

  it("期限切れは null", async () => {
    const token = await sign({ sub: "auth0|abc" }, { expired: true });
    assert.equal(await verifyAccessToken(token, ENV, getKey), null);
  });
});
