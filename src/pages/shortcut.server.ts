import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { SHORTCUT_SHARE_URL } from "../shortcut/config";
import { listApiTokens } from "../tokens/store";

export type Props = InferProps<typeof loader>;

// iPhone のショートカットで棋譜を送る方法。docs/shortcut.md
export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  return {
    // ショートカットに入れる URL。開いているサイトのものを出す（本番とプレビューで変わる）
    uploadUrl: new URL("/api/games", c.req.url).href,
    shareUrl: SHORTCUT_SHARE_URL,
    tokens: await listApiTokens(user.id),
  };
});

export const head = defineHead(() => ({ title: "ショートカットで送る" }));
