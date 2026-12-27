import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { loginErrorMessage } from "../auth/login-error";
import { sanitizeNextPath } from "../auth/next-path";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  const user = c.get("shared").auth.user;
  const next = sanitizeNextPath(c.req.query("next"));
  if (user && next) {
    const target = new URL(next, c.req.url);
    if (target.origin === new URL(c.req.url).origin) {
      throw new HTTPException(302, { res: c.redirect(target, 302) });
    }
  }
  return {
    user,
    loginError: user ? null : loginErrorMessage(c.req.query("error")),
    loggedOut: !user && c.req.query("logged_out") !== undefined,
  };
});

export const head = defineHead(() => ({
  title: "棋譜帳",
  titleTemplate: "",
  meta: [
    {
      name: "description",
      content: "棋譜を保存し、あとから見返すためのアプリです。",
    },
  ],
}));
