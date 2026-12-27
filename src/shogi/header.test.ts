import { describe, expect, it } from "vitest";
import { formatKifDateTime, parseKifDateTime, timeControlKind } from "./header";

describe("parseKifDateTime", () => {
  it("reads a KIF datetime as JST and returns unix milliseconds", () => {
    expect(parseKifDateTime("2026/12/27 03:25:34")).toBe(Date.parse("2026-12-27T03:25:34+09:00"));
  });

  it("accepts a weekday and a missing seconds field", () => {
    expect(parseKifDateTime("2026/1/5(月) 9:05")).toBe(Date.parse("2026-01-05T09:05:00+09:00"));
  });

  it("returns null for unreadable, out-of-range or nonexistent dates", () => {
    expect(parseKifDateTime("昨日の夜")).toBeNull();
    expect(parseKifDateTime("2026/13/01 00:00:00")).toBeNull();
    expect(parseKifDateTime("2026/02/30 00:00:00")).toBeNull();
  });

  it("round-trips through formatKifDateTime", () => {
    const ms = parseKifDateTime("2026/01/01 00:00:00");
    expect(ms).toBe(Date.parse("2025-12-31T15:00:00Z"));
    expect(formatKifDateTime(ms ?? 0)).toBe("2026/01/01 00:00:00");
  });
});

describe("timeControlKind", () => {
  it.each([
    ["10分切れ負け", undefined, "10m"],
    ["3分切れ負け", undefined, "3m"],
    ["3分切れ負け", "0秒", "3m"],
    ["0分", "10秒", "10s"],
    ["10分", "10秒", "other"],
    ["1時間30分", "30秒", "other"],
    ["おまかせ", undefined, "other"],
    [undefined, undefined, "other"],
  ] as const)("classifies %s with byoyomi %s as %s", (timeLimit, byoyomi, kind) => {
    expect(timeControlKind(timeLimit, byoyomi)).toBe(kind);
  });
});
