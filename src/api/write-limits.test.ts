import { Hono } from "hono";
import type { CloudEnv } from "void";
import { describe, expect, it } from "vitest";
import { webSaveRateLimit } from "@schema";
import { db } from "void/db";
import { useTestDb } from "../test/d1";
import {
  SAVE_GAME_BODY_BYTES,
  WEB_SAVES_PER_DAY,
  WEB_SAVES_PER_WINDOW,
  WRITE_BODY_BYTES,
} from "./limits";
import { RATE_WINDOW_MS } from "./rate-limit";
import { consumeUpload, UPLOADS_PER_WINDOW } from "../tokens/rate-limit";
import { bodyLimitFor, consumeWebSave, limitWrites } from "./write-limits";

// 2027-01-01 00:00 JST
const JAN_1_JST = Date.UTC(2026, 11, 31, 15);
const MINUTE = 60 * 1000;

describe("bodyLimitFor", () => {
  it("allows a larger body only for saving a game", () => {
    expect(bodyLimitFor("POST", "/api/games")).toBe(SAVE_GAME_BODY_BYTES);
    expect(bodyLimitFor("post", "/api/games")).toBe(SAVE_GAME_BODY_BYTES);
    expect(bodyLimitFor("PUT", "/api/games/g1/side")).toBe(WRITE_BODY_BYTES);
    expect(bodyLimitFor("POST", "/api/player-names")).toBe(WRITE_BODY_BYTES);
    expect(bodyLimitFor("PATCH", "/api/player-names/n1")).toBe(WRITE_BODY_BYTES);
    expect(bodyLimitFor("POST", "/api/tokens")).toBe(WRITE_BODY_BYTES);
    expect(bodyLimitFor("DELETE", "/api/games/g1")).toBe(WRITE_BODY_BYTES);
  });

  it("leaves reads, Better Auth and pages alone", () => {
    expect(bodyLimitFor("GET", "/api/games")).toBeNull();
    expect(bodyLimitFor("HEAD", "/api/games")).toBeNull();
    expect(bodyLimitFor("POST", "/api/auth/sign-in/social")).toBeNull();
    expect(bodyLimitFor("POST", "/logout")).toBeNull();
    expect(bodyLimitFor("POST", "/apis")).toBeNull();
  });
});

describe("consumeWebSave", () => {
  const t = useTestDb(["user-1", "user-2"]);

  it("allows 30 saves per 10 minutes and counts again in the next window", async () => {
    const now = JAN_1_JST + 5 * MINUTE;
    for (let i = 0; i < WEB_SAVES_PER_WINDOW; i++) {
      expect(await t.run(() => consumeWebSave("user-1", now + i))).toEqual({ ok: true });
    }
    expect(await t.run(() => consumeWebSave("user-1", now + MINUTE))).toEqual({
      ok: false,
      retryAfterSeconds: 4 * 60,
    });
    expect(await t.run(() => consumeWebSave("user-1", JAN_1_JST + RATE_WINDOW_MS))).toEqual({
      ok: true,
    });
  });

  it("allows 300 saves per day in Japan time", async () => {
    // 300 回送ると遅いので、その日の 299 回目まで送ったところから始める（区切りは別の 10 分）
    await t.run(() =>
      db.insert(webSaveRateLimit).values({
        userId: "user-1",
        windowStart: JAN_1_JST,
        windowCount: 1,
        dayStart: JAN_1_JST,
        dayCount: WEB_SAVES_PER_DAY - 1,
      }),
    );
    const last = JAN_1_JST + 19 * 60 * MINUTE;
    expect(await t.run(() => consumeWebSave("user-1", last))).toEqual({ ok: true });
    const late = JAN_1_JST + 20 * 60 * MINUTE;
    expect(await t.run(() => consumeWebSave("user-1", late))).toEqual({
      ok: false,
      retryAfterSeconds: 4 * 60 * 60,
    });
  });

  it("keeps a budget separate from uploads with API tokens", async () => {
    for (let i = 0; i < UPLOADS_PER_WINDOW; i++) {
      await t.run(() => consumeUpload("user-1", JAN_1_JST));
    }
    expect((await t.run(() => consumeUpload("user-1", JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => consumeWebSave("user-1", JAN_1_JST))).ok).toBe(true);
    for (let i = 1; i < WEB_SAVES_PER_WINDOW; i++) {
      await t.run(() => consumeWebSave("user-1", JAN_1_JST));
    }
    expect((await t.run(() => consumeWebSave("user-1", JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => consumeUpload("user-2", JAN_1_JST))).ok).toBe(true);
  });

  it("counts each user separately", async () => {
    for (let i = 0; i < WEB_SAVES_PER_WINDOW; i++) {
      await t.run(() => consumeWebSave("user-1", JAN_1_JST));
    }
    expect((await t.run(() => consumeWebSave("user-1", JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => consumeWebSave("user-2", JAN_1_JST))).ok).toBe(true);
  });
});

describe("limitWrites", () => {
  const t = useTestDb(["user-1"]);

  /** 01.shared.ts の代わりにユーザーを決め、limitWrites のあとで本文を読むアプリ */
  function app({ token = false }: { token?: boolean } = {}) {
    const seen = { handled: 0 };
    const hono = new Hono<CloudEnv>();
    hono.use(async (c, next) => {
      c.set("shared", { auth: { user: { id: "user-1" } } });
      c.set("tokenRequest", token ? { tokenId: "t1", route: "POST /api/games" } : null);
      await next();
    });
    hono.use(limitWrites);
    hono.post("/api/games", async (c) => {
      seen.handled++;
      const body: { kif: string } = await c.req.json();
      return c.json({ length: body.kif.length }, 201);
    });
    hono.post("/api/player-names", async (c) => {
      seen.handled++;
      return c.json(await c.req.json(), 201);
    });
    return { hono, seen };
  }

  function post(path: string, body: string, headers: Record<string, string> = {}) {
    return new Request(`http://localhost${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(new TextEncoder().encode(body).length),
        ...headers,
      },
      body,
    });
  }

  /** Content-Length を付けずに、少しずつ送る本文 */
  function chunked(path: string, body: string) {
    const bytes = new TextEncoder().encode(body);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 4096) controller.enqueue(bytes.slice(i, i + 4096));
        controller.close();
      },
    });
    return new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
  }

  const kifBody = (length: number) => JSON.stringify({ kif: "a".repeat(length) });

  it("rejects an oversized body by Content-Length without reading it", async () => {
    const { hono, seen } = app();
    const res = await t.run(async () =>
      hono.request(post("/api/games", kifBody(SAVE_GAME_BODY_BYTES))),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(seen.handled).toBe(0);
  });

  it("trusts Content-Length and does not read the body at all", async () => {
    const { hono, seen } = app();
    const req = post("/api/games", kifBody(10), {
      "content-length": String(SAVE_GAME_BODY_BYTES + 1),
    });
    const res = await t.run(async () => hono.request(req));
    expect(res.status).toBe(413);
    expect(req.bodyUsed).toBe(false);
    expect(seen.handled).toBe(0);
  });

  it("rejects an oversized chunked body without passing it on", async () => {
    const { hono, seen } = app();
    const res = await t.run(async () =>
      hono.request(chunked("/api/games", kifBody(SAVE_GAME_BODY_BYTES))),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
    expect(seen.handled).toBe(0);
  });

  it("passes a body within the limit, chunked or not", async () => {
    const { hono, seen } = app();
    const length = SAVE_GAME_BODY_BYTES - 100;
    for (const req of [
      post("/api/games", kifBody(length)),
      chunked("/api/games", kifBody(length)),
    ]) {
      const res = await t.run(async () => hono.request(req));
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ length });
    }
    expect(seen.handled).toBe(2);
  });

  it("uses the smaller limit for other writes", async () => {
    const { hono, seen } = app();
    const big = JSON.stringify({ name: "a".repeat(WRITE_BODY_BYTES) });
    const res = await t.run(async () => hono.request(post("/api/player-names", big)));
    expect(res.status).toBe(413);
    expect(seen.handled).toBe(0);
    const small = await t.run(async () =>
      hono.request(post("/api/player-names", JSON.stringify({ name: "a" }))),
    );
    expect(small.status).toBe(201);
  });

  it("rate-limits saves through the session and answers when to retry", async () => {
    const { hono, seen } = app();
    for (let i = 0; i < WEB_SAVES_PER_WINDOW; i++) {
      const res = await t.run(async () => hono.request(post("/api/games", kifBody(10))));
      expect(res.status).toBe(201);
    }
    const res = await t.run(async () => hono.request(post("/api/games", kifBody(10))));
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "rate_limited" });
    const retryAfter = Number(res.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(RATE_WINDOW_MS / 1000);
    expect(seen.handled).toBe(WEB_SAVES_PER_WINDOW);
  });

  it("does not count oversized bodies or other writes as saves", async () => {
    const { hono } = app();
    for (let i = 0; i < WEB_SAVES_PER_WINDOW; i++) {
      await t.run(async () => hono.request(post("/api/games", kifBody(SAVE_GAME_BODY_BYTES))));
      await t.run(async () =>
        hono.request(post("/api/player-names", JSON.stringify({ name: "a" }))),
      );
    }
    const res = await t.run(async () => hono.request(post("/api/games", kifBody(10))));
    expect(res.status).toBe(201);
  });

  it("does not count oversized chunked bodies as saves", async () => {
    const { hono } = app();
    for (let i = 0; i < WEB_SAVES_PER_WINDOW; i++) {
      const res = await t.run(async () =>
        hono.request(chunked("/api/games", kifBody(SAVE_GAME_BODY_BYTES))),
      );
      expect(res.status).toBe(413);
    }
    const res = await t.run(async () => hono.request(chunked("/api/games", kifBody(10))));
    expect(res.status).toBe(201);
  });

  it("leaves requests with an API token to the token's own count", async () => {
    const { hono, seen } = app({ token: true });
    for (let i = 0; i < WEB_SAVES_PER_WINDOW + 5; i++) {
      const res = await t.run(async () => hono.request(post("/api/games", kifBody(10))));
      expect(res.status).toBe(201);
    }
    expect(seen.handled).toBe(WEB_SAVES_PER_WINDOW + 5);
    // トークンでも、大きすぎる本文は断る
    const big = await t.run(async () =>
      hono.request(post("/api/games", kifBody(SAVE_GAME_BODY_BYTES))),
    );
    expect(big.status).toBe(413);
  });
});
