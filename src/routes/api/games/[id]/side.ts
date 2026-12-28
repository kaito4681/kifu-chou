import { defineHandler } from "void";
import { z } from "zod";
import { throwApiError } from "../../../../api/errors";
import { currentUserId } from "../../../../api/user";
import { answerSide } from "../../../../games/save";

/** 「どちらがあなたですか？」の答え。何度答え直してもよいので PUT。docs/api.md */
export const PUT = defineHandler.withValidator({
  body: z.strictObject({
    answer: z.enum(["sente", "gote", "none"]),
    // 選んだ側の名前を保存するか。answer が none なら見ない
    remember: z.boolean(),
  }),
})(async (c, { body }) => {
  const gameId = c.req.param("id") ?? "";
  if (!(await answerSide(currentUserId(c), { gameId, ...body }))) {
    throwApiError(c, 404, "not_found");
  }
});
