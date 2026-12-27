import { anySpecialMove, specialMove, SpecialMoveType } from "tsshogi";
import { describe, expect, it } from "vitest";
import { decideResult, winnerFromTrailer } from "./result";

describe("decideResult", () => {
  it.each([
    [SpecialMoveType.RESIGN, "resign"],
    [SpecialMoveType.TIMEOUT, "timeout"],
    [SpecialMoveType.MATE, "checkmate"],
    [SpecialMoveType.FOUL_LOSE, "illegal"],
  ] as const)("makes the side to move lose on %s", (type, reason) => {
    expect(decideResult(specialMove(type), "sente", null)).toEqual({ winner: "gote", reason });
    expect(decideResult(specialMove(type), "gote", null)).toEqual({ winner: "sente", reason });
  });

  it.each([
    [SpecialMoveType.ENTERING_OF_KING, "entering_king"],
    [SpecialMoveType.FOUL_WIN, "illegal"],
  ] as const)("makes the side to move win on %s", (type, reason) => {
    expect(decideResult(specialMove(type), "sente", null)).toEqual({ winner: "sente", reason });
    expect(decideResult(specialMove(type), "gote", null)).toEqual({ winner: "gote", reason });
  });

  it.each([
    [SpecialMoveType.REPETITION_DRAW, "sennichite"],
    [SpecialMoveType.IMPASS, "jishogi"],
  ] as const)("treats %s as a draw", (type, reason) => {
    expect(decideResult(specialMove(type), "sente", null)).toEqual({ winner: "draw", reason });
  });

  it("gives no winner for an aborted game", () => {
    expect(decideResult(specialMove(SpecialMoveType.INTERRUPT), "sente", null)).toEqual({
      winner: null,
      reason: "abort",
    });
  });

  it("does not infer the winner of a disconnection from the side to move", () => {
    expect(decideResult(anySpecialMove("接続切れ"), "sente", null)).toEqual({
      winner: null,
      reason: "disconnect",
    });
  });

  it("keeps an unknown ending as unknown without a winner", () => {
    expect(decideResult(anySpecialMove("宇宙人襲来"), "gote", null)).toEqual({
      winner: null,
      reason: "unknown",
    });
    expect(decideResult(specialMove(SpecialMoveType.TRY), "gote", null)).toEqual({
      winner: null,
      reason: "unknown",
    });
    expect(decideResult(null, "gote", null)).toEqual({ winner: null, reason: "unknown" });
  });

  it("prefers the winner written in the trailer", () => {
    expect(
      decideResult(specialMove(SpecialMoveType.RESIGN), "sente", "まで90手で先手の勝ち"),
    ).toEqual({ winner: "sente", reason: "resign" });
    expect(decideResult(anySpecialMove("接続切れ"), "sente", "まで40手で後手の勝ち")).toEqual({
      winner: "gote",
      reason: "disconnect",
    });
  });
});

describe("winnerFromTrailer", () => {
  it.each([
    ["まで90手で後手の勝ち", "gote"],
    ["まで51手で先手の勝ち", "sente"],
    ["まで81手で時間切れにより後手の勝ち", "gote"],
    ["まで30手で先手の反則負け", "gote"],
    ["まで99手で上手の入玉勝ち", "gote"],
    ["まで12手で下手の勝ち", "sente"],
    ["まで100手で千日手", "draw"],
    ["まで50手で中断", null],
    ["まで50手で何かが起きた", undefined],
    ["対局ありがとうございました", undefined],
  ] as const)("reads %s", (trailer, expected) => {
    expect(winnerFromTrailer(trailer)).toBe(expected);
  });
});
