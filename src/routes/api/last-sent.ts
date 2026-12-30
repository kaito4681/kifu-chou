import { defineHandler } from "void";
import { currentUserId } from "../../api/user";
import { recentLastSent } from "../../games/last-sent";

/**
 * ショートカットで送ったばかりの対局。ホーム画面のアプリが開いたときに呼び、あればその対局へ移る。
 * 送ってから 5 分を過ぎた・送っていないときは lastSent が null。docs/api.md
 */
export const GET = defineHandler(async (c) => {
  return { lastSent: await recentLastSent(currentUserId(c), Date.now()) };
});
