import { describe, expect, it } from "vitest";
import { formatJstDateTime, formatJstDay, formatJstTime, jstDateKey } from "./labels";

describe("JST formatting", () => {
  // 2026/12/27 00:05 JST（UTC ではまだ 26 日）
  const ms = Date.UTC(2026, 11, 26, 15, 5);

  it("uses Japan time regardless of the machine's time zone", () => {
    expect(jstDateKey(ms)).toBe("2026-12-27");
    expect(formatJstTime(ms)).toBe("00:05");
    expect(formatJstDateTime(ms)).toBe("2026/12/27 00:05");
  });

  it("adds the year to the day heading only for other years", () => {
    expect(formatJstDay(ms, ms)).toBe("12月27日(日)");
    expect(formatJstDay(ms, Date.UTC(2027, 5, 1))).toBe("2026年12月27日(日)");
  });
});
