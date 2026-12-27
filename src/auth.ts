import { defineAuth } from "void/auth";

export default defineAuth(({ defaults, env }) => {
  return {
    ...defaults,
    socialProviders: {
      ...defaults.socialProviders,
      google: {
        clientId: readString(env, "AUTH_GOOGLE_CLIENT_ID"),
        clientSecret: readString(env, "AUTH_GOOGLE_CLIENT_SECRET"),
        // 名前とメールアドレスがあれば足りるので、それ以外の権限は求めない
        disableDefaultScope: true,
        scope: ["openid", "email", "profile"],
        includeGrantedScopes: false,
        prompt: "select_account",
      },
    },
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
