import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { ValidationError } from "void/handler";
import { z } from "zod";
import {
  addPlayerName,
  deletePlayerName,
  listPlayerNames,
  renamePlayerName,
  type PlayerNameResult,
} from "../mock/player-names";
import { MAX_PLAYER_NAME_LENGTH } from "../players/name";

export type Props = InferProps<typeof loader>;

function requireUserId(c: { get(key: "shared"): { auth: { user: { id: string } | null } } }) {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  return user.id;
}

function throwIfFailed(result: PlayerNameResult) {
  if (!result.ok) throw new ValidationError({ name: result.message });
}

export const loader = defineHandler(async (c) => {
  const names = await listPlayerNames(requireUserId(c));
  return { names: names.map(({ id, name }) => ({ id, name })) };
});

// 長さなどの細かい確かめは checkPlayerName が行う。ここでは極端に長い入力だけを先に断る
const nameField = z.string().max(MAX_PLAYER_NAME_LENGTH * 4);
const idField = z.string().min(1).max(100);

export const actions = {
  add: defineHandler.withValidator({ body: z.object({ name: nameField }) })(async (c, { body }) => {
    throwIfFailed(await addPlayerName(requireUserId(c), body.name));
  }),
  rename: defineHandler.withValidator({ body: z.object({ id: idField, name: nameField }) })(
    async (c, { body }) => {
      throwIfFailed(await renamePlayerName(requireUserId(c), body.id, body.name));
    },
  ),
  delete: defineHandler.withValidator({ body: z.object({ id: idField }) })(async (c, { body }) => {
    throwIfFailed(await deletePlayerName(requireUserId(c), body.id));
  }),
};

export const head = defineHead(() => ({ title: "マイページ" }));
