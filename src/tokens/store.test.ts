import { apiToken } from "@schema";
import { db, eq } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import { checkTokenName, MAX_API_TOKENS, MAX_TOKEN_NAME_LENGTH } from "./name";
import {
  createApiToken,
  deleteApiToken,
  findApiToken,
  LAST_USED_INTERVAL_MS,
  lastUsedIsStale,
  listApiTokens,
  replaceApiToken,
  touchApiToken,
} from "./store";
import { hashToken } from "./token";

const USER = "user-1";
const OTHER = "user-2";

describe("api tokens", () => {
  const t = useTestDb([USER, OTHER]);

  async function create(name = "iPhone", userId = USER) {
    const result = await t.run(() => createApiToken(userId, name, ["games:write"]));
    if (!result.ok) throw new Error(`expected a token, got ${result.error}`);
    return result;
  }

  it("returns the plain token once and stores only its hash", async () => {
    const created = await create(" iPhone ");
    expect(created.token).toMatch(/^kc_/);
    expect(created.apiToken).toEqual({
      id: expect.any(String),
      name: "iPhone",
      scopes: ["games:write"],
      createdAt: expect.any(Number),
      lastUsedAt: null,
    });
    const [row] = await t.run(() =>
      db.select().from(apiToken).where(eq(apiToken.id, created.apiToken.id)),
    );
    expect(row?.tokenHash).toBe(await hashToken(created.token));
    expect(JSON.stringify(row)).not.toContain(created.token);
  });

  it("lists only the user's own tokens in the order they were made", async () => {
    const a = await create("a");
    const b = await create("b");
    await create("other", OTHER);
    expect((await t.run(() => listApiTokens(USER))).map((row) => row.id)).toEqual([
      a.apiToken.id,
      b.apiToken.id,
    ]);
  });

  it("stores the scopes without duplicates", async () => {
    const result = await t.run(() => createApiToken(USER, "x", ["games:write", "games:write"]));
    if (!result.ok) throw new Error("expected a token");
    expect(result.apiToken.scopes).toEqual(["games:write"]);
    const [row] = await t.run(() =>
      db.select().from(apiToken).where(eq(apiToken.id, result.apiToken.id)),
    );
    expect(row?.scopes).toBe("games:write");
  });

  it("hides the removed analysis scope of tokens stored before", async () => {
    const created = await create();
    await t.run(() =>
      db
        .update(apiToken)
        .set({ scopes: "games:write analysis" })
        .where(eq(apiToken.id, created.apiToken.id)),
    );
    expect((await t.run(() => listApiTokens(USER)))[0]?.scopes).toEqual(["games:write"]);
  });

  it("rejects empty and too long names", async () => {
    expect(await t.run(() => createApiToken(USER, "  ", ["games:write"]))).toEqual({
      ok: false,
      error: "name_empty",
    });
    const long = "x".repeat(MAX_TOKEN_NAME_LENGTH + 1);
    expect(await t.run(() => createApiToken(USER, long, ["games:write"]))).toEqual({
      ok: false,
      error: "name_too_long",
    });
    expect(checkTokenName("x".repeat(MAX_TOKEN_NAME_LENGTH))).toEqual({
      ok: true,
      name: "x".repeat(MAX_TOKEN_NAME_LENGTH),
    });
  });

  it("keeps the limit even when tokens are made at the same time", async () => {
    for (let i = 0; i < MAX_API_TOKENS - 1; i++) await create(`t${i}`);
    const results = await Promise.all(
      ["a", "b", "c"].map((name) => t.run(() => createApiToken(USER, name, ["games:write"]))),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, error: "token_limit" },
      { ok: false, error: "token_limit" },
    ]);
    expect(await t.run(() => listApiTokens(USER))).toHaveLength(MAX_API_TOKENS);
    // 他の人の数には関係しない
    await create("other", OTHER);
  });

  it("finds a token by its value until it is deleted", async () => {
    const created = await create();
    expect(await t.run(() => findApiToken(created.token))).toEqual({
      id: created.apiToken.id,
      userId: USER,
      scopes: ["games:write"],
      lastUsedAt: null,
    });
    expect(await t.run(() => deleteApiToken(OTHER, created.apiToken.id))).toBe(false);
    expect(await t.run(() => deleteApiToken(USER, created.apiToken.id))).toBe(true);
    expect(await t.run(() => deleteApiToken(USER, created.apiToken.id))).toBe(false);
    expect(await t.run(() => findApiToken(created.token))).toBeNull();
  });

  it("does not find malformed or unknown tokens", async () => {
    await create();
    expect(await t.run(() => findApiToken(""))).toBeNull();
    expect(await t.run(() => findApiToken(`kc_${"A".repeat(43)}`))).toBeNull();
  });

  it("writes the last used time at most once an hour", async () => {
    const created = await create();
    const id = created.apiToken.id;
    const lastUsed = async () => (await t.run(() => findApiToken(created.token)))?.lastUsedAt;
    const now = 1_800_000_000_000;
    await t.run(() => touchApiToken(id, now));
    expect(await lastUsed()).toBe(now);
    await t.run(() => touchApiToken(id, now + LAST_USED_INTERVAL_MS - 1));
    expect(await lastUsed()).toBe(now);
    await t.run(() => touchApiToken(id, now + LAST_USED_INTERVAL_MS));
    expect(await lastUsed()).toBe(now + LAST_USED_INTERVAL_MS);
  });

  it("decides when the last used time is stale", () => {
    expect(lastUsedIsStale(null, 0)).toBe(true);
    expect(lastUsedIsStale(1000, 1000 + LAST_USED_INTERVAL_MS - 1)).toBe(false);
    expect(lastUsedIsStale(1000, 1000 + LAST_USED_INTERVAL_MS)).toBe(true);
  });
  describe("replacing by name", () => {
    async function replace(name = "iPhone のショートカット", userId = USER) {
      const result = await t.run(() => replaceApiToken(userId, name, ["games:write"]));
      if (!result.ok) throw new Error(`expected a token, got ${result.error}`);
      return result;
    }

    it("revokes older tokens with the same name and keeps the others", async () => {
      const keep = await create("mac");
      const old = await replace();
      const otherUser = await replace(undefined, OTHER);
      const next = await replace(" iPhone のショートカット ");
      expect((await t.run(() => listApiTokens(USER))).map((row) => row.id)).toEqual([
        keep.apiToken.id,
        next.apiToken.id,
      ]);
      expect(await t.run(() => findApiToken(old.token))).toBeNull();
      expect(await t.run(() => findApiToken(next.token))).not.toBeNull();
      expect(await t.run(() => findApiToken(otherUser.token))).not.toBeNull();
    });

    it("keeps a same-name token with other scopes", async () => {
      // 前にあった analysis の権限も持つトークン
      const manual = await create("iPhone のショートカット");
      await t.run(() =>
        db
          .update(apiToken)
          .set({ scopes: "games:write analysis" })
          .where(eq(apiToken.id, manual.apiToken.id)),
      );
      const next = await replace();
      expect(await t.run(() => findApiToken(manual.token))).not.toBeNull();
      expect(await t.run(() => findApiToken(next.token))).not.toBeNull();
    });

    it("does not count the replaced tokens toward the limit", async () => {
      for (let i = 0; i < MAX_API_TOKENS - 1; i++) await create(`t${i}`);
      const old = await replace();
      const next = await replace();
      expect(await t.run(() => listApiTokens(USER))).toHaveLength(MAX_API_TOKENS);
      expect(await t.run(() => findApiToken(old.token))).toBeNull();
      expect(await t.run(() => findApiToken(next.token))).not.toBeNull();
    });

    it("keeps the old token when the new one cannot be made", async () => {
      for (let i = 0; i < MAX_API_TOKENS; i++) await create(`t${i}`);
      expect(await t.run(() => replaceApiToken(USER, "new", ["games:write"]))).toEqual({
        ok: false,
        error: "token_limit",
      });
      expect(await t.run(() => listApiTokens(USER))).toHaveLength(MAX_API_TOKENS);
      expect(await t.run(() => replaceApiToken(USER, " ", ["games:write"]))).toEqual({
        ok: false,
        error: "name_empty",
      });
    });

    it("leaves tokens with the same name alone when creating normally", async () => {
      const a = await create("same");
      const b = await create("same");
      expect((await t.run(() => listApiTokens(USER))).map((row) => row.id)).toEqual([
        a.apiToken.id,
        b.apiToken.id,
      ]);
    });
  });
});
