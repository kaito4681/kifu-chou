import { describe, expect, it } from "vitest";
import { graphData, graphSummary } from "./graph";
import type { PositionEval } from "./runner";
import { GRAPH_LIMIT } from "./score";

const cp = (n: number): PositionEval => ({ score: { cp: n, mate: null }, pv: [], depth: 10 });
const mate = (n: number): PositionEval => ({ score: { cp: null, mate: n }, pv: [], depth: 10 });

describe("graphData", () => {
  it("clamps values and keeps gaps for positions not analyzed yet", () => {
    const data = graphData([cp(30), cp(5000), null, mate(-3)], ["sente", "gote", "sente", "gote"]);
    expect(data.values).toEqual([30, GRAPH_LIMIT, null, -GRAPH_LIMIT]);
  });

  it("marks blunders from the mover's perspective", () => {
    const data = graphData([cp(0), cp(-20), cp(400), cp(380)], ["sente", "gote", "sente", "gote"]);
    expect(data.marks).toEqual([null, null, "blunder", null]);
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
