import { defineConfig } from "void/config";
import { themeInitScript } from "./src/theme";

/**
 * デプロイ先の Worker
 *
 *   PR          → KIFU_DEPLOY_TARGET=preview    → kifu-chou-preview
 *   main ブランチ → KIFU_DEPLOY_TARGET=production → kifu-chou（指定がないときもこちら）
 *
 * KIFU_DEPLOY_TARGET は .github/workflows/preview.yml と deploy.yml が指定する。
 *
 * 環境変数で切り替えている理由:
 * - Void は wrangler の env（環境ごとの設定）に対応していない
 * - `void deploy --preview` は静的サイトと SPA 専用で、API を持つこのアプリには使えない
 * そこで PR は別の Worker と別の D1 データベースにデプロイし、本番の Worker とデータに触れないようにしている。
 *
 * void.lock.json はデプロイ先ごとに分けられず、プレビューが本番のデータベース ID を
 * 使ってしまうため Git に入れない（.gitignore）。D1 はデプロイのたびに名前で探して使う。
 */
const WORKERS = {
  production: "kifu-chou",
  preview: "kifu-chou-preview",
} as const;

type DeployTarget = keyof typeof WORKERS;

const D1_DATABASES = {
  production: "kifu-chou-db",
  preview: "kifu-chou-preview-db",
} as const satisfies Record<DeployTarget, string>;

function deployTarget(): DeployTarget {
  const target = process.env.KIFU_DEPLOY_TARGET ?? "production";
  if (Object.hasOwn(WORKERS, target)) return target as DeployTarget;
  throw new Error(
    `KIFU_DEPLOY_TARGET must be ${Object.keys(WORKERS).join(" or ")}, got "${target}".`,
  );
}

const target = deployTarget();

export default defineConfig({
  sourceDir: "src",
  routing: {
    typedRoutes: true,
  },
  auth: {
    providers: ["google"],
  },
  head: {
    titleTemplate: "%s | 棋譜帳",
    htmlAttrs: { lang: "ja" },
    meta: [
      { charset: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "light dark" },
    ],
    link: [
      { rel: "icon", href: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@400;500;700;800&family=Zen+Maru+Gothic:wght@500;700;900&display=swap",
      },
    ],
    script: [{ innerHTML: themeInitScript }],
  },
  worker: {
    compatibility_date: "2026-12-01",
  },
  cloudflare: {
    name: WORKERS[target],
    workers_dev: true,
    preview_urls: true,
    routes: [],
    observability: {
      enabled: true,
    },
    d1_databases: [{ binding: "DB", database_name: D1_DATABASES[target] }],
  },
});
