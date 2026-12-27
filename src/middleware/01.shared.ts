import { defineMiddleware } from "void";
import { getUser } from "void/auth";
import type { AppUser, SharedData } from "../shared";

export default defineMiddleware(async (c, next) => {
  const sessionUser = getUser();
  const user: AppUser | null = sessionUser
    ? { name: sessionUser.name, email: sessionUser.email, image: sessionUser.image ?? null }
    : null;
  const shared: SharedData = { auth: { user } };
  c.set("shared", shared);
  await next();
});
