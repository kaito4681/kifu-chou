import type { Context } from "hono";
import type { CloudEnv } from "void";

/**
 * ログイン中のユーザーの ID。
 * `/api` はログインしていないと 401 を返すミドルウェアを通ってから来るので、ここでは必ずいる。
 */
export function currentUserId(c: Context<CloudEnv>): string {
  const user = c.get("shared").auth.user;
  if (!user) throw new Error("currentUserId was called without a signed-in user");
  return user.id;
}
