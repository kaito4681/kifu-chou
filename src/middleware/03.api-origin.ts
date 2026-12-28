import { defineMiddleware } from "void";
import { apiError } from "../api/errors";
import { isSameOrigin, needsOriginCheck } from "../auth/same-origin";

// API への書き込みは、このサイトのページから送られたものだけを受け付ける
export default defineMiddleware(async (c, next) => {
  // API トークンで認証したリクエストは Cookie を使わないので、CSRF の心配がなく確かめない（01.shared.ts で Cookie を見ていない）
  if (c.get("tokenRequest")) {
    await next();
    return;
  }
  // ルーターと同じデコード済みのパスで決める。`/%61pi/games` のような書き方ですり抜けさせない
  if (
    needsOriginCheck(c.req.method, c.req.path) &&
    !isSameOrigin(c.req.header("origin"), c.req.url)
  ) {
    return apiError(c, 403, "forbidden_origin");
  }
  await next();
});
