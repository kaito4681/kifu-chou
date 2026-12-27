import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import type { PageParams } from "void/routes";
import { z } from "zod";
import { answerSide, sideQuestion } from "../../games/save";
import { getGameDetail } from "../../games/store";
import { myNames } from "../../players/store";
import type { AppUser } from "../../shared";

export type Props = InferProps<typeof loader>;

function requireUser(user: AppUser | null): AppUser {
  if (!user) throw new HTTPException(401, { message: "ログインしてください" });
  return user;
}

function notFound(): never {
  throw new HTTPException(404, { message: "対局が見つかりません" });
}

// KIF は読まずに行をそのまま返す。盤面の再生に要る読み込みはブラウザで行う（Worker の CPU 時間を使わない）
export const loader = defineHandler(async (c) => {
  const user = requireUser(c.get("shared").auth.user);
  const { id } = c.req.param() as PageParams<"/games/[id]">;
  // 他人の対局も、ない対局と同じく 404 にする（あるかどうかを知らせない）
  const game = (await getGameDetail(user.id, id)) ?? notFound();
  const askSide = game.mySide === null ? sideQuestion(game, await myNames(user.id)) : null;
  return { game, askSide };
});

export const actions = {
  /** 「どちらがあなたですか？」の答え。答えたらページを読み直す */
  side: defineHandler.withValidator({
    body: z.object({
      answer: z.enum(["sente", "gote", "none"]),
      remember: z.boolean(),
    }),
  })(async (c, { body }) => {
    const user = requireUser(c.get("shared").auth.user);
    const { id } = c.req.param() as PageParams<"/games/[id]">;
    if (!(await answerSide(user.id, { gameId: id, ...body }))) notFound();
  }),
};

export const head = defineHead<Props>((_c, { game }) => ({
  title: `${game.senteName} 対 ${game.goteName}`,
}));
