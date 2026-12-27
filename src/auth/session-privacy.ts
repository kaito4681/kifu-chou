import type { VoidAuthConfigContext } from "void/auth";

type DatabaseHooks = NonNullable<VoidAuthConfigContext["defaults"]["databaseHooks"]>;

const noClientInfo = { ipAddress: null, userAgent: null };

// Better Auth はセッションに IP アドレスと User-Agent を必ず書き込む。User-Agent には止める設定がなく、
// IP の記録を止める設定（disableIpTracking）はレート制限まで止めてしまうので、DB に書く直前で消す。
// 更新時にも消すのは、この変更より前に作られたセッションに残っている値を次の更新で消すため
export function withoutSessionClientInfo(hooks: DatabaseHooks = {}): DatabaseHooks {
  const create = hooks.session?.create;
  const update = hooks.session?.update;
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
      update: {
        ...update,
        before: async (session, context) => {
          const result = await update?.before?.(session, context);
          if (result === false) return false;
          return { data: { ...(typeof result === "object" ? result.data : {}), ...noClientInfo } };
        },
      },
    },
  };
}
