import { describe, expect, it } from "vitest";
import {
  describeScore,
  formatScore,
  formatSettings,
  graphSummary,
  graphValue,
  GRAPH_LIMIT,
} from "./display";

const cp = (n: number) => ({ cp: n, mate: null, pv: [] });
const mate = (n: number) => ({ cp: null, mate: n, pv: [] });
const none = { cp: null, mate: null, pv: [] };

describe("graphValue", () => {
  it("clamps scores and draws mates at the edge", () => {
    expect(graphValue(cp(120))).toBe(120);
    expect(graphValue(cp(99999))).toBe(GRAPH_LIMIT);
    expect(graphValue(cp(-5000))).toBe(-GRAPH_LIMIT);
    expect(graphValue(mate(7))).toBe(GRAPH_LIMIT);
    expect(graphValue(mate(-1))).toBe(-GRAPH_LIMIT);
    expect(graphValue(none)).toBeNull();
    expect(graphValue(undefined)).toBeNull();
  });
});

describe("formatScore and describeScore", () => {
  it("writes scores from sente's view", () => {
    expect(formatScore(cp(123))).toBe("+123");
    expect(formatScore(cp(-45))).toBe("-45");
    expect(formatScore(cp(0))).toBe("0");
    expect(formatScore(mate(7))).toBe("先手 7手詰");
    expect(formatScore(mate(-3))).toBe("後手 3手詰");
    expect(formatScore(none)).toBeNull();
    expect(describeScore(cp(-45))).toBe("後手が45点よい");
    expect(describeScore(cp(0))).toBe("互角");
    expect(describeScore(mate(7))).toBe("先手の勝ち（7手で詰み）");
  });
});

describe("graphSummary", () => {
  it("names the best position for each side", () => {
    expect(graphSummary([cp(0), cp(300), none, cp(-800), mate(-1)])).toBe(
      "評価値のグラフ（先手から見た値）。先手が最もよいのは1手目の+300、後手が最もよいのは4手目の後手 1手詰",
    );
    expect(graphSummary([none])).toContain("点数のある手がありません");
  });
});

describe("formatSettings", () => {
  it("writes the search limit", () => {
    expect(formatSettings({ byoyomiMs: 1000, nodes: null })).toBe("1手 1秒");
    expect(formatSettings({ byoyomiMs: 500, nodes: null })).toBe("1手 0.5秒");
    expect(formatSettings({ byoyomiMs: null, nodes: 1_000_000 })).toBe("1手 100万局面");
    expect(formatSettings({ byoyomiMs: null, nodes: 12_345 })).toBe("1手 12,345局面");
    expect(formatSettings({ byoyomiMs: null, nodes: null })).toBeNull();
  });
});
