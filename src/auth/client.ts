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
