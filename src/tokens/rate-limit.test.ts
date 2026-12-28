import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import {
  consumeUpload,
  dayStart,
  retryAfterSeconds,
  UPLOAD_WINDOW_MS,
  UPLOADS_PER_DAY,
  UPLOADS_PER_WINDOW,
  windowStart,
} from "./rate-limit";
import { createApiToken, deleteApiToken, findApiToken } from "./store";

// 2027-01-01 00:00 JST
const JAN_1_JST = Date.UTC(2026, 11, 31, 15);
const MINUTE = 60 * 1000;

describe("rate limit windows", () => {
  it("starts a window every 10 minutes", () => {
    expect(windowStart(JAN_1_JST + 3 * MINUTE)).toBe(JAN_1_JST);
    expect(windowStart(JAN_1_JST + 10 * MINUTE)).toBe(JAN_1_JST + 10 * MINUTE);
  });

  it("starts a day at midnight in Japan", () => {
    expect(dayStart(JAN_1_JST)).toBe(JAN_1_JST);
    expect(dayStart(JAN_1_JST + 23 * 60 * MINUTE)).toBe(JAN_1_JST);
    expect(dayStart(JAN_1_JST - 1)).toBe(JAN_1_JST - 24 * 60 * MINUTE);
  });

  it("tells when the next window or day starts", () => {
    const now = JAN_1_JST + 3 * MINUTE;
    const full = { windowStart: JAN_1_JST, windowCount: UPLOADS_PER_WINDOW };
    expect(retryAfterSeconds(now, { ...full, dayStart: JAN_1_JST, dayCount: 10 })).toBe(7 * 60);
    expect(
      retryAfterSeconds(now, { ...full, dayStart: JAN_1_JST, dayCount: UPLOADS_PER_DAY }),
    ).toBe(24 * 60 * 60 - 3 * 60);
  });
});

describe("consumeUpload", () => {
  const t = useTestDb(["user-1", "user-2"]);

  async function newToken(userId = "user-1") {
    const result = await t.run(() => createApiToken(userId, "iPhone", ["games:write"]));
    if (!result.ok) throw new Error("expected a token");
    return result;
  }

  it("allows 10 uploads per 10 minutes and counts again in the next window", async () => {
    const { apiToken } = await newToken();
    const now = JAN_1_JST + 5 * MINUTE;
    for (let i = 0; i < UPLOADS_PER_WINDOW; i++) {
      expect(await t.run(() => consumeUpload("user-1", apiToken.id, now + i))).toEqual({
        ok: true,
      });
    }
    expect(await t.run(() => consumeUpload("user-1", apiToken.id, now + 60_000))).toEqual({
      ok: false,
      retryAfterSeconds: 4 * 60,
    });
    expect(
      await t.run(() => consumeUpload("user-1", apiToken.id, JAN_1_JST + UPLOAD_WINDOW_MS)),
    ).toEqual({
      ok: true,
    });
  });

  it("keeps the window limit when uploads come at the same time", async () => {
    const { apiToken } = await newToken();
    const results = await Promise.all(
      Array.from({ length: UPLOADS_PER_WINDOW + 5 }, () =>
        t.run(() => consumeUpload("user-1", apiToken.id, JAN_1_JST)),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(UPLOADS_PER_WINDOW);
  });

  it("allows 100 uploads per day in Japan time", async () => {
    const { apiToken } = await newToken();
    for (let i = 0; i < UPLOADS_PER_DAY; i++) {
      // 1 回ずつ別の 10 分に送り、10 分の上限に当たらないようにする
      const now = JAN_1_JST + (i % 144) * UPLOAD_WINDOW_MS;
      expect((await t.run(() => consumeUpload("user-1", apiToken.id, now))).ok).toBe(true);
    }
    const late = JAN_1_JST + 20 * 60 * MINUTE;
    expect(await t.run(() => consumeUpload("user-1", apiToken.id, late))).toEqual({
      ok: false,
      retryAfterSeconds: 4 * 60 * 60,
    });
    expect(
      (await t.run(() => consumeUpload("user-1", apiToken.id, JAN_1_JST + 24 * 60 * MINUTE))).ok,
    ).toBe(true);
  });

  it("shares the count between tokens of the same user and records the last use", async () => {
    const a = await newToken();
    const b = await newToken();
    for (let i = 0; i < UPLOADS_PER_WINDOW / 2; i++) {
      expect((await t.run(() => consumeUpload("user-1", a.apiToken.id, JAN_1_JST))).ok).toBe(true);
      expect((await t.run(() => consumeUpload("user-1", b.apiToken.id, JAN_1_JST))).ok).toBe(true);
    }
    expect((await t.run(() => consumeUpload("user-1", a.apiToken.id, JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => consumeUpload("user-1", b.apiToken.id, JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => findApiToken(b.token)))?.lastUsedAt).toBe(JAN_1_JST);
  });

  it("does not reset the count when a token is deleted and made again", async () => {
    const old = await newToken();
    for (let i = 0; i < UPLOADS_PER_WINDOW; i++) {
      await t.run(() => consumeUpload("user-1", old.apiToken.id, JAN_1_JST));
    }
    await t.run(() => deleteApiToken("user-1", old.apiToken.id));
    const fresh = await newToken();
    expect(await t.run(() => consumeUpload("user-1", fresh.apiToken.id, JAN_1_JST))).toEqual({
      ok: false,
      retryAfterSeconds: 10 * 60,
    });
    expect((await t.run(() => findApiToken(fresh.token)))?.lastUsedAt).toBeNull();
  });

  it("counts each user separately", async () => {
    const a = await newToken("user-1");
    const b = await newToken("user-2");
    for (let i = 0; i < UPLOADS_PER_WINDOW; i++) {
      await t.run(() => consumeUpload("user-1", a.apiToken.id, JAN_1_JST));
    }
    expect((await t.run(() => consumeUpload("user-1", a.apiToken.id, JAN_1_JST))).ok).toBe(false);
    expect((await t.run(() => consumeUpload("user-2", b.apiToken.id, JAN_1_JST))).ok).toBe(true);
  });
});
