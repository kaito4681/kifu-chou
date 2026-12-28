import { defineHandler } from "void";
import { created } from "../../../api/created";
import { nameOrThrow, playerNameBody } from "../../../api/player-names";
import { currentUserId } from "../../../api/user";
import { addPlayerName, listPlayerNames } from "../../../players/store";

/** 自分の名前の一覧（登録した順）。docs/api.md */
export const GET = defineHandler(async (c) => {
  return { names: await listPlayerNames(currentUserId(c)) };
});

/** 名前を足す。足したら、手で選んでいない対局の自分の側を決め直す */
export const POST = defineHandler.withValidator({ body: playerNameBody })(async (c, { body }) => {
  return created(nameOrThrow(c, await addPlayerName(currentUserId(c), body.name)));
});
