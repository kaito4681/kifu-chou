import { describe, expect, it } from "vitest";
import { MAX_KIF_BYTES } from "../shogi/kif";
import { invalidKifMessage, readSaveFailure } from "./save-failure";
import type { GameSummary } from "./types";

// 架空の対局
const GAME: GameSummary = {
  id: "game-001",
  source: "shogiwars",
  startedAt: Date.UTC(2026, 11, 27, 12, 0),
  endedAt: null,
  timeControl: "3m",
  handicap: "平手",
  senteName: "ひよこ名人",
  senteRank: "1級",
  goteName: "こねこ師範",
  goteRank: "初段",
  winner: "sente",
  resultReason: "resign",
  moveCount: 80,
  movesHash: "0".repeat(64),
  mySide: "sente",
  mySideManual: false,
};

describe("readSaveFailure", () => {
  it("reads the reason and ply of an unreadable record", () => {
    expect(readSaveFailure({ error: "invalid_kif", reason: "illegal_move", ply: 12 })).toEqual({
      kind: "invalid-kif",
      detail: { reason: "illegal_move", ply: 12 },
    });
    expect(readSaveFailure({ error: "invalid_kif", reason: "no_moves" })).toEqual({
      kind: "invalid-kif",
      detail: { reason: "no_moves" },
    });
  });

  it("treats an unknown reason as unreadable", () => {
    expect(readSaveFailure({ error: "invalid_kif", reason: "something_new" })).toEqual({
      kind: "invalid-kif",
      detail: { reason: "unreadable" },
    });
  });

  it("reads the saved game of a duplicate", () => {
    expect(readSaveFailure({ error: "duplicate", gameId: GAME.id, game: GAME })).toEqual({
      kind: "duplicate",
      game: GAME,
    });
  });

  it("returns null for other errors and malformed bodies", () => {
    for (const body of [
      null,
      "invalid_kif",
      { error: "game_limit" },
      { error: "duplicate", gameId: "g1" },
    ]) {
      expect(readSaveFailure(body)).toBeNull();
    }
  });
});

describe("invalidKifMessage", () => {
  it("names the move when a ply is given", () => {
    expect(invalidKifMessage({ reason: "illegal_move", ply: 12 })).toBe("12手目は指せない手です");
    expect(invalidKifMessage({ reason: "unreadable", ply: 6 })).toBe("6手目を読めませんでした");
    expect(invalidKifMessage({ reason: "unreadable" })).toBe("KIF として読めませんでした");
  });

  it("states the same size limit as the parser", () => {
    expect(invalidKifMessage({ reason: "too_large" })).toContain(`${MAX_KIF_BYTES / 1024}KB`);
  });
});
