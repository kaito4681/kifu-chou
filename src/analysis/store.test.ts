import { describe, expect, it } from "vitest";
import { deleteGame } from "../games/store";
import { saveKif } from "../games/save";
import { FORMAT_A_KIF, FORMAT_B_KIF } from "../shogi/test-fixtures";
import { useTestDb } from "../test/d1";
import { loadGameDetail } from "../games/detail";
import { getAnalysis, listPendingGames, saveAnalysis } from "./store";
import type { AnalysisInput, AnalysisPly } from "./types";

const USER = "user-1";
const OTHER = "user-2";

function input(plies: AnalysisPly[]): AnalysisInput {
  return { engine: "TestEngine 1.0", settings: { byoyomiMs: 500, nodes: null }, plies };
}

const sample = (n: number): AnalysisPly[] =>
  Array.from({ length: n }, (_, i) =>
    i === n - 1
      ? { cp: null, mate: -3, pv: ["5a4b", "G*4c"] }
      : { cp: i * 10 - 50, mate: null, pv: ["7g7f", "3c3d"] },
  );

describe("analysis store", () => {
  const t = useTestDb([USER, OTHER]);

  async function save(kif = FORMAT_A_KIF) {
    const outcome = await t.run(() => saveKif(USER, kif));
    if (outcome.kind !== "saved") throw new Error("expected saved");
    return outcome.game;
  }

  it("saves an analysis and reads it back", async () => {
    const game = await save();
    const plies = sample(game.moveCount + 1);
    expect(await t.run(() => saveAnalysis(USER, game.id, input(plies)))).toBe("saved");
    const stored = await t.run(() => getAnalysis(USER, game.id));
    expect(stored).toMatchObject({
      engine: "TestEngine 1.0",
      settings: { byoyomiMs: 500, nodes: null },
      plies,
    });
    expect(typeof stored?.createdAt).toBe("number");
  });

  it("replaces the previous analysis", async () => {
    const game = await save();
    await t.run(() => saveAnalysis(USER, game.id, input(sample(3))));
    await t.run(() =>
      saveAnalysis(USER, game.id, {
        ...input(sample(5)),
        settings: { byoyomiMs: null, nodes: 1000 },
      }),
    );
    const stored = await t.run(() => getAnalysis(USER, game.id));
    expect(stored?.plies).toHaveLength(5);
    expect(stored?.settings).toEqual({ byoyomiMs: null, nodes: 1000 });
  });

  it("accepts a partial analysis but not more positions than the game has", async () => {
    const game = await save();
    expect(await t.run(() => saveAnalysis(USER, game.id, input(sample(1))))).toBe("saved");
    expect(await t.run(() => saveAnalysis(USER, game.id, input(sample(game.moveCount + 2))))).toBe(
      "too_many_plies",
    );
  });

  it("treats another user's game as missing", async () => {
    const game = await save();
    expect(await t.run(() => saveAnalysis(OTHER, game.id, input(sample(3))))).toBe("not_found");
    expect(await t.run(() => saveAnalysis(USER, "nope", input(sample(3))))).toBe("not_found");
    await t.run(() => saveAnalysis(USER, game.id, input(sample(3))));
    expect(await t.run(() => getAnalysis(OTHER, game.id))).toBeNull();
  });

  it("is included in the game detail", async () => {
    const game = await save();
    expect((await t.run(() => loadGameDetail(USER, game.id)))?.analysis).toBeNull();
    await t.run(() => saveAnalysis(USER, game.id, input(sample(3))));
    expect((await t.run(() => loadGameDetail(USER, game.id)))?.analysis?.plies).toHaveLength(3);
  });

  it("is deleted with its game", async () => {
    const game = await save();
    await t.run(() => saveAnalysis(USER, game.id, input(sample(3))));
    await t.run(() => deleteGame(USER, game.id));
    expect(await t.run(() => getAnalysis(USER, game.id))).toBeNull();
  });

  it("lists games without analysis, newest first", async () => {
    const a = await save(FORMAT_A_KIF);
    const b = await save(FORMAT_B_KIF);
    // FORMAT_B_KIF のほうが新しい
    expect((await t.run(() => listPendingGames(USER, 10))).map((g) => g.id)).toEqual([b.id, a.id]);
    expect((await t.run(() => listPendingGames(USER, 1))).map((g) => g.id)).toEqual([b.id]);
    await t.run(() => saveAnalysis(USER, b.id, input(sample(2))));
    expect(await t.run(() => listPendingGames(USER, 10))).toEqual([
      {
        id: a.id,
        startedAt: a.startedAt,
        moveCount: a.moveCount,
        senteName: a.senteName,
        goteName: a.goteName,
      },
    ]);
    expect(await t.run(() => listPendingGames(OTHER, 10))).toEqual([]);
  });
});
