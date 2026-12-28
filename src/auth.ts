import { defineAuth } from "void/auth";
import { withoutOAuthTokens } from "./auth/account-privacy";
import { hostCookieOptions } from "./auth/cookies";
import { withoutSessionClientInfo } from "./auth/session-privacy";

export default defineAuth(({ defaults, env, origin }) => {
  return {
    ...defaults,
    socialProviders: {
      ...defaults.socialProviders,
      google: {
        clientId: readString(env, "AUTH_GOOGLE_CLIENT_ID"),
        clientSecret: readString(env, "AUTH_GOOGLE_CLIENT_SECRET"),
        // 名前・メールアドレス・写真は受け取らない。Google のアカウント ID（sub）だけで本人を見分ける
        disableDefaultScope: true,
        scope: ["openid"],
        // Better Auth はユーザーにメールアドレスを必須にしているので、届かない仮のアドレスを入れる
        mapProfileToUser: (profile) => ({
          email: `${profile.sub}@google.invalid`,
          emailVerified: false,
          name: "",
        }),
        includeGrantedScopes: false,
        prompt: "select_account",
      },
    },
    // 本番（HTTPS）では Cookie の名前に __Host- を付け、別の Worker から上書きされないようにする
    advanced: {
      ...defaults.advanced,
      ...hostCookieOptions(origin),
    },
    databaseHooks: withoutOAuthTokens(withoutSessionClientInfo(defaults.databaseHooks)),
    // ログインに失敗したら Better Auth の既定のエラーページではなく、トップページに戻す
    onAPIError: {
      ...defaults.onAPIError,
      errorURL: "/",
    },
  };
});

function readString(env: Record<string, unknown>, key: string): string {
  const value = env[key];
  return typeof value === "string" ? value : "";
}
