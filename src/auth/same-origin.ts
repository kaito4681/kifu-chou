// Cookie でログインを見分けるので、他のサイトのページから書き込みのリクエストを送らせる攻撃（CSRF）を防ぐ。
// ブラウザは POST などに Origin ヘッダーを必ず付けるため、自分のオリジンと一致するものだけを受け付ける。

import { isApiPath, isBetterAuthPath } from "./access";

const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** データを書き換えるメソッドかどうか */
export function isWriteMethod(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

/** Origin ヘッダーがリクエスト先と同じオリジンかどうか。ヘッダーがなければ受け付けない */
export function isSameOrigin(origin: string | null | undefined, requestUrl: string): boolean {
  if (!origin) return false;
  return origin === new URL(requestUrl).origin;
}

/**
 * Origin の確認が要る API のリクエストかどうか。
 * Better Auth（`/api/auth/`）は自分で確認するので除く。
 * path はルーターと同じ、パーセントエンコードをデコードしたもの（`c.req.path`）を渡す。
 */
export function needsOriginCheck(method: string, path: string): boolean {
  if (!isWriteMethod(method)) return false;
  return isApiPath(path) && !isBetterAuthPath(path);
}
