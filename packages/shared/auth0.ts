import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

import { readClaims, type Role, type TrialStatus } from "./auth.ts";

// ユーザー非依存なので、可変シングルトン禁止の例外としてモジュールスコープに置く
let jwks: JWTVerifyGetKey | null = null;

function getJwks(domain: string): JWTVerifyGetKey {
  jwks ??= createRemoteJWKSet(new URL(`https://${domain}/.well-known/jwks.json`));
  return jwks;
}

interface Auth0Env {
  AUTH0_DOMAIN: string;
  AUTH0_AUDIENCE: string;
}

export interface Principal {
  // Auth0 の access token には常にあるが、ロールの判定はこれに依存させない
  sub: string | undefined;
  role: Role;
  trial: TrialStatus;
}

export async function verifyAccessToken(
  token: string | undefined,
  env: Auth0Env,
  getKey?: JWTVerifyGetKey
): Promise<Principal | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getKey ?? getJwks(env.AUTH0_DOMAIN), {
      // issuer は末尾スラッシュ必須
      issuer: `https://${env.AUTH0_DOMAIN}/`,
      audience: env.AUTH0_AUDIENCE,
      algorithms: ["RS256"],
    });
    const { role, trial } = readClaims(payload);
    return { sub: payload.sub, role, trial };
  } catch {
    return null;
  }
}
