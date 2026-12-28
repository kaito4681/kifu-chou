import { describe, expect, it } from "vitest";
import { toPly } from "./analyze";
import { parseBestmove, parseInfo, parseMate, pvMoves, toSentePov } from "./usi";

describe("parseInfo", () => {
  it("reads a cp score, depth, multipv and pv", () => {
    expect(
      parseInfo(
        "info depth 23 seldepth 27 multipv 1 score cp -57 nodes 1222465 nps 4061345 hashfull 96 time 301 pv 8c8d 2g2f 8d8e",
      ),
    ).toEqual({
      depth: 23,
      multipv: 1,
      score: { cp: -57, mate: null },
      bound: null,
      pv: ["8c8d", "2g2f", "8d8e"],
    });
  });

  it("reads mate scores and bounds", () => {
    expect(parseInfo("info depth 8 score mate 1 pv G*5b")?.score).toEqual({ cp: null, mate: 1 });
    expect(parseInfo("info score mate -7 pv 5a4b")?.score).toEqual({ cp: null, mate: -7 });
    const bounded = parseInfo("info depth 3 score cp 30 lowerbound nodes 5 pv 7g7f");
    expect(bounded?.bound).toBe("lower");
    expect(bounded?.score).toEqual({ cp: 30, mate: null });
    expect(parseInfo("info score cp 30 upperbound")?.bound).toBe("upper");
  });

  it("stops the pv at a word that is not a move", () => {
    expect(parseInfo("info depth 0 score mate -1 pv resign")?.pv).toEqual([]);
    expect(pvMoves(["7g7f", "P*5e", "8h2b+", "rep_draw", "3c3d"])).toEqual([
      "7g7f",
      "P*5e",
      "8h2b+",
    ]);
  });

  it("ignores info string lines and non-info lines", () => {
    expect(parseInfo("info string score cp 100 pv 7g7f")).toEqual({
      depth: null,
      multipv: null,
      score: null,
      bound: null,
      pv: [],
    });
    expect(parseInfo("bestmove 7g7f")).toBeNull();
  });
});

describe("parseMate", () => {
  it("reads signed distances", () => {
    expect(parseMate("5")).toBe(5);
    expect(parseMate("+5")).toBe(5);
    expect(parseMate("-5")).toBe(-5);
  });

  it("keeps the direction when the distance is unknown or zero", () => {
    expect(parseMate("+")).toBe(1);
    expect(parseMate("-")).toBe(-1);
    expect(parseMate("-0")).toBe(-1);
    expect(parseMate("0")).toBe(-1);
  });

  it("rejects other words", () => {
    expect(parseMate(undefined)).toBeNull();
    expect(parseMate("")).toBeNull();
    expect(parseMate("x")).toBeNull();
  });
});

describe("parseBestmove", () => {
  it("reads the move and ignores ponder", () => {
    expect(parseBestmove("bestmove 7g7f ponder 3c3d")).toEqual({ move: "7g7f", raw: "7g7f" });
    expect(parseBestmove("bestmove G*5b")?.move).toBe("G*5b");
  });

  it("returns a null move for resign and win", () => {
    expect(parseBestmove("bestmove resign")).toEqual({ move: null, raw: "resign" });
    expect(parseBestmove("bestmove win")?.move).toBeNull();
  });

  it("returns undefined for other lines", () => {
    expect(parseBestmove("info depth 1")).toBeUndefined();
    expect(parseBestmove("bestmove")).toBeUndefined();
  });
});

describe("toSentePov", () => {
  it("keeps sente's scores and flips gote's", () => {
    expect(toSentePov({ cp: 120, mate: null }, "sente")).toEqual({ cp: 120, mate: null });
    expect(toSentePov({ cp: 120, mate: null }, "gote")).toEqual({ cp: -120, mate: null });
    expect(toSentePov({ cp: null, mate: 3 }, "gote")).toEqual({ cp: null, mate: -3 });
    expect(toSentePov({ cp: null, mate: -1 }, "gote")).toEqual({ cp: null, mate: 1 });
  });

  it("does not produce negative zero", () => {
    expect(Object.is(toSentePov({ cp: 0, mate: null }, "gote").cp, 0)).toBe(true);
  });
});

describe("toPly", () => {
  const info = (pv: string[]) => ({
    depth: 10,
    multipv: 1,
    score: { cp: 50, mate: null },
    bound: null,
    pv,
  });

  it("normalizes the score and trims the pv", () => {
    expect(toPly({ info: info(["7g7f", "3c3d", "2g2f"]), bestmove: "7g7f" }, "gote", 2)).toEqual({
      cp: -50,
      mate: null,
      pv: ["7g7f", "3c3d"],
    });
  });

  it("starts the pv with the best move", () => {
    expect(toPly({ info: info(["2g2f"]), bestmove: "7g7f" }, "sente", 5).pv).toEqual(["7g7f"]);
    expect(toPly({ info: null, bestmove: "7g7f" }, "sente", 5)).toEqual({
      cp: null,
      mate: null,
      pv: ["7g7f"],
    });
  });

  it("drops the pv when the engine resigns", () => {
    expect(
      toPly(
        {
          info: { depth: 0, multipv: null, score: { cp: null, mate: -1 }, bound: null, pv: [] },
          bestmove: null,
        },
        "gote",
        5,
      ),
    ).toEqual({ cp: null, mate: 1, pv: [] });
  });
});
