import { defineHandler } from "void";
import { getAuth } from "void/auth";

// ヘッダーのフォームから POST で受け、セッションを消してそのままトップページへ移る。
// ブラウザから API を呼んでページを読み直すより、往復が 1 回少ない。
export const POST = defineHandler(async (c) => {
  if (c.get("shared").auth.user) {
    await getAuth(c).api.signOut({ headers: c.req.raw.headers });
  }
  return c.redirect("/?logged_out=1", 303);
});
