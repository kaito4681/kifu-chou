import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { listPlayerNames } from "../players/store";

export type Props = InferProps<typeof loader>;

// 最初の表示は API を通さずに読む。足す・変える・消すはブラウザが /api/player-names を呼ぶ
export const loader = defineHandler(async (c) => {
  const user = c.get("shared").auth.user;
  if (!user) throw new HTTPException(401);
  return { names: await listPlayerNames(user.id) };
});

export const head = defineHead(() => ({ title: "マイページ" }));
