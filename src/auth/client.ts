import { auth } from "void/client";
import { sanitizeNextPath } from "./next-path";

export async function signInWithGoogle(): Promise<void> {
  const next = sanitizeNextPath(new URLSearchParams(window.location.search).get("next"));
  const { error } = await auth.signIn.social({
    provider: "google",
    callbackURL: next ?? "/",
    errorCallbackURL: "/",
  });
  if (error) {
    window.location.assign(`/?error=${encodeURIComponent(error.code ?? "sign_in_failed")}`);
  }
}

export async function signOut(): Promise<void> {
  await auth.signOut();
  // 共有データ（ログイン中のユーザー）をサーバーから読み直すため、ページごと読み込む
  window.location.assign("/");
}
