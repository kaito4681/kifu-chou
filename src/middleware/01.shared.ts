import { defineMiddleware } from "void";
import type { SharedData } from "../shared";

export default defineMiddleware(async (c, next) => {
  const shared: SharedData = { auth: { user: null } };
  c.set("shared", shared);
  await next();
});
