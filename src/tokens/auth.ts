/**
 * API トークン（`Authorization: Bearer …`）での認証（docs/api.md の「API トークン」）。
 * Bearer が付いたリクエストは、Cookie のセッションを見ずにトークンだけで見分ける。
 */
import { waitUntil } from "void";
import { isApiPath, isBetterAuthPath, isPublicPath } from "../auth/access";
import { consumeUpload } from "./rate-limit";
import { matchTokenRoute, RATE_LIMITED_ROUTES } from "./scopes";
import { findApiToken, lastUsedIsStale, touchApiToken, type ApiTokenAuth } from "./store";

/**
 * トークンで認証するパスか。`/api/*` のうち、Better Auth（`/api/auth/*`）とログインなしで呼べるもの（`/api/health`）を除く。
 * ページ（`/api` の外）では Bearer を見ない。path はデコードしたもの（`c.req.path`）を渡す。
 */
export function usesTokenAuth(path: string): boolean {
  return isApiPath(path) && !isBetterAuthPath(path) && !isPublicPath(path);
}

export type TokenRejection =
  | { status: 401; error: "invalid_token" }
  | { status: 403; error: "insufficient_scope" }
  | { status: 429; error: "rate_limited"; retryAfterSeconds: number };

export type TokenDecision =
  | { ok: true; token: ApiTokenAuth; route: string }
  | ({ ok: false } & TokenRejection);

/**
 * トークンでこのリクエストを受け付けるか決める。
 * ない・取り消したトークンは 401、権限にない API は 403、送る回数の上限なら 429。
 */
export async function authorizeToken(
  token: string,
  method: string,
  path: string,
  now: number,
): Promise<TokenDecision> {
  const found = await findApiToken(token);
  if (!found) return { ok: false, status: 401, error: "invalid_token" };
  const route = matchTokenRoute(found.scopes, method, path);
  if (route === null) return { ok: false, status: 403, error: "insufficient_scope" };

  if (RATE_LIMITED_ROUTES.has(route)) {
    // ユーザーごとに数える。数えたら最後に使った日時も書く
    const limit = await consumeUpload(found.userId, found.id, now);
    if (!limit.ok) {
      return {
        ok: false,
        status: 429,
        error: "rate_limited",
        retryAfterSeconds: limit.retryAfterSeconds,
      };
    }
  } else if (lastUsedIsStale(found.lastUsedAt, now)) {
    // レスポンスを待たせずに書く。失敗してもリクエストは通す
    waitUntil(touchApiToken(found.id, now));
  }
  return { ok: true, token: found, route };
}
