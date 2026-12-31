import { defineConfig } from "void/config";
import { themeInitScript } from "./src/theme";
import { SHORTCUT_DOWNLOAD_NAME, SHORTCUT_FILE_PATH } from "./src/shortcut/config";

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

/** Google Fonts（head.link で読み込む）。CSS は fonts.googleapis.com、フォントは fonts.gstatic.com から来る */
const GOOGLE_FONTS_CSS = "https://fonts.googleapis.com";
const GOOGLE_FONTS_FILES = "https://fonts.gstatic.com";

/**
 * 解析エンジンの Web Worker（public/engine/）の CSP。
 * Worker の CSP は Worker のスクリプトのレスポンスのヘッダーで決まる。
 * エンジン（yaneuraou.js）は importScripts で同じオリジンから読み、wasm と評価関数はページから postMessage で受け取るので、
 * 通信は一切させない（エンジンが乗っ取られても、利用者の Cookie で /api/* を叩けないようにする）。docs/security.md
 */
const ENGINE_WORKER_CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

export default defineConfig({
  sourceDir: "src",
  routing: {
    typedRoutes: true,
    // すべてのレスポンス（ページ・API・静的ファイル）に付けるヘッダー。docs/security.md
    headers: {
      "/*": [
        "X-Content-Type-Options: nosniff",
        "X-Frame-Options: DENY",
        "Referrer-Policy: same-origin",
        "Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()",
        "Strict-Transport-Security: max-age=63072000; includeSubDomains",
        // 解析エンジンのスレッド版は SharedArrayBuffer を使うので、ページを crossOriginIsolated にする。
        // credentialless は Safari が対応していないので require-corp にする。ほかのオリジンから読むのは
        // Google Fonts だけで、CSS もフォントも Cross-Origin-Resource-Policy: cross-origin を返すので止まらない。
        // 画面の移り変わりで外れないよう、解析のページだけでなくすべてに付ける。docs/security.md
        "Cross-Origin-Opener-Policy: same-origin",
        "Cross-Origin-Embedder-Policy: require-corp",
      ],
      "/engine/*": [`Content-Security-Policy: ${ENGINE_WORKER_CSP}`],
      // 署名したショートカット。iPhone ではダウンロードしたファイルの名前がショートカットの名前になる
      [SHORTCUT_FILE_PATH]: [
        `Content-Disposition: attachment; filename="kifu-chou.shortcut"; filename*=UTF-8''${encodeURIComponent(SHORTCUT_DOWNLOAD_NAME)}`,
      ],
    },
  },
  // ページ（HTML）の CSP。Void がリクエストごとに nonce を作り、インラインのスクリプト（themeInitScript など）に付ける
  csp: {
    directives: {
      styleSrc: ["'self'", GOOGLE_FONTS_CSS],
      fontSrc: ["'self'", GOOGLE_FONTS_FILES],
      // 解析エンジンの Worker（/engine/usi-worker.js）
      workerSrc: ["'self'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
    },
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
    // 古いバージョンを https://<バージョン>-<Worker>.workers.dev で開けないようにする（docs/security.md）
    preview_urls: false,
    routes: [],
    observability: {
      enabled: true,
    },
    d1_databases: [{ binding: "DB", database_name: D1_DATABASES[target] }],
  },
});
