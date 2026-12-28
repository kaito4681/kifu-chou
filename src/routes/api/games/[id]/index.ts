import { defineHandler } from "void";
import { throwApiError } from "../../../../api/errors";
import { currentUserId } from "../../../../api/user";
import { loadGameDetail } from "../../../../games/detail";
import { deleteGame } from "../../../../games/store";

/** 対局の詳細（KIF の原本を含む）。他人の対局も、ない対局と同じく 404。docs/api.md */
export const GET = defineHandler(async (c) => {
  const detail = await loadGameDetail(currentUserId(c), c.req.param("id") ?? "");
  return detail ?? throwApiError(c, 404, "not_found");
});

/** 対局を消す。他人の対局も、ない対局と同じく 404 */
export const DELETE = defineHandler(async (c) => {
  if (!(await deleteGame(currentUserId(c), c.req.param("id") ?? ""))) {
    throwApiError(c, 404, "not_found");
  }
});
