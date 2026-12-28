import { defineHandler } from "void";
import { throwApiError } from "../../../api/errors";
import { sessionUserId } from "../../../api/tokens";
import { deleteApiToken } from "../../../tokens/store";

/** API トークンを取り消す。そのトークンはすぐに使えなくなる。docs/api.md */
export const DELETE = defineHandler(async (c) => {
  const deleted = await deleteApiToken(sessionUserId(c), c.req.param("id") ?? "");
  if (!deleted) throwApiError(c, 404, "not_found");
});
