import type { VoidAuthConfigContext } from "void/auth";

type DatabaseHooks = NonNullable<VoidAuthConfigContext["defaults"]["databaseHooks"]>;

const noOAuthTokens = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

// Better Auth は Google から受け取ったトークン（アクセス・リフレッシュ・ID）を account にそのまま保存する。
// このアプリはログインに Google の sub しか使わず、Google の API も呼ばないので、DB に書く直前で消す。
// ログインのたびにトークンを書き直す update でも消す。
// この変更より前に作られた行の値は、マイグレーション（clear_oauth_tokens）で消している
export function withoutOAuthTokens(hooks: DatabaseHooks = {}): DatabaseHooks {
  const create = hooks.account?.create;
  const update = hooks.account?.update;
  return {
    ...hooks,
    account: {
      ...hooks.account,
      create: {
        ...create,
        before: async (account, context) => {
          const result = await create?.before?.(account, context);
          if (result === false) return false;
          return { data: { ...(typeof result === "object" ? result.data : {}), ...noOAuthTokens } };
        },
      },
      update: {
        ...update,
        before: async (account, context) => {
          const result = await update?.before?.(account, context);
          if (result === false) return false;
          return { data: { ...(typeof result === "object" ? result.data : {}), ...noOAuthTokens } };
        },
      },
    },
  };
}
