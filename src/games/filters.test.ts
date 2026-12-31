import { describe, expect, it } from "vitest";
import { EMPTY_FILTER, filterToQuery, jstDayStart, matchesFilter, parseFilter } from "./filters";
import type { GameSummary } from "./types";

function game(overrides: Partial<GameSummary> = {}): GameSummary {
  return {
    id: "g1",
    source: "shogiwars",
    // 2026/12/27 21:00 JST
    startedAt: Date.UTC(2026, 11, 27, 12, 0),
    endedAt: null,
    timeControl: "3m",
    rule: "normal",
    handicap: "平手",
    senteName: "me",
    senteRank: "1級",
    goteName: "Rival_One",
    goteRank: "初段",
    winner: "sente",
    resultReason: "resign",
    moveCount: 80,
    movesHash: "0".repeat(64),
    mySide: "sente",
    mySideManual: false,
    ...overrides,
  };
}

describe("parseFilter", () => {
  it("reads every known parameter", () => {
    expect(
      parseFilter({
        tc: "3m",
        rule: "sprint",
        result: "loss",
        side: "gote",
        opponent: "  rival ",
        from: "2026-12-01",
        to: "2026-12-27",
        source: "shogiwars",
      }),
    ).toEqual({
      timeControl: "3m",
      rule: "sprint",
      result: "loss",
      side: "gote",
      opponent: "rival",
      from: "2026-12-01",
      to: "2026-12-27",
      source: "shogiwars",
    });
  });

  it("treats unknown or malformed values as no filter", () => {
    expect(
      parseFilter({
        tc: "5m",
        rule: "tsumeshogi",
        result: "",
        side: "black",
        opponent: "   ",
        from: "2026-02-30",
        to: "x",
      }),
    ).toEqual(EMPTY_FILTER);
  });

  it("uses the first value when a parameter is repeated", () => {
    expect(parseFilter({ tc: ["3m", "10m"], result: [] })).toEqual({
      ...EMPTY_FILTER,
      timeControl: "3m",
    });
  });

  it("caps the opponent name length", () => {
    expect(parseFilter({ opponent: "a".repeat(100) }).opponent).toHaveLength(40);
  });

  it("round-trips through the query string", () => {
    const filter = parseFilter({ tc: "10s", opponent: "neko", to: "2026-12-27" });
    expect(parseFilter(filterToQuery(filter))).toEqual(filter);
    expect(filterToQuery(EMPTY_FILTER)).toEqual({});
  });
});

describe("jstDayStart", () => {
  it("returns midnight in Japan time", () => {
    expect(jstDayStart("2026-12-27")).toBe(Date.UTC(2026, 11, 26, 15, 0));
  });

  it("rejects dates that do not exist", () => {
    expect(jstDayStart("2026-02-30")).toBeNull();
    expect(jstDayStart("2026-13-01")).toBeNull();
    expect(jstDayStart("2026-00-15")).toBeNull();
  });

  it("treats years before 1000 as unfinished input", () => {
    expect(jstDayStart("0020-12-01")).toBeNull();
    expect(jstDayStart("0202-12-01")).toBeNull();
    expect(jstDayStart("1000-01-01")).not.toBeNull();
  });
});

describe("matchesFilter", () => {
  it("matches the result from my side", () => {
    expect(matchesFilter(game(), { ...EMPTY_FILTER, result: "win" })).toBe(true);
    expect(matchesFilter(game({ mySide: "gote" }), { ...EMPTY_FILTER, result: "loss" })).toBe(true);
    expect(matchesFilter(game({ winner: null }), { ...EMPTY_FILTER, result: "unknown" })).toBe(
      true,
    );
  });

  it("excludes games without my side from result and side filters", () => {
    for (const mySide of [null, "none"] as const) {
      expect(matchesFilter(game({ mySide }), { ...EMPTY_FILTER, result: "win" })).toBe(false);
      expect(matchesFilter(game({ mySide }), { ...EMPTY_FILTER, side: "sente" })).toBe(false);
    }
  });

  it("searches the opponent name, ignoring case", () => {
    expect(matchesFilter(game(), { ...EMPTY_FILTER, opponent: "rival" })).toBe(true);
    expect(matchesFilter(game(), { ...EMPTY_FILTER, opponent: "me" })).toBe(false);
    // 自分の側が決まっていなければ、どちらの名前でも探せる
    expect(matchesFilter(game({ mySide: null }), { ...EMPTY_FILTER, opponent: "me" })).toBe(true);
  });

  it("includes both ends of the date range in Japan time", () => {
    const at = (h: number, m: number) => game({ startedAt: Date.UTC(2026, 11, 26, h, m) });
    const filter = { ...EMPTY_FILTER, from: "2026-12-27", to: "2026-12-27" };
    // 2026/12/27 00:00 JST と 23:59 JST
    expect(matchesFilter(at(15, 0), filter)).toBe(true);
    expect(matchesFilter(at(14, 59), filter)).toBe(false);
    expect(matchesFilter(game({ startedAt: Date.UTC(2026, 11, 27, 14, 59) }), filter)).toBe(true);
    expect(matchesFilter(game({ startedAt: Date.UTC(2026, 11, 27, 15, 0) }), filter)).toBe(false);
  });

  it("filters by rule", () => {
    expect(matchesFilter(game(), { ...EMPTY_FILTER, rule: "normal" })).toBe(true);
    expect(matchesFilter(game(), { ...EMPTY_FILTER, rule: "sprint" })).toBe(false);
    expect(matchesFilter(game({ rule: "tsume" }), { ...EMPTY_FILTER, rule: "tsume" })).toBe(true);
  });

  it("filters by time control and source", () => {
    expect(matchesFilter(game(), { ...EMPTY_FILTER, timeControl: "10m" })).toBe(false);
    expect(matchesFilter(game(), { ...EMPTY_FILTER, source: "other" })).toBe(false);
    expect(matchesFilter(game(), { ...EMPTY_FILTER, timeControl: "3m", source: "shogiwars" })).toBe(
      true,
    );
  });
});
