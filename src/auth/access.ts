import { loginPageUrl } from "./next-path";

/** Better Auth のエンドポイント（ログイン・ログアウト・コールバック）のパスの頭 */
export const BETTER_AUTH_PREFIX = "/api/auth/";

const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  "/",
  // 使い方のページ。ログインする前に読めるようにする
  "/usage",
  // 解析エンジンのライセンス。GPL の告知なので誰でも読めるようにする
  "/licenses",
  "/api/health",
  "/api/auth",
  "/logout",
  // public/ の静的ファイル
  "/favicon.ico",
  "/apple-touch-icon.png",
  "/app-icon.png",
  "/app-icon-256.png",
  "/app-icon-512.png",
]);

const PUBLIC_PREFIXES = [
  BETTER_AUTH_PREFIX,
  // Void の内部エンドポイント
  "/__void/",
  // ビルドしたアセット（JS・CSS など）
  "/assets/",
  // 解析エンジン（tools/engine-wasm/build.sh が public/engine/ に作る）とライセンスの全文
  "/engine/",
  "/licenses/",
  // 署名したショートカット（CI が public/downloads/ に置く）。秘密は入っていない。docs/shortcut.md
  "/downloads/",
] as const;

// 開発サーバーではソースのモジュール（`/src/pages/index.tsx` など）もミドルウェアを通る
const DEV_PUBLIC_PREFIXES = ["/@", "/node_modules/", "/src/", "/.void/"] as const;

export function isPublicPath(path: string, { dev = false }: { dev?: boolean } = {}): boolean {
  if (PUBLIC_PATHS.has(path)) return true;
  if (PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix))) return true;
  return dev && DEV_PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function isBetterAuthPath(path: string): boolean {
  return path.startsWith(BETTER_AUTH_PREFIX);
}

export function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

export type AccessDecision =
  | { type: "allow" }
  | { type: "redirect"; location: string }
  | { type: "unauthorized" };

export function decideAccess({
  path,
  search,
  loggedIn,
  dev = false,
}: {
  path: string;
  search: string;
  loggedIn: boolean;
  dev?: boolean;
}): AccessDecision {
  if (loggedIn || isPublicPath(path, { dev })) return { type: "allow" };
  if (isApiPath(path)) return { type: "unauthorized" };
  return { type: "redirect", location: loginPageUrl(`${path}${search}`) };
}
