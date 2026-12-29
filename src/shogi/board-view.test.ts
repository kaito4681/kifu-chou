import { describe, expect, it } from "vitest";
import {
  adoptPv,
  branchPv,
  analysisSpot,
  closePv,
  discardVariation,
  goToMainPly,
  goToPvIndex,
  goToVariationIndex,
  INITIAL_VIEW,
  isPlayableMainPly,
  openPv,
  playMove,
  resumeVariation,
  returnToMain,
  shownLine,
  startEditedVariation,
  step,
  stepToEnd,
  type BoardView,
} from "./board-view";
import { lineSfen } from "./line";

const START = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const main = { rootSfen: START, moves: ["7g7f", "3c3d", "2g2f", "8c8d"] };

function play(view: BoardView, ...moves: string[]): BoardView {
  let v = view;
  for (const m of moves) {
    const next = playMove(v, main, m);
    if (!next) throw new Error(`illegal move ${m}`);
    v = next;
  }
  return v;
}

function shownMoves(view: BoardView): string[] {
  const { line, ply } = shownLine(view, main);
  return line.moves.slice(0, ply);
}

describe("playing on the main line", () => {
  it("advances along the main line when the game's next move is played", () => {
    const v = play(INITIAL_VIEW, "7g7f", "3c3d");
    expect(v).toEqual({ ...INITIAL_VIEW, mainPly: 2 });
  });

  it("creates a variation when a different move is played", () => {
    const v = play(goToMainPly(INITIAL_VIEW, main, 2), "6g6f");
    expect(v.inVariation).toBe(true);
    expect(v.variation).toEqual({
      branchPly: 2,
      edited: false,
      rootSfen: START,
      base: ["7g7f", "3c3d"],
      moves: ["6g6f"],
      index: 1,
    });
    expect(shownMoves(v)).toEqual(["7g7f", "3c3d", "6g6f"]);
  });

  it("rejects illegal moves without changing anything", () => {
    expect(playMove(INITIAL_VIEW, main, "7g7e")).toBeNull();
    expect(playMove(INITIAL_VIEW, main, "3c3d")).toBeNull();
  });
});

describe("variations", () => {
  const branched = play(goToMainPly(INITIAL_VIEW, main, 2), "6g6f", "8c8d", "6f6e");

  it("steps back and forward within the variation", () => {
    const back = step(branched, main, -2);
    expect(back.variation?.index).toBe(1);
    expect(shownMoves(back)).toEqual(["7g7f", "3c3d", "6g6f"]);
    expect(step(back, main, 1).variation?.index).toBe(2);
    expect(step(back, main, -5).variation?.index).toBe(0);
    expect(stepToEnd(back, main, "last").variation?.index).toBe(3);
    expect(stepToEnd(back, main, "first").variation?.index).toBe(0);
  });

  it("keeps the rest of the variation when its next move is played again", () => {
    const v = play(goToVariationIndex(branched, 1), "8c8d");
    expect(v.variation?.moves).toEqual(["6g6f", "8c8d", "6f6e"]);
    expect(v.variation?.index).toBe(2);
  });

  it("truncates the variation when a different move is played midway", () => {
    const v = play(goToVariationIndex(branched, 1), "4c4d");
    expect(v.variation?.moves).toEqual(["6g6f", "4c4d"]);
    expect(v.variation?.index).toBe(2);
  });

  it("returns to the main line at the branch ply and remembers the variation", () => {
    const back = returnToMain(branched);
    expect(back.inVariation).toBe(false);
    expect(back.mainPly).toBe(2);
    expect(back.variation).toEqual(branched.variation);
    expect(resumeVariation(back)).toEqual(branched);
  });

  it("keeps the variation when stepping the main line or playing main-line moves", () => {
    const back = play(returnToMain(branched), "2g2f");
    expect(back.mainPly).toBe(3);
    expect(back.variation).toEqual(branched.variation);
  });

  it("goes back to the main line when the game's move is played at the branch point", () => {
    const v = play(goToVariationIndex(branched, 0), "2g2f");
    expect(v.inVariation).toBe(false);
    expect(v.mainPly).toBe(3);
    expect(v.variation?.moves).toEqual(["6g6f", "8c8d", "6f6e"]);
  });

  it("replaces the remembered variation when a new one starts", () => {
    const v = play(goToMainPly(branched, main, 1), "8c8d");
    expect(v.variation?.branchPly).toBe(1);
    expect(v.variation?.moves).toEqual(["8c8d"]);
  });

  it("discards the variation", () => {
    const v = discardVariation(branched);
    expect(v.variation).toBeNull();
    expect(v.inVariation).toBe(false);
    expect(v.mainPly).toBe(2);
  });

  it("finds the variation again when its moves are replayed from the main line", () => {
    const v = play(goToMainPly(branched, main, 2), "6g6f");
    expect(v.variation?.moves).toEqual(["6g6f", "8c8d", "6f6e"]);
    expect(v.variation?.index).toBe(1);
  });
});

describe("pv playback", () => {
  const pv = ["2g2f", "8c8d", "2f2e"];

  it("shows the analyzed position plus the pv moves", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    const v = openPv(at2, pv);
    expect(v.pv).toEqual({ moves: pv, index: 1 });
    expect(shownLine(v, main)).toMatchObject({ ply: 3, origin: 2 });
    expect(shownMoves(goToPvIndex(v, 3))).toEqual(["7g7f", "3c3d", ...pv]);
    expect(goToPvIndex(v, 9).pv?.index).toBe(3);
    expect(step(v, main, -1).pv?.index).toBe(0);
  });

  it("closes the pv and returns to the analyzed position", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    expect(closePv(openPv(at2, pv))).toEqual(at2);
    expect(returnToMain(openPv(at2, pv))).toEqual(at2);
  });

  it("does nothing for an empty pv", () => {
    expect(openPv(INITIAL_VIEW, [])).toBe(INITIAL_VIEW);
  });

  it("plays from a pv position as a new variation that includes the pv moves", () => {
    const v = play(
      goToPvIndex(openPv(goToMainPly(INITIAL_VIEW, main, 2), ["6g6f", "8c8d"]), 2),
      "6f6e",
    );
    expect(v.pv).toBeNull();
    expect(v.variation).toMatchObject({ branchPly: 2, moves: ["6g6f", "8c8d", "6f6e"], index: 3 });
  });

  it("follows the main line when the pv matches the game", () => {
    const v = play(openPv(goToMainPly(INITIAL_VIEW, main, 2), ["2g2f"]), "8c8d");
    expect(v.inVariation).toBe(false);
    expect(v.mainPly).toBe(4);
  });

  it("turns the shown pv position into a variation", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    const v = adoptPv(goToPvIndex(openPv(at2, ["6g6f", "8c8d", "6f6e"]), 3), main);
    expect(v.pv).toBeNull();
    expect(v.variation).toMatchObject({ branchPly: 2, moves: ["6g6f", "8c8d", "6f6e"], index: 3 });
    expect(shownMoves(v)).toEqual(["7g7f", "3c3d", "6g6f", "8c8d", "6f6e"]);
  });

  it("follows the main line when the adopted pv matches the game", () => {
    const v = adoptPv(openPv(goToMainPly(INITIAL_VIEW, main, 2), ["2g2f"]), main);
    expect(v).toMatchObject({ mainPly: 3, inVariation: false, pv: null });
  });

  it("turns a whole pv into a variation and shows the chosen move", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    const v = branchPv(at2, main, ["6g6f", "8c8d", "6f6e"], 2);
    expect(v.pv).toBeNull();
    expect(v.variation).toMatchObject({ branchPly: 2, moves: ["6g6f", "8c8d", "6f6e"], index: 2 });
    expect(shownMoves(v)).toEqual(["7g7f", "3c3d", "6g6f", "8c8d"]);
    expect(step(v, main, 1).variation?.index).toBe(3);
  });

  it("shows the main line when the chosen pv move still follows the game", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    const v = branchPv(at2, main, ["2g2f", "4c4d"], 1);
    expect(v).toMatchObject({ mainPly: 3, inVariation: false });
    expect(v.variation).toMatchObject({ branchPly: 3, moves: ["4c4d"] });
  });

  it("stops the branched pv at the first illegal move", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    const v = branchPv(at2, main, ["6g6f", "6g6f"], 2);
    expect(v.variation).toMatchObject({ moves: ["6g6f"], index: 1 });
  });

  it("does nothing when no pv is shown", () => {
    const at2 = goToMainPly(INITIAL_VIEW, main, 2);
    expect(adoptPv(at2, main)).toBe(at2);
  });

  it("opens a pv inside a variation and plays from it", () => {
    const branched = play(goToMainPly(INITIAL_VIEW, main, 2), "6g6f");
    const v = openPv(branched, ["8c8d", "6f6e"], 2);
    expect(shownMoves(v)).toEqual(["7g7f", "3c3d", "6g6f", "8c8d", "6f6e"]);
    const played = play(v, "8d8e");
    expect(played.variation?.moves).toEqual(["6g6f", "8c8d", "6f6e", "8d8e"]);
  });
});

describe("edited positions", () => {
  const sfen = "4k4/9/9/9/9/9/9/9/4K4 b G 1";

  it("starts a variation from an edited position and plays from it", () => {
    const v = startEditedVariation(goToMainPly(INITIAL_VIEW, main, 3), sfen, 3);
    expect(v.variation).toMatchObject({ edited: true, branchPly: 3, moves: [], index: 0 });
    expect(lineSfen(shownLine(v, main).line, 0)).toBe(sfen);
    const played = play(v, "G*5b");
    expect(played.variation?.moves).toEqual(["G*5b"]);
    const back = play(goToVariationIndex(played, 0), "G*4b");
    expect(back.variation?.moves).toEqual(["G*4b"]);
    expect(play(goToVariationIndex(played, 0), "G*5b").variation?.moves).toEqual(["G*5b"]);
  });

  it("returns to the main line at the ply where editing started", () => {
    const v = startEditedVariation(goToMainPly(INITIAL_VIEW, main, 3), sfen, 3);
    expect(returnToMain(v)).toMatchObject({ mainPly: 3, inVariation: false });
  });
});

describe("analysis spot", () => {
  it("analyzes main line positions by ply", () => {
    expect(analysisSpot(goToMainPly(INITIAL_VIEW, main, 2), main)).toEqual({
      kind: "main",
      ply: 2,
    });
  });

  it("reuses the main line result for the branch point of an unedited variation", () => {
    const branched = play(goToMainPly(INITIAL_VIEW, main, 2), "6g6f");
    expect(analysisSpot(goToVariationIndex(branched, 0), main)).toEqual({ kind: "main", ply: 2 });
    expect(analysisSpot(branched, main)).toEqual({
      kind: "line",
      line: { rootSfen: START, moves: ["7g7f", "3c3d", "6g6f"] },
      n: 3,
    });
  });

  it("analyzes the starting position of an edited variation as a line", () => {
    const v = startEditedVariation(
      goToMainPly(INITIAL_VIEW, main, 3),
      "4k4/9/9/9/9/9/9/9/4K4 b G 1",
      3,
    );
    expect(analysisSpot(v, main)).toMatchObject({ kind: "line", n: 0 });
    const noKing = startEditedVariation(INITIAL_VIEW, "4k4/9/9/9/9/9/9/9/9 b G 1", 0);
    expect(analysisSpot(noKing, main)).toEqual({ kind: "unavailable", reason: "no-kings" });
  });

  it("does not analyze the position after an illegal final move", () => {
    // 反則で終わった対局（最後の手は指せない手）
    const fouled = { rootSfen: START, moves: ["7g7f", "3c3d", "7f7d"] };
    expect(isPlayableMainPly(fouled, 2)).toBe(true);
    expect(isPlayableMainPly(fouled, 3)).toBe(false);
    expect(analysisSpot(goToMainPly(INITIAL_VIEW, fouled, 3), fouled)).toEqual({
      kind: "unavailable",
      reason: "illegal",
    });
    expect(analysisSpot(goToMainPly(INITIAL_VIEW, fouled, 2), fouled)).toEqual({
      kind: "main",
      ply: 2,
    });
  });
});
