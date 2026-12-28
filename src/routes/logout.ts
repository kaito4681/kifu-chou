import { defineHandler } from "void";
import { getAuth } from "void/auth";
import { isSameOrigin } from "../auth/same-origin";

// ヘッダーのフォームから POST で受け、セッションを消してそのままトップページへ移る。
// ブラウザから API を呼んでページを読み直すより、往復が 1 回少ない。
// signOut が返す Cookie の削除は、Void がこのレスポンスに付ける。
export const POST = defineHandler(async (c) => {
  // 他のサイトから送られたフォームでログアウトさせられないよう、同じオリジンからの送信だけを受け付ける
  if (!isSameOrigin(c.req.header("origin"), c.req.url)) {
    return c.redirect("/", 303);
  }
  if (c.get("shared").auth.user) {
    await getAuth(c).api.signOut({ headers: c.req.raw.headers });
  }
  return c.redirect("/?logged_out=1", 303);
});
