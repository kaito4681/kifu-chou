import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { loginErrorMessage } from "../auth/login-error";
import { sanitizeNextPath } from "../auth/next-path";
import { parseFilter } from "../games/filters";
import { listGames, PAGE_SIZE } from "../games/store";

export type Props = InferProps<typeof loader>;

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
  // 最初のページは API を通さずに読む。続きはブラウザが GET /api/games で読む
  const filter = parseFilter(c.req.query());
  const page = await listGames(user.id, filter, { after: null, limit: PAGE_SIZE });
  return {
    user,
    loginError: null,
    loggedOut: false,
    list: {
      ...page,
      filter,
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
      content:
        "将棋ウォーズの棋譜を保存して、一覧で探し、盤で見返すためのアプリです。ブラウザの中で解析もできます。",
    },
  ],
}));
