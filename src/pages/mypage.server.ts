import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { listPlayerNames } from "../players/store";
import { listApiTokens } from "../tokens/store";

export type Props = InferProps<typeof loader>;

// 最初の表示は API を通さずに読む。足す・変える・消すはブラウザが /api/player-names・/api/tokens を呼ぶ
export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  const [names, tokens] = await Promise.all([listPlayerNames(user.id), listApiTokens(user.id)]);
  return { names, tokens };
});

export const head = defineHead(() => ({ title: "マイページ" }));
