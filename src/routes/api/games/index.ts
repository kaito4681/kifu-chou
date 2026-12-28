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
    throwApiError(c, 409, "duplicate", { gameId: outcome.game.id });
  }
  if (outcome.kind === "error") throwApiError(c, 422, outcome.reason);
  return created({ game: outcome.game, askSide: outcome.askSide });
});
