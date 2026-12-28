import { describe, expect, it } from "vitest";
import { classifyMoves, type Score } from "../../analysis/score";
import type { Side } from "../../shogi/types";
import { GRAPH_MOCK } from "./Mocks";

describe("GRAPH_MOCK", () => {
  it("marks the same moves as the app's classification", () => {
    const scores: Score[] = GRAPH_MOCK.evals.map((cp) => ({ cp, mate: null }));
    // 平手なので、偶数手指したあとは先手の手番
    const sides: Side[] = scores.map((_, n) => (n % 2 === 0 ? "sente" : "gote"));
    const marks = classifyMoves(scores, sides);
    const expected = marks.flatMap((mark, index) => (mark ? [{ index, mark }] : []));
    expect(GRAPH_MOCK.marks).toEqual(expected);
  });
});
