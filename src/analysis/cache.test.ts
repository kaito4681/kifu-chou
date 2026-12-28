import { describe, expect, it } from "vitest";
import { cacheKey, isUsable, pickLatest, type CachedAnalysis } from "./cache";

function record(overrides: Partial<CachedAnalysis> = {}): CachedAnalysis {
  return {
    gameId: "g1",
    engineId: "yaneuraou-abc-123",
    evalId: "tsuyouraou-11micro-20261001",
    movetimeMs: 200,
    movesHash: "h1",
    engineLabel: "やねうら王",
    evals: [null, null, null],
    complete: false,
    updatedAt: 1,
    ...overrides,
  };
}

describe("cacheKey", () => {
  it("combines the game, engine, eval and time per position", () => {
    expect(cacheKey({ gameId: "g1", engineId: "e1", evalId: "v1", movetimeMs: 200 })).toEqual([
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
    const game = { movesHash: "h1", positions: 3, movetimeMs: 200 };
    const partialNew = record({ engineId: "new", updatedAt: 10 });
    const completeOld = record({ engineId: "old", complete: true, updatedAt: 5 });
    expect(pickLatest([partialNew, completeOld], game)?.engineId).toBe("old");
    expect(pickLatest([partialNew, record({ engineId: "x", updatedAt: 3 })], game)?.engineId).toBe(
      "new",
    );
  });

  it("skips results for another time per position or other moves", () => {
    const game = { movesHash: "h1", positions: 3, movetimeMs: 200 };
    expect(pickLatest([record({ movetimeMs: 1000 }), record({ movesHash: "h2" })], game)).toBe(
      undefined,
    );
  });
});
