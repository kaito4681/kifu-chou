import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import type { PageParams } from "void/routes";
import { loadGameDetail } from "../../games/detail";
import type { AppUser } from "../../shared";

export type Props = InferProps<typeof loader>;

function requireUser(user: AppUser | null): AppUser {
  if (!user) throw new HTTPException(401, { message: "ログインしてください" });
  return user;
}

// 最初の表示は API を通さずに読む（GET /api/games/[id] と同じ中身）。
// KIF は読まずに行をそのまま返す。盤面の再生に要る読み込みはブラウザで行う（Worker の CPU 時間を使わない）
export const loader = defineHandler(async (c) => {
  const user = requireUser(c.get("shared").auth.user);
  const { id } = c.req.param() as PageParams<"/games/[id]">;
  const detail = await loadGameDetail(user.id, id);
  // 他人の対局も、ない対局と同じく 404 にする（あるかどうかを知らせない）
  if (!detail) throw new HTTPException(404, { message: "対局が見つかりません" });
  return detail;
});

export const head = defineHead<Props>((_c, { game }) => ({
  title: `${game.senteName} 対 ${game.goteName}`,
}));
