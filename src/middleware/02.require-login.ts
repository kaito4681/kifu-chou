import { defineMiddleware } from "void";
import { apiError } from "../api/errors";
import { decideAccess } from "../auth/access";

export default defineMiddleware(async (c, next) => {
  const url = new URL(c.req.url);
  const decision = decideAccess({
    // ルーターと同じデコード済みのパスで決める
    path: c.req.path,
    search: url.search,
    loggedIn: c.get("shared").auth.user !== null,
    dev: import.meta.env.DEV,
  });
  if (decision.type === "unauthorized") {
    return apiError(c, 401, "unauthorized");
  }
  if (decision.type === "redirect") {
    const status = c.req.method === "GET" || c.req.method === "HEAD" ? 302 : 303;
    return c.redirect(new URL(decision.location, url), status);
  }
  await next();
});
