import { describe, expect, it } from "vitest";
import { parseKif } from "../shogi/kif";
import type { GameMeta } from "../shogi/types";
import { MOCK_GAMES } from "./game-records";

describe("mock games", () => {
  it.each(MOCK_GAMES.map((g) => [g.id, g] as const))(
    "%s has metadata that matches its KIF",
    async (_id, game) => {
      const result = await parseKif(game.kif);
      if (!result.ok) throw new Error(result.error.message);
      const stored: GameMeta = {
        parserVersion: game.parserVersion,
        source: game.source,
        startedAt: game.startedAt,
        endedAt: game.endedAt,
        timeControl: game.timeControl,
        handicap: game.handicap,
        senteName: game.senteName,
        senteRank: game.senteRank,
        goteName: game.goteName,
        goteRank: game.goteRank,
        winner: game.winner,
        resultReason: game.resultReason,
        moveCount: game.moveCount,
        movesHash: game.movesHash,
      };
      expect(stored).toEqual(result.meta);
    },
  );

  it("uses unique ids", () => {
    expect(new Set(MOCK_GAMES.map((g) => g.id)).size).toBe(MOCK_GAMES.length);
  });
});
