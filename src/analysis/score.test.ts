import { describe, expect, it } from "vitest";
import {
  BLUNDER_WIN_RATE_LOSS,
  classifyMove,
  classifyMoves,
  describeScore,
  DUBIOUS_WIN_RATE_LOSS,
  formatScore,
  formatScoreCompact,
  graphValue,
  GRAPH_LIMIT,
  sideToMoveOfSfen,
  toSentePov,
  winRate,
  type Score,
} from "./score";

const cp = (n: number): Score => ({ cp: n, mate: null });
const mate = (n: number): Score => ({ cp: null, mate: n });

describe("sideToMoveOfSfen", () => {
  it("reads the side to move", () => {
    expect(
      sideToMoveOfSfen("lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1"),
    ).toBe("sente");
    // 駒落ちは上手（後手）から指す
    expect(
      sideToMoveOfSfen("lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSN1 w - 1"),
    ).toBe("gote");
    expect(() => sideToMoveOfSfen("startpos")).toThrow();
  });
});

describe("toSentePov", () => {
  it("keeps sente's scores and flips gote's", () => {
    expect(toSentePov(cp(120), "sente")).toEqual(cp(120));
    expect(toSentePov(cp(120), "gote")).toEqual(cp(-120));
    expect(toSentePov(mate(3), "gote")).toEqual(mate(-3));
    expect(toSentePov(mate(-1), "gote")).toEqual(mate(1));
  });

  it("does not produce negative zero", () => {
    expect(Object.is(toSentePov(cp(0), "gote").cp, -0)).toBe(false);
  });
});

describe("graphValue", () => {
  it("clamps scores and draws mates at the edge", () => {
    expect(graphValue(cp(120))).toBe(120);
    expect(graphValue(cp(99999))).toBe(GRAPH_LIMIT);
    expect(graphValue(cp(-5000))).toBe(-GRAPH_LIMIT);
    expect(graphValue(mate(7))).toBe(GRAPH_LIMIT);
    expect(graphValue(mate(-1))).toBe(-GRAPH_LIMIT);
    expect(graphValue(null)).toBeNull();
    expect(graphValue(undefined)).toBeNull();
  });
});

describe("formatScore and describeScore", () => {
  it("writes scores from sente's view", () => {
    expect(formatScore(cp(123))).toBe("+123");
    expect(formatScore(cp(-45))).toBe("-45");
    expect(formatScore(cp(0))).toBe("0");
    expect(formatScore(mate(7))).toBe("詰み 7 手（先手勝ち）");
    expect(formatScore(mate(-3))).toBe("詰み 3 手（後手勝ち）");
    expect(formatScore(null)).toBeNull();
    expect(describeScore(cp(-45))).toBe("後手が45点よい");
    expect(describeScore(cp(0))).toBe("互角");
    expect(describeScore(mate(7))).toBe("先手の勝ち（7手で詰み）");
  });

  it("writes mates compactly for narrow rows and keeps points as they are", () => {
    expect(formatScoreCompact(mate(12))).toBe("☗12手詰");
    expect(formatScoreCompact(mate(-3))).toBe("☖3手詰");
    expect(formatScoreCompact(cp(-45))).toBe("-45");
    expect(formatScoreCompact(null)).toBeNull();
  });
});

describe("winRate", () => {
  it("maps scores to the win rate of the given side", () => {
    expect(winRate(cp(0), "sente")).toBe(0.5);
    expect(winRate(cp(600), "sente")).toBeCloseTo(1 / (1 + Math.exp(-1)), 10);
    expect(winRate(cp(600), "gote")).toBeCloseTo(1 / (1 + Math.exp(1)), 10);
    expect(winRate(mate(3), "sente")).toBe(1);
    expect(winRate(mate(3), "gote")).toBe(0);
    expect(winRate(mate(-1), "gote")).toBe(1);
  });
});

describe("classifyMove", () => {
  it("measures the win-rate loss from the mover's view", () => {
    expect(classifyMove(cp(0), cp(-600), "sente")).toBe("blunder");
    expect(classifyMove(cp(100), cp(-250), "sente")).toBe("dubious");
    expect(classifyMove(cp(100), cp(-100), "sente")).toBeNull();
    // 後手が指して先手の点数が上がった = 後手が損をした
    expect(classifyMove(cp(0), cp(600), "gote")).toBe("blunder");
    expect(classifyMove(cp(-100), cp(250), "gote")).toBe("dubious");
    // 指した側がよくなった手には付けない
    expect(classifyMove(cp(-100), cp(-400), "gote")).toBeNull();
  });

  it("uses the thresholds inclusively", () => {
    // 互角から勝率 0.4（約 -243 点）で疑問手、0.3（約 -508 点）で悪手
    expect(BLUNDER_WIN_RATE_LOSS).toBe(0.2);
    expect(DUBIOUS_WIN_RATE_LOSS).toBe(0.1);
    expect(classifyMove(cp(0), cp(-509), "sente")).toBe("blunder");
    expect(classifyMove(cp(0), cp(-508), "sente")).toBe("dubious");
    expect(classifyMove(cp(0), cp(-244), "sente")).toBe("dubious");
    expect(classifyMove(cp(0), cp(-243), "sente")).toBeNull();
  });

  it("does not mark swings in decided positions", () => {
    expect(classifyMove(cp(2800), cp(2100), "sente")).toBeNull();
    expect(classifyMove(cp(-2100), cp(-2900), "sente")).toBeNull();
    expect(classifyMove(cp(1800), cp(1200), "sente")).toBeNull();
    expect(classifyMove(mate(5), cp(2500), "sente")).toBeNull();
    // 同じ点数の差でも、互角に近い局面では印を付ける
    expect(classifyMove(cp(300), cp(-300), "sente")).toBe("blunder");
    // 勝ちの局面から負けの局面にしたのは悪手
    expect(classifyMove(cp(2500), cp(-2500), "sente")).toBe("blunder");
  });

  it("treats mates as certain wins and losses", () => {
    expect(classifyMove(cp(300), mate(-3), "sente")).toBe("blunder");
    expect(classifyMove(mate(3), cp(0), "sente")).toBe("blunder");
    expect(classifyMove(mate(-5), mate(-3), "sente")).toBeNull();
    expect(classifyMove(mate(3), mate(-7), "gote")).toBeNull();
    expect(classifyMove(mate(-3), mate(7), "gote")).toBe("blunder");
  });

  it("never marks the engine's best move", () => {
    expect(classifyMove(cp(0), cp(-900), "sente", { played: "7g7f", best: "7g7f" })).toBeNull();
    expect(classifyMove(cp(0), mate(-3), "sente", { played: "P*5e", best: "P*5e" })).toBeNull();
    expect(classifyMove(cp(0), cp(-900), "sente", { played: "7g7f", best: "2g2f" })).toBe(
      "blunder",
    );
    expect(classifyMove(cp(0), cp(-900), "sente", { played: "7g7f", best: null })).toBe("blunder");
  });

  it("returns null when a score is missing", () => {
    expect(classifyMove(null, cp(0), "sente")).toBeNull();
    expect(classifyMove(cp(0), undefined, "gote")).toBeNull();
  });
});

describe("classifyMoves", () => {
  it("marks each move with the side to move before it", () => {
    const scores = [cp(50), cp(-600), cp(-580), null, cp(0)];
    const sides = ["sente", "gote", "sente", "gote", "sente"] as const;
    expect(classifyMoves(scores, sides)).toEqual([null, "blunder", null, null, null]);
  });

  it("works for handicap games where gote moves first", () => {
    const scores = [cp(-600), cp(0)];
    expect(classifyMoves(scores, ["gote", "sente"])).toEqual([null, "blunder"]);
  });

  it("compares each move with the best move of the position before it", () => {
    const scores = [cp(0), cp(-700), cp(0)];
    const sides = ["sente", "gote", "sente"] as const;
    const moves = [null, "7g7f", "3c3d"];
    expect(classifyMoves(scores, sides, { moves, bests: ["7g7f", "8c8d", null] })).toEqual([
      null,
      null,
      "blunder",
    ]);
    expect(classifyMoves(scores, sides, { moves, bests: ["2g2f", "3c3d", null] })).toEqual([
      null,
      "blunder",
      null,
    ]);
  });
});
