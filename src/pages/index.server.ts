import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, definePageAction, type InferProps } from "void";
import { z } from "zod";
import { loginErrorMessage } from "../auth/login-error";
import { sanitizeNextPath } from "../auth/next-path";
import { filterToQuery, parseFilter } from "../games/filters";
import { answerSide, saveKif } from "../games/save";
import { getGameStore } from "../games/store";
import type { AppUser } from "../shared";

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

function requireUser(user: AppUser | null): AppUser {
  if (!user) throw new HTTPException(401, { message: "ログインしてください" });
  return user;
}

export const actions = {
  /** クリップボードや手で貼り付けた KIF を保存する。結果を返し、一覧の読み直しは画面が行う */
  save: definePageAction(
    defineHandler.withValidator({
      // 上限は parseKif が UTF-8 のバイト数で確かめる。ここでは桁違いに大きいものだけを弾く
      body: z.object({ kif: z.string().max(256 * 1024) }),
    })(async (c, { body }) => {
      const user = requireUser(c.get("shared").auth.user);
      return saveKif(getGameStore(c.req.url), user.id, body.kif);
    }),
    { reload: false },
  ),

  /** 「どちらがあなたですか？」の答え */
  side: definePageAction(
    defineHandler.withValidator({
      body: z.object({
        gameId: z.string().min(1).max(64),
        answer: z.enum(["sente", "gote", "none"]),
        remember: z.boolean(),
      }),
    })(async (c, { body }) => {
      const user = requireUser(c.get("shared").auth.user);
      const ok = await answerSide(getGameStore(c.req.url), user.id, body);
      if (!ok) throw new HTTPException(404, { message: "対局が見つかりません" });
      return { ok };
    }),
    { reload: false },
  ),
};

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
