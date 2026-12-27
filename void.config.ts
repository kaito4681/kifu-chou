import { defineConfig } from "void/config";

/**
 * デプロイ先の Worker
 *
 *   PR          → KIFU_DEPLOY_TARGET=preview    → kifu-hozon-preview
 *   main ブランチ → KIFU_DEPLOY_TARGET=production → kifu-hozon（指定がないときもこちら）
 *
 * KIFU_DEPLOY_TARGET は .github/workflows/preview.yml と deploy.yml が指定する。
 *
 * 環境変数で切り替えている理由:
 * - Void は wrangler の env（環境ごとの設定）に対応していない
 * - `void deploy --preview` は静的サイトと SPA 専用で、API を持つこのアプリには使えない
 * そこで PR は別の Worker にデプロイし、本番の Worker とデータに触れないようにしている。
 */
const WORKERS = {
  production: "kifu-hozon",
  preview: "kifu-hozon-preview",
} as const;

type DeployTarget = keyof typeof WORKERS;

function deployTarget(): DeployTarget {
  const target = process.env.KIFU_DEPLOY_TARGET ?? "production";
  if (Object.hasOwn(WORKERS, target)) return target as DeployTarget;
  throw new Error(
    `KIFU_DEPLOY_TARGET must be ${Object.keys(WORKERS).join(" or ")}, got "${target}".`,
  );
}

export default defineConfig({
  sourceDir: "src",
  routing: {
    typedRoutes: true,
  },
  worker: {
    compatibility_date: "2026-12-01",
  },
  cloudflare: {
    name: WORKERS[deployTarget()],
    workers_dev: true,
    preview_urls: true,
    routes: [],
    observability: {
      enabled: true,
    },
  },
});
