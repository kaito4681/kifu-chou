import { defineMiddleware } from "void";
import { getUser } from "void/auth";
import type { AppUser, SharedData } from "../shared";

export default defineMiddleware(async (c, next) => {
  const sessionUser = getUser();
  const user: AppUser | null = sessionUser ? { id: sessionUser.id } : null;
  const shared: SharedData = { auth: { user } };
  c.set("shared", shared);
  await next();
});
