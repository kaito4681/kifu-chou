import { defineHandler } from "void";
import { throwApiError } from "../../../api/errors";
import { nameOrThrow, playerNameBody } from "../../../api/player-names";
import { currentUserId } from "../../../api/user";
import { deletePlayerName, renamePlayerName } from "../../../players/store";

/** 名前を変える。変えたら、手で選んでいない対局の自分の側を決め直す。docs/api.md */
export const PATCH = defineHandler.withValidator({ body: playerNameBody })(async (c, { body }) => {
  const id = c.req.param("id") ?? "";
  return nameOrThrow(c, await renamePlayerName(currentUserId(c), id, body.name));
});

/** 名前を消す。消したら、手で選んでいない対局の自分の側を決め直す */
export const DELETE = defineHandler(async (c) => {
  const deleted = await deletePlayerName(currentUserId(c), c.req.param("id") ?? "");
  if (!deleted) throwApiError(c, 404, "not_found");
});
