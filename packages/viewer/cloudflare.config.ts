import { bindings, defineConfig } from "cf/config";

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "shisetsu-viewer",
    compatibilityDate: "2026-02-28",
    entrypoint: "./worker/index.ts",
    workersDev: true,
    previewUrls: true,
    domains: ["app.shisetsudb.com"],
    observability: { enabled: true },
    assets: {
      htmlHandling: "drop-trailing-slash",
      notFoundHandling: "single-page-application",
      // 静的アセットは Worker を経由させない（課金対象外・無制限）。
      runWorkerFirst: ["/auth/*", "/api/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      API: bindings.worker({ worker: "shisetsu-api" }),
      // packages/api/wrangler.jsonc の AUTH0_DOMAIN と一致させる（api は issuer をこの値で検証する）。
      AUTH0_DOMAIN: bindings.text("auth.shisetsudb.com"),
      AUTH0_AUDIENCE: bindings.text("https://api.shisetsudb.com/"),
      // 値は `npx wrangler versions secret put <NAME> --name shisetsu-viewer` で入れる。ここに無い Secret があると deploy が止まる。
      // AUTH0_CLIENT_* は Auth0 の Regular Web Application の値。
      AUTH0_CLIENT_ID: bindings.secret(),
      AUTH0_CLIENT_SECRET: bindings.secret(),
      SESSION_KEYS: bindings.secret(),
      // api 側の RATE_LIMITER は別 Worker のため共有できない。
      AUTH_RATE_LIMITER: bindings.rateLimit({
        // Preview は別の namespace にして、プレビューの試行で本番の枠を消費しない。
        namespace: isPreview ? "1003" : "1002",
        // period は 10 または 60 のみ指定可能
        simple: { limit: 20, period: 60 },
      }),
    },
  },
}));
