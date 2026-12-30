import { describe, expect, it } from "vitest";
import {
  CACHE_FORMAT,
  cacheKey,
  isUsable,
  KEY_PATH,
  migrateV2,
  pickLatest,
  type CachedAnalysis,
} from "./cache";

function record(overrides: Partial<CachedAnalysis> = {}): CachedAnalysis {
  return {
    format: CACHE_FORMAT,
    gameId: "g1",
    engineId: "yaneuraou-abc-123",
    evalId: "tsuyouraou-11micro-20261001",
    movesHash: "h1",
    engineLabel: "やねうら王",
    evals: [null, null, null],
    evalMs: [0, 0, 0],
    deep: [null, null, null],
    complete: false,
    updatedAt: 1,
    ...overrides,
  };
}

describe("cacheKey", () => {
  it("combines the game, engine and eval", () => {
    expect(cacheKey({ gameId: "g1", engineId: "e1", evalId: "v1" })).toEqual([
      CACHE_FORMAT,
      "g1",
      "e1",
      "v1",
    ]);
  });

  it("differs when any part differs", () => {
    const base = { gameId: "g1", engineId: "e1", evalId: "v1" };
    const keys = [
      base,
      { ...base, gameId: "g2" },
      { ...base, engineId: "e2" },
      { ...base, evalId: "v2" },
    ].map((k) => JSON.stringify(cacheKey(k)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("cache format", () => {
  it("puts the format first in the key so results saved before verified marks are not reused", () => {
    expect(CACHE_FORMAT).toBeGreaterThanOrEqual(3);
    expect(KEY_PATH[0]).toBe("format");
    expect(cacheKey({ gameId: "g1", engineId: "e1", evalId: "v1" })[0]).toBe(CACHE_FORMAT);
  });

  it("rejects records of an older format or without deep results", () => {
    const game = { movesHash: "h1", positions: 3 };
    expect(isUsable(record({ format: 1 }), game)).toBe(false);
    const { deep: _, ...withoutDeep } = record();
    expect(isUsable(withoutDeep as CachedAnalysis, game)).toBe(false);
    expect(isUsable(record({ deep: [null] }), game)).toBe(false);
    expect(isUsable(record({ evalMs: [0] }), game)).toBe(false);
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

  it("skips results for other moves", () => {
    const game = { movesHash: "h1", positions: 3 };
    expect(pickLatest([record({ movesHash: "h2" })], game)).toBe(undefined);
  });
});

describe("migrateV2", () => {
  it("keeps format 2 results, treating every analyzed position as read at its time", () => {
    const eval1 = { score: { cp: 10, mate: null }, pv: [], depth: 5 };
    const { evalMs: _, ...v3 } = record({ evals: [eval1, null, eval1], complete: true });
    const migrated = migrateV2({ ...v3, format: 2, movetimeMs: 1000 });
    expect(migrated).toMatchObject({
      format: CACHE_FORMAT,
      evalMs: [1000, 0, 1000],
      complete: false,
    });
    expect(migrated).not.toHaveProperty("movetimeMs");
    expect(isUsable(migrated ?? undefined, { movesHash: "h1", positions: 3 })).toBe(true);
  });

  it("drops records of other formats", () => {
    expect(migrateV2({ ...record(), format: 1, movetimeMs: 1000 })).toBeNull();
  });
});
