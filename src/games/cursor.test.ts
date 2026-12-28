import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, newestFirst } from "./cursor";

describe("cursor", () => {
  it("round-trips", () => {
    const cursor = encodeCursor({ startedAt: 1_700_000_000_000, id: "a1b2-c3" });
    expect(decodeCursor(cursor)).toEqual({ startedAt: 1_700_000_000_000, id: "a1b2-c3" });
  });

  it("rejects malformed values", () => {
    expect(decodeCursor("")).toBeNull();
    expect(decodeCursor("abc_def")).toBeNull();
    expect(decodeCursor("1_'; DROP TABLE game; --")).toBeNull();
    expect(decodeCursor(null)).toBeNull();
  });
});

describe("newestFirst", () => {
  it("orders by start time, then by id, both descending", () => {
    const games = [
      { startedAt: 1, id: "b" },
      { startedAt: 2, id: "a" },
      { startedAt: 1, id: "c" },
    ];
    expect(games.sort(newestFirst)).toEqual([
      { startedAt: 2, id: "a" },
      { startedAt: 1, id: "c" },
      { startedAt: 1, id: "b" },
    ]);
  });
});
