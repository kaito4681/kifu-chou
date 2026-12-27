import { defineMiddleware } from "void";
import { decideAccess } from "../auth/access";

export default defineMiddleware(async (c, next) => {
  const url = new URL(c.req.url);
  const decision = decideAccess({
    path: url.pathname,
    search: url.search,
    loggedIn: c.get("shared").auth.user !== null,
    dev: import.meta.env.DEV,
  });
  if (decision.type === "unauthorized") {
    return c.json({ error: "unauthorized" }, 401);
  }
  if (decision.type === "redirect") {
    const status = c.req.method === "GET" || c.req.method === "HEAD" ? 302 : 303;
    return c.redirect(new URL(decision.location, url), status);
  }
  await next();
});
