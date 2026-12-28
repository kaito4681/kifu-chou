import { defineMiddleware } from "void";
import { getUser } from "void/auth";
import type { AppUser, SharedData } from "../shared";
import { authorizeToken, usesTokenAuth } from "../tokens/auth";
import { tokenResponseGameUrl, tokenResponseMessage } from "../tokens/messages";
import { bearerToken } from "../tokens/token";

// ログインしているユーザーを決める。`/api/*` に `Authorization: Bearer …` があればトークンだけで、
// なければ Cookie のセッションで決める。トークンのときは Cookie を見ない（docs/api.md の「API トークン」）
export default defineMiddleware(async (c, next) => {
  // ルーターと同じデコード済みのパスで決める
  const token = usesTokenAuth(c.req.path) ? bearerToken(c.req.header("authorization")) : null;
  if (token === null) {
    const sessionUser = getUser();
    const user: AppUser | null = sessionUser ? { id: sessionUser.id } : null;
    c.set("shared", { auth: { user } } satisfies SharedData);
    c.set("tokenRequest", null);
    await next();
    return;
  }

  c.set("shared", { auth: { user: null } } satisfies SharedData);
  c.set("tokenRequest", null);
  const decision = await authorizeToken(token, c.req.method, c.req.path, Date.now());
  if (!decision.ok) {
    const res = c.json(
      { error: decision.error, message: tokenResponseMessage(null, decision.status, decision) },
      decision.status,
    );
    if (decision.status === 429) res.headers.set("Retry-After", String(decision.retryAfterSeconds));
    if (decision.status !== 429) {
      res.headers.set("WWW-Authenticate", `Bearer error="${decision.error}"`);
    }
    return res;
  }

  c.set("shared", { auth: { user: { id: decision.token.userId } } } satisfies SharedData);
  c.set("tokenRequest", { tokenId: decision.token.id, route: decision.route });
  await next();

  // ショートカットがそのまま出せるよう、JSON の本文に短い日本語の message を足す。
  // POST /api/games の保存した・保存済みには、対局のページの url も足す。
  // 足すのはエラーと POST /api/games の答えだけなので、ほかは本文を読まない（対局の本文は大きい）
  if (c.res.status < 400 && decision.route !== "POST /api/games") return;
  if (!c.res.headers.get("content-type")?.includes("application/json")) return;
  const body: unknown = await c.res
    .clone()
    .json()
    .catch(() => null);
  const message = tokenResponseMessage(decision.route, c.res.status, body);
  const url = tokenResponseGameUrl(decision.route, c.res.status, body, c.req.url);
  if ((message === null && url === null) || typeof body !== "object" || body === null) return;
  const headers = new Headers(c.res.headers);
  headers.delete("content-length");
  const added = { ...(message === null ? {} : { message }), ...(url === null ? {} : { url }) };
  c.res = new Response(JSON.stringify({ ...body, ...added }), { status: c.res.status, headers });
});
