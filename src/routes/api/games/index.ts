import { defineHandler } from "void";
import { z } from "zod";
import { created } from "../../../api/created";
import { throwApiError } from "../../../api/errors";
import { currentUserId } from "../../../api/user";
import { saveKif } from "../../../games/save";

/** 貼り付けた KIF を保存する。docs/api.md */
export const POST = defineHandler.withValidator({
  // 上限は parseKif が UTF-8 のバイト数で確かめる（超えると invalid_kif）。ここでは桁違いに大きいものだけを弾く
  body: z.strictObject({ kif: z.string().max(256 * 1024) }),
})(async (c, { body }) => {
  const outcome = await saveKif(currentUserId(c), body.kif);
  if (outcome.kind === "duplicate") {
    // 画面が「保存済みです」に対局者や日時を出せるよう、保存済みの対局（一覧と同じ形）も返す
    throwApiError(c, 409, "duplicate", { gameId: outcome.game.id, game: outcome.game });
  }
  if (outcome.kind === "invalid_kif") throwApiError(c, 422, "invalid_kif", outcome.detail);
  if (outcome.kind === "game_limit") throwApiError(c, 422, "game_limit");
  return created({ game: outcome.game, askSide: outcome.askSide });
});
