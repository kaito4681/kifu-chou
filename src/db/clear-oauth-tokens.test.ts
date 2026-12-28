import { readFileSync } from "node:fs";
import { accountTable } from "@auth-schema";
import { asc, db, sql } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";

const USERS = ["user-1", "user-2"];

const migration = readFileSync(
  new URL("./migrations/20261228204750_clear_oauth_tokens.sql", import.meta.url),
  "utf8",
);

describe("clear_oauth_tokens migration", () => {
  const t = useTestDb(USERS);

  /** 保存しないようにする前に作られた行のように、トークンを入れておく */
  async function insertAccount(userId: string, withTokens: boolean) {
    const now = new Date();
    await t.run(async () => {
      await db.insert(accountTable).values({
        id: `account-${userId}`,
        userId,
        providerId: "google",
        accountId: `sub-${userId}`,
        scope: "openid",
        createdAt: now,
        updatedAt: now,
        ...(withTokens
          ? {
              accessToken: "ya29.access",
              refreshToken: "1//refresh",
              idToken: "eyJ.id.token",
              accessTokenExpiresAt: new Date(now.getTime() + 3_600_000),
              refreshTokenExpiresAt: new Date(now.getTime() + 86_400_000),
            }
          : {}),
      });
    });
  }

  const applyMigration = () => t.run(() => db.run(sql.raw(migration)));

  it("clears the stored tokens and keeps the login identity", async () => {
    await insertAccount("user-1", true);
    await insertAccount("user-2", false);
    await applyMigration();
    const rows = await t.run(() =>
      db.select().from(accountTable).orderBy(asc(accountTable.userId)),
    );
    expect(
      rows.map((row) => ({
        userId: row.userId,
        providerId: row.providerId,
        accountId: row.accountId,
        scope: row.scope,
        accessToken: row.accessToken,
        refreshToken: row.refreshToken,
        idToken: row.idToken,
        accessTokenExpiresAt: row.accessTokenExpiresAt,
        refreshTokenExpiresAt: row.refreshTokenExpiresAt,
      })),
    ).toEqual(
      USERS.map((userId) => ({
        userId,
        providerId: "google",
        accountId: `sub-${userId}`,
        scope: "openid",
        accessToken: null,
        refreshToken: null,
        idToken: null,
        accessTokenExpiresAt: null,
        refreshTokenExpiresAt: null,
      })),
    );
  });
});
