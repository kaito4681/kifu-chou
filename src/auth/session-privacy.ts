import type { VoidAuthConfigContext } from "void/auth";

type DatabaseHooks = NonNullable<VoidAuthConfigContext["defaults"]["databaseHooks"]>;

const noClientInfo = { ipAddress: null, userAgent: null };

// Better Auth はセッションに IP アドレスと User-Agent を必ず書き込む。User-Agent には止める設定がなく、
// IP の記録を止める設定（disableIpTracking）はレート制限まで止めてしまうので、DB に書く直前で消す。
// この変更より前に作られた行の値は、マイグレーション（clear_session_client_info）で消している
export function withoutSessionClientInfo(hooks: DatabaseHooks = {}): DatabaseHooks {
  const create = hooks.session?.create;
  return {
    ...hooks,
    session: {
      ...hooks.session,
      create: {
        ...create,
        before: async (session, context) => {
          const result = await create?.before?.(session, context);
          if (result === false) return false;
          return { data: { ...(typeof result === "object" ? result.data : {}), ...noClientInfo } };
        },
      },
    },
  };
}
