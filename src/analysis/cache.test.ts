import { describe, expect, it } from "vitest";
import {
  CACHE_FORMAT,
  cacheKey,
  isUsable,
  KEY_PATH,
  pickLatest,
  type CachedAnalysis,
} from "./cache";

function record(overrides: Partial<CachedAnalysis> = {}): CachedAnalysis {
  return {
    format: CACHE_FORMAT,
    gameId: "g1",
    engineId: "yaneuraou-abc-123",
    evalId: "tsuyouraou-11micro-20261001",
    movetimeMs: 200,
    movesHash: "h1",
    engineLabel: "やねうら王",
    evals: [null, null, null],
    deep: [null, null, null],
    complete: false,
    updatedAt: 1,
    ...overrides,
  };
}

describe("cacheKey", () => {
  it("combines the game, engine, eval and time per position", () => {
    expect(cacheKey({ gameId: "g1", engineId: "e1", evalId: "v1", movetimeMs: 200 })).toEqual([
      CACHE_FORMAT,
      "g1",
      "e1",
      "v1",
      200,
    ]);
  });

  it("differs when any part differs", () => {
    const base = { gameId: "g1", engineId: "e1", evalId: "v1", movetimeMs: 200 };
    const keys = [
      base,
      { ...base, gameId: "g2" },
      { ...base, engineId: "e2" },
      { ...base, evalId: "v2" },
      { ...base, movetimeMs: 1000 },
    ].map((k) => JSON.stringify(cacheKey(k)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("cache format", () => {
  it("puts the format first in the key so results saved before verified marks are not reused", () => {
    expect(CACHE_FORMAT).toBeGreaterThanOrEqual(2);
    expect(KEY_PATH[0]).toBe("format");
    expect(cacheKey({ gameId: "g1", engineId: "e1", evalId: "v1", movetimeMs: 200 })[0]).toBe(
      CACHE_FORMAT,
    );
  });

  it("rejects records of an older format or without deep results", () => {
    const game = { movesHash: "h1", positions: 3 };
    expect(isUsable(record({ format: 1 }), game)).toBe(false);
    const { deep: _, ...withoutDeep } = record();
    expect(isUsable(withoutDeep as CachedAnalysis, game)).toBe(false);
    expect(isUsable(record({ deep: [null] }), game)).toBe(false);
    expect(pickLatest([record({ format: 1 })], game)).toBeUndefined();
  });
});

describe("isUsable", () => {
  it("requires the same moves and number of positions", () => {
    expect(isUsable(record(), { movesHash: "h1", positions: 3 })).toBe(true);
    expect(isUsable(record(), { movesHash: "h2", positions: 3 })).toBe(false);
    expect(isUsable(record(), { movesHash: "h1", positions: 4 })).toBe(false);
    expect(isUsable(undefined, { movesHash: "h1", positions: 3 })).toBe(false);
  });
});

describe("pickLatest", () => {
  it("prefers complete results, then newer ones", () => {
    const game = { movesHash: "h1", positions: 3 };
    const partialNew = record({ engineId: "new", updatedAt: 10 });
    const completeOld = record({ engineId: "old", complete: true, updatedAt: 5 });
    expect(pickLatest([partialNew, completeOld], game)?.engineId).toBe("old");
    expect(pickLatest([partialNew, record({ engineId: "x", updatedAt: 3 })], game)?.engineId).toBe(
      "new",
    );
  });

  it("follows the time per position of the newest analysis", () => {
    const game = { movesHash: "h1", positions: 3 };
    const oldComplete = record({ engineId: "old", complete: true, updatedAt: 5 });
    const redone = record({ engineId: "redone", movetimeMs: 3000, updatedAt: 9 });
    expect(pickLatest([oldComplete, redone], game)?.engineId).toBe("redone");
  });

  it("skips results for other moves", () => {
    const game = { movesHash: "h1", positions: 3 };
    expect(pickLatest([record({ movesHash: "h2" })], game)).toBe(undefined);
  });
});
