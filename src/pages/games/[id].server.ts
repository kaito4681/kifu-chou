import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import type { PageParams } from "void/routes";
import { findGame } from "../../mock/game-records";

export type Props = InferProps<typeof loader>;

// KIF は読まずに行をそのまま返す。盤面の再生に要る読み込みはブラウザで行う（Worker の CPU 時間を使わない）
export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  const { id } = c.req.param() as PageParams<"/games/[id]">;
  const game = await findGame(user.id, id);
  if (!game) throw new HTTPException(404, { message: "対局が見つかりません" });
  return { game };
});

export const head = defineHead<Props>((_c, { game }) => ({
  title: `${game.senteName} 対 ${game.goteName}`,
}));
