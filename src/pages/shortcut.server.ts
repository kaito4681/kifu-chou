import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { SHORTCUT_TOKEN_NAME } from "../shortcut/config";
import { listApiTokens } from "../tokens/store";

export type Props = InferProps<typeof loader>;

// iPhone のショートカットで棋譜を送る方法。docs/shortcut.md
export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  const tokens = await listApiTokens(user.id);
  return {
    // 前にこのページでトークンを作ったか。作り直すと古いほうは使えなくなる、と知らせる
    hasShortcutToken: tokens.some(
      (t) =>
        t.name === SHORTCUT_TOKEN_NAME && t.scopes.length === 1 && t.scopes[0] === "games:write",
    ),
  };
});

export const head = defineHead(() => ({ title: "ショートカットで送る" }));
