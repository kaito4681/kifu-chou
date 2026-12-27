import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { loginErrorMessage } from "../auth/login-error";
import { sanitizeNextPath } from "../auth/next-path";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  const user = c.get("shared").auth.user;
  const next = sanitizeNextPath(c.req.query("next"));
  if (user && next) {
    throw new HTTPException(302, { res: c.redirect(new URL(next, c.req.url), 302) });
  }
  return { user, loginError: user ? null : loginErrorMessage(c.req.query("error")) };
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
