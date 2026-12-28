import { describe, expect, it } from "vitest";
import type { PositionEval } from "./runner";
import { candidateMarks, confirmedMarks, mergeEvals, verificationPlan } from "./verify";

const ev = (cp: number, best?: string): PositionEval => ({
  score: { cp, mate: null },
  pv: best ? [best] : [],
  depth: 10,
});

const sides = ["sente", "gote", "sente", "gote", "sente"] as const;
const moves = [null, "7g7f", "3c3d", "2g2f", "8c8d"];

describe("mergeEvals", () => {
  it("prefers the longer search for each position", () => {
    expect(mergeEvals([ev(1), ev(2), null], [null, ev(20), ev(30)])).toEqual([
      ev(1),
      ev(20),
      ev(30),
    ]);
    expect(mergeEvals([ev(1)], [])).toEqual([ev(1)]);
  });
});

describe("verificationPlan", () => {
  // 2 手目（後手）が -700 → +700 で悪手の候補。4 手目は候補でない
  const pass = [ev(0), ev(-700), ev(700), ev(650), ev(640)];

  it("asks for the positions before and after each candidate", () => {
    expect(verificationPlan({ pass, deep: [], sides, moves })).toEqual({
      needed: [0, 1, 2],
      pending: [0, 1, 2],
    });
  });

  it("skips positions already searched longer", () => {
    const deep = [ev(0), null, null, null, null];
    const plan = verificationPlan({ pass, deep, sides, moves });
    expect(plan.pending).toEqual([1, 2]);
    expect(plan.needed).toEqual([0, 1, 2]);
  });

  it("drops candidates that the longer search no longer marks", () => {
    // 長く読むと 1 手目のあとは +10 で、1・2 手目の候補がどちらも消える
    const deep = [ev(0), ev(10), null, null, null];
    expect(candidateMarks({ pass, deep, sides, moves })).toEqual([
      null,
      null,
      "blunder",
      null,
      null,
    ]);
    const deep2 = [ev(0), ev(10), ev(20), null, null];
    expect(verificationPlan({ pass, deep: deep2, sides, moves })).toEqual({
      needed: [],
      pending: [],
    });
  });

  it("does not verify a move that matches the best move", () => {
    const withBest = [ev(0, "7g7f"), ev(-700), ev(700), ev(650), ev(640)];
    expect(candidateMarks({ pass: withBest, deep: [], sides, moves })[1]).toBeNull();
  });
});

describe("confirmedMarks", () => {
  const pass = [ev(0), ev(-700), ev(700), ev(650), ev(640)];

  it("hides candidates until both positions were searched longer", () => {
    expect(confirmedMarks({ pass, deep: [], sides, moves })).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    const half = [null, ev(-700), null, null, null];
    expect(confirmedMarks({ pass, deep: half, sides, moves })).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("keeps marks confirmed by the longer search", () => {
    const deep = [ev(0), ev(-700), ev(700), null, null];
    expect(confirmedMarks({ pass, deep, sides, moves })).toEqual([
      null,
      "blunder",
      "blunder",
      null,
      null,
    ]);
  });

  it("drops marks when the longer search shows the move was the best move", () => {
    const deep = [ev(0), ev(-700, "3c3d"), ev(700), null, null];
    expect(confirmedMarks({ pass, deep, sides, moves })).toEqual([
      null,
      "blunder",
      null,
      null,
      null,
    ]);
  });
});
