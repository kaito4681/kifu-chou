import { describe, expect, it } from "vitest";
import { graphData, graphSummary } from "./graph";
import type { PositionEval } from "./runner";
import { GRAPH_LIMIT } from "./score";

const cp = (n: number): PositionEval => ({ score: { cp: n, mate: null }, pv: [], depth: 10 });
const mate = (n: number): PositionEval => ({ score: { cp: null, mate: n }, pv: [], depth: 10 });
const sides = ["sente", "gote", "sente", "gote"] as const;
const moves = [null, "7g7f", "3c3d", "2g2f"];

describe("graphData", () => {
  it("clamps values and keeps gaps for positions not analyzed yet", () => {
    const data = graphData({ pass: [cp(30), cp(5000), null, mate(-3)], deep: [], sides, moves });
    expect(data.values).toEqual([30, GRAPH_LIMIT, null, -GRAPH_LIMIT]);
  });

  it("prefers the longer search for values and marks", () => {
    const pass = [cp(0), cp(-20), cp(700), cp(680)];
    const data = graphData({ pass, deep: [null, cp(-30), cp(60), null], sides, moves });
    expect(data.values).toEqual([0, -30, 60, 680]);
    expect(data.evals[2]).toEqual(cp(60));
    expect(data.marks).toEqual([null, null, null, null]);
  });

  it("shows only marks whose positions were both searched longer", () => {
    const pass = [cp(0), cp(-20), cp(700), cp(680)];
    expect(graphData({ pass, deep: [], sides, moves }).marks).toEqual([null, null, null, null]);
    const deep = [null, cp(-20), cp(700), null];
    expect(graphData({ pass, deep, sides, moves }).marks).toEqual([null, null, "blunder", null]);
  });
});

describe("graphSummary", () => {
  it("names the best position for each side", () => {
    expect(graphSummary([cp(0), cp(300), null, cp(-800), mate(-1)])).toBe(
      "評価値のグラフ（先手から見た値）。先手が最もよいのは1手目の+300、後手が最もよいのは4手目の詰み 1 手（後手勝ち）",
    );
    expect(graphSummary([null])).toContain("点数のある局面がありません");
  });
});
