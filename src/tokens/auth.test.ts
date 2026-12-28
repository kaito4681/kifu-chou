import { apiToken } from "@schema";
import { db, eq } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import { authorizeToken, usesTokenAuth } from "./auth";
import { UPLOADS_PER_WINDOW } from "./rate-limit";
import type { ApiScope } from "./scopes";
import { createApiToken, deleteApiToken, findApiToken } from "./store";

describe("usesTokenAuth", () => {
  it("covers the app's API but not Better Auth, public APIs or pages", () => {
    expect(usesTokenAuth("/api/games")).toBe(true);
    expect(usesTokenAuth("/api/tokens")).toBe(true);
    expect(usesTokenAuth("/api/auth/get-session")).toBe(false);
    expect(usesTokenAuth("/api/health")).toBe(false);
    expect(usesTokenAuth("/mypage")).toBe(false);
    expect(usesTokenAuth("/apis")).toBe(false);
  });
});

describe("authorizeToken", () => {
  const t = useTestDb(["user-1"]);
  const NOW = Date.UTC(2027, 0, 1);

  async function newToken(scopes: ApiScope[]) {
    const result = await t.run(() => createApiToken("user-1", "x", scopes));
    if (!result.ok) throw new Error("expected a token");
    return result;
  }

  it("accepts a token for a route its scopes allow", async () => {
    const { token, apiToken } = await newToken(["games:write"]);
    expect(await t.run(() => authorizeToken(token, "POST", "/api/games", NOW))).toEqual({
      ok: true,
      token: expect.objectContaining({ id: apiToken.id, userId: "user-1" }),
      route: "POST /api/games",
    });
  });

  it("rejects unknown, malformed and revoked tokens with invalid_token", async () => {
    const { token, apiToken } = await newToken(["games:write"]);
    await t.run(() => deleteApiToken("user-1", apiToken.id));
    for (const value of [token, "", "kc_nope", `kc_${"B".repeat(43)}`]) {
      expect(await t.run(() => authorizeToken(value, "POST", "/api/games", NOW))).toEqual({
        ok: false,
        status: 401,
        error: "invalid_token",
      });
    }
  });

  it("rejects routes outside the scopes with insufficient_scope", async () => {
    const { token } = await newToken(["games:write"]);
    for (const [method, path] of [
      ["GET", "/api/games"],
      ["GET", "/api/games/g1"],
      ["HEAD", "/api/games/g1"],
      ["DELETE", "/api/games/g1"],
      ["GET", "/api/tokens"],
      ["POST", "/api/tokens"],
    ] as const) {
      expect(await t.run(() => authorizeToken(token, method, path, NOW))).toEqual({
        ok: false,
        status: 403,
        error: "insufficient_scope",
      });
    }
  });

  it("rate-limits uploads and answers when to retry", async () => {
    const { token } = await newToken(["games:write"]);
    for (let i = 0; i < UPLOADS_PER_WINDOW; i++) {
      expect((await t.run(() => authorizeToken(token, "POST", "/api/games", NOW))).ok).toBe(true);
    }
    expect(await t.run(() => authorizeToken(token, "POST", "/api/games", NOW))).toEqual({
      ok: false,
      status: 429,
      error: "rate_limited",
      retryAfterSeconds: 600,
    });
  });

  it("shares the upload count between the user's tokens and keeps it when a token is remade", async () => {
    const a = await newToken(["games:write"]);
    const b = await newToken(["games:write"]);
    for (let i = 0; i < UPLOADS_PER_WINDOW / 2; i++) {
      expect((await t.run(() => authorizeToken(a.token, "POST", "/api/games", NOW))).ok).toBe(true);
      expect((await t.run(() => authorizeToken(b.token, "POST", "/api/games", NOW))).ok).toBe(true);
    }
    expect((await t.run(() => findApiToken(b.token)))?.lastUsedAt).toBe(NOW);
    await t.run(() => deleteApiToken("user-1", a.apiToken.id));
    await t.run(() => deleteApiToken("user-1", b.apiToken.id));
    const fresh = await newToken(["games:write"]);
    expect((await t.run(() => authorizeToken(fresh.token, "POST", "/api/games", NOW))).ok).toBe(
      false,
    );
  });

  it("ignores the removed analysis scope of tokens stored before", async () => {
    const legacy = await newToken(["games:write"]);
    await t.run(() =>
      db.update(apiToken).set({ scopes: "analysis" }).where(eq(apiToken.id, legacy.apiToken.id)),
    );
    for (const [method, path] of [
      ["GET", "/api/games"],
      ["GET", "/api/games/g1"],
      ["POST", "/api/games"],
    ] as const) {
      expect(await t.run(() => authorizeToken(legacy.token, method, path, NOW))).toEqual({
        ok: false,
        status: 403,
        error: "insufficient_scope",
      });
    }

    await t.run(() =>
      db
        .update(apiToken)
        .set({ scopes: "games:write analysis" })
        .where(eq(apiToken.id, legacy.apiToken.id)),
    );
    expect((await t.run(() => findApiToken(legacy.token)))?.scopes).toEqual(["games:write"]);
    expect((await t.run(() => authorizeToken(legacy.token, "POST", "/api/games", NOW))).ok).toBe(
      true,
    );
    expect(await t.run(() => authorizeToken(legacy.token, "GET", "/api/games", NOW))).toEqual({
      ok: false,
      status: 403,
      error: "insufficient_scope",
    });
  });
});
