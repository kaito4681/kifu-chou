import { defineMiddleware } from "void";
import { apiError } from "../api/errors";
import { isSameOrigin, needsOriginCheck } from "../auth/same-origin";

// API への書き込みは、このサイトのページから送られたものだけを受け付ける
export default defineMiddleware(async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (needsOriginCheck(c.req.method, path) && !isSameOrigin(c.req.header("origin"), c.req.url)) {
    return apiError(c, 403, "forbidden_origin");
  }
  await next();
});
