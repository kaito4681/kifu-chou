import { defineHandler } from "void";
import { z } from "zod";
import { created } from "../../../api/created";
import { throwApiError } from "../../../api/errors";
import { currentUserId } from "../../../api/user";
import { CURSOR_PATTERN } from "../../../games/cursor";
import { parseFilter } from "../../../games/filters";
import { recordLastSent } from "../../../games/last-sent";
import { saveGameBody, saveKif } from "../../../games/save";
import { listGames, PAGE_SIZE } from "../../../games/store";

/** 絞り込みの値。知らない値は parseFilter が「すべて」として扱うので、ここでは形だけを見る */
const filterValue = z.union([z.string(), z.array(z.string())]).optional();

/** 対局の一覧。絞り込みに合う対局を新しい順に 20 局ずつ。docs/api.md */
export const GET = defineHandler.withValidator({
  query: z.object({
    tc: filterValue,
    result: filterValue,
    side: filterValue,
    opponent: filterValue,
    from: filterValue,
    to: filterValue,
    source: filterValue,
    // 前のページの nextCursor。読めない値は 400（絞り込みの値とは違い、手で作るものではない）
    after: z.string().regex(CURSOR_PATTERN).optional(),
  }),
})(async (c, { query }) => {
  const { after, ...filter } = query;
  return listGames(currentUserId(c), parseFilter(filter), {
    after: after ?? null,
    limit: PAGE_SIZE,
  });
});

/** 貼り付けた KIF を保存する。docs/api.md */
export const POST = defineHandler.withValidator({
  body: saveGameBody,
})(async (c, { body }) => {
  const userId = currentUserId(c);
  const outcome = await saveKif(userId, body.kif);
  // ショートカット（トークン）で送ったものは、ホーム画面のアプリを開いたときに移れるよう覚えておく。
  // 送り終わってすぐにアプリを開いても間に合うよう、答える前に書く
  if (c.get("tokenRequest") && (outcome.kind === "saved" || outcome.kind === "duplicate")) {
    await recordLastSent(userId, outcome.game.id, Date.now());
  }
  if (outcome.kind === "duplicate") {
    // 画面が「保存済みです」に対局者や日時を出せるよう、保存済みの対局（一覧と同じ形）も返す
    throwApiError(c, 409, "duplicate", { gameId: outcome.game.id, game: outcome.game });
  }
  if (outcome.kind === "invalid_kif") throwApiError(c, 422, "invalid_kif", outcome.detail);
  if (outcome.kind === "game_limit") throwApiError(c, 422, "game_limit");
  return created({ game: outcome.game, askSide: outcome.askSide });
});
