import { readFileSync } from "node:fs";
import { apiToken } from "@schema";
import { asc, db, sql } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import { findApiToken, listApiTokens, replaceApiToken } from "../tokens/store";
import { hashToken } from "../tokens/token";

const USER = "user-1";

const migration = readFileSync(
  new URL("./migrations/20261228185353_strip_analysis_scope.sql", import.meta.url),
  "utf8",
);

describe("strip_analysis_scope migration", () => {
  const t = useTestDb([USER]);

  /** マイグレーションの前に作られたトークンのように、権限の文字列をそのまま入れる */
  async function insertRaw(name: string, scopes: string, token = `kc_${name}`) {
    await t.run(async () => {
      await db.insert(apiToken).values({
        id: name,
        userId: USER,
        name,
        tokenHash: await hashToken(token),
        scopes,
      });
    });
  }

  async function storedScopes() {
    return t.run(() =>
      db
        .select({ id: apiToken.id, scopes: apiToken.scopes })
        .from(apiToken)
        .orderBy(asc(apiToken.id)),
    );
  }

  const applyMigration = () => t.run(() => db.run(sql.raw(migration)));

  it("removes analysis wherever it appears and keeps the other scopes", async () => {
    await insertRaw("a-alone", "analysis");
    await insertRaw("b-start", "analysis games:write");
    await insertRaw("c-end", "games:write analysis");
    await insertRaw("d-middle", "x:read analysis games:write");
    await insertRaw("e-twice", "analysis analysis games:write");
    await insertRaw("f-untouched", "games:write");
    await insertRaw("g-similar", "analysis:read games:write");
    await applyMigration();
    expect(await storedScopes()).toEqual([
      { id: "a-alone", scopes: "" },
      { id: "b-start", scopes: "games:write" },
      { id: "c-end", scopes: "games:write" },
      { id: "d-middle", scopes: "x:read games:write" },
      { id: "e-twice", scopes: "games:write" },
      { id: "f-untouched", scopes: "games:write" },
      { id: "g-similar", scopes: "analysis:read games:write" },
    ]);
  });

  it("lets the shortcut token made with analysis be replaced", async () => {
    const name = "iPhone のショートカット";
    await insertRaw(name, "games:write analysis", "kc_old");
    await applyMigration();
    const result = await t.run(() => replaceApiToken(USER, name, ["games:write"]));
    if (!result.ok) throw new Error(`expected a token, got ${result.error}`);
    expect(await t.run(() => findApiToken("kc_old"))).toBeNull();
    expect((await t.run(() => listApiTokens(USER))).map((row) => row.id)).toEqual([
      result.apiToken.id,
    ]);
  });
});
