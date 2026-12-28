/**
 * ローカルの D1（メモリ上）でデータベースを使う処理を試すためのテスト用の道具。
 * マイグレーションを当てた空のデータベースを、テストごとに作り直す。
 */
import { userTable } from "@auth-schema";
import { db } from "void/db";
import { createTestEnv, type TestEnv } from "void/testing";
import { afterAll, beforeAll, beforeEach } from "vitest";

export type TestDb = {
  /** void/db を使う処理を 1 回のリクエストとして動かす */
  run<T>(fn: () => Promise<T>): Promise<T>;
};

/** describe の中で呼ぶ。users のユーザーを、テストごとに作り直したデータベースに入れておく */
export function useTestDb(users: readonly string[]): TestDb {
  let env: TestEnv | null = null;
  const current = () => {
    if (!env) throw new Error("the test database is not ready");
    return env;
  };

  beforeAll(async () => {
    env = await createTestEnv();
  }, 60_000);
  afterAll(() => env?.dispose());
  beforeEach(async () => {
    await current().reset();
    await current().run(async () => {
      const now = new Date();
      await db.insert(userTable).values(
        users.map((id) => ({
          id,
          name: "",
          email: `${id}@test.invalid`,
          emailVerified: false,
          createdAt: now,
          updatedAt: now,
        })),
      );
    });
  });

  return { run: (fn) => current().run(fn) };
}
