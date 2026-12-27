import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { loginErrorMessage } from "../auth/login-error";
import { sanitizeNextPath } from "../auth/next-path";
import { filterToQuery, parseFilter } from "../games/filters";
import { getGameStore } from "../games/store";

export type Props = InferProps<typeof loader>;

/** 一覧で一度に出す対局の数 */
const PAGE_SIZE = 20;

export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  const next = sanitizeNextPath(c.req.query("next"));
  if (user && next) {
    const target = new URL(next, c.req.url);
    if (target.origin === new URL(c.req.url).origin) {
      throw new HTTPException(302, { res: c.redirect(target, 302) });
    }
  }
  if (!user) {
    return {
      user,
      loginError: loginErrorMessage(c.req.query("error")),
      loggedOut: c.req.query("logged_out") !== undefined,
      list: null,
    };
  }
  const filter = parseFilter(c.req.query());
  const cursor = c.req.query("cursor") ?? null;
  const page = await getGameStore(c.req.url).list(user.id, filter, { cursor, limit: PAGE_SIZE });
  return {
    user,
    loginError: null,
    loggedOut: false,
    list: {
      ...page,
      filter,
      cursor,
      /** 絞り込みの条件を変えたら、読み込んだ続きを捨てる目印 */
      filterKey: new URLSearchParams(filterToQuery(filter)).toString(),
      /** 日付の見出しで今年かどうかを見るための今の時刻 */
      now: Date.now(),
    },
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
