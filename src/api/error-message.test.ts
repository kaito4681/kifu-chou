import { describe, expect, it } from "vitest";
import { apiErrorCode, apiErrorMessage, errorCodeOf } from "./error-message";

/** void/client の FetchError と同じ形のエラー（テストでは void/client を読み込めない） */
function fetchError(fields: { status?: number; data?: unknown } = {}) {
  const e = new Error("request failed");
  e.name = "FetchError";
  return Object.assign(e, fields);
}

function apiFailure(status: number, data: unknown) {
  return fetchError({ status, data });
}

describe("errorCodeOf", () => {
  it("reads the error code from an API error body", () => {
    expect(errorCodeOf({ error: "not_found" })).toBe("not_found");
    expect(errorCodeOf({ error: "duplicate", gameId: "g1" })).toBe("duplicate");
  });

  it("returns null for other bodies", () => {
    for (const body of [null, "oops", { message: "x" }, { error: 404 }]) {
      expect(errorCodeOf(body)).toBeNull();
    }
  });
});

describe("apiErrorMessage", () => {
  const messages = { not_found: "対局が見つかりません。" };

  it("prefers the screen's own wording", () => {
    const e = apiFailure(404, { error: "not_found" });
    expect(apiErrorCode(e)).toBe("not_found");
    expect(apiErrorMessage(e, messages, "失敗しました。")).toBe("対局が見つかりません。");
  });

  it("falls back to the common wording, then to the given fallback", () => {
    expect(apiErrorMessage(apiFailure(401, { error: "unauthorized" }), messages, "x")).toContain(
      "ログイン",
    );
    expect(apiErrorMessage(apiFailure(500, { error: "boom" }), messages, "失敗しました。")).toBe(
      "失敗しました。",
    );
    expect(apiErrorMessage(new Error("boom"), messages, "失敗しました。")).toBe("失敗しました。");
  });

  it("has common wording for a body too large and too many requests", () => {
    expect(apiErrorMessage(apiFailure(413, { error: "too_large" }), messages, "x")).toContain(
      "大きすぎ",
    );
    expect(apiErrorMessage(apiFailure(429, { error: "rate_limited" }), messages, "x")).toContain(
      "しばらく",
    );
  });

  it("tells when no response came back", () => {
    expect(apiErrorMessage(fetchError(), messages, "x")).toContain("通信");
  });
});
