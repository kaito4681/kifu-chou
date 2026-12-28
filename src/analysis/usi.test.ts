import { describe, expect, it } from "vitest";
import { parseBestmove, parseInfo, parseMate, pvMoves, SearchCollector } from "./usi";

describe("parseInfo", () => {
  it("reads a cp score, depth, multipv, nodes and pv", () => {
    expect(
      parseInfo(
        "info depth 23 seldepth 27 multipv 1 score cp -57 nodes 1222465 nps 4061345 hashfull 96 time 301 pv 8c8d 2g2f 8d8e",
      ),
    ).toEqual({
      depth: 23,
      multipv: 1,
      nodes: 1222465,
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
    expect(parseInfo("info depth 0 multipv 1 score mate -1 pv resign")?.pv).toEqual([]);
    expect(pvMoves(["7g7f", "P*5e", "8h2b+", "rep_draw", "3c3d"])).toEqual([
      "7g7f",
      "P*5e",
      "8h2b+",
    ]);
  });

  it("ignores info string lines and non-info lines", () => {
    expect(parseInfo("info string Error! failed to read eval")).toBeNull();
    expect(parseInfo("bestmove 7g7f")).toBeNull();
    expect(parseInfo("readyok")).toBeNull();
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

  it("rejects words that are not distances", () => {
    expect(parseMate(undefined)).toBeNull();
    expect(parseMate("")).toBeNull();
    expect(parseMate("abc")).toBeNull();
  });
});

describe("parseBestmove", () => {
  it("reads moves and special words", () => {
    expect(parseBestmove("bestmove 7g7f ponder 8c8d")).toEqual({ move: "7g7f", raw: "7g7f" });
    expect(parseBestmove("bestmove resign")).toEqual({ move: null, raw: "resign" });
    expect(parseBestmove("bestmove win")).toEqual({ move: null, raw: "win" });
    expect(parseBestmove("info depth 1")).toBeUndefined();
  });
});

describe("SearchCollector", () => {
  it("keeps the latest line, including a bound from the last iteration", () => {
    const c = new SearchCollector();
    expect(
      c.feed("info depth 14 multipv 1 score cp 55 nodes 24905 pv 7g7f 8c8d 2g2f"),
    ).not.toBeNull();
    c.feed("info depth 15 multipv 1 score cp 88 lowerbound nodes 72534 pv 7g7f 8c8d");
    expect(c.finish("bestmove 7g7f ponder 8c8d")).toEqual({
      score: { cp: 88, mate: null },
      pv: ["7g7f", "8c8d"],
      depth: 15,
      nodes: 72534,
      bestmove: "7g7f",
    });
  });

  it("ignores other multipv lines and info strings", () => {
    const c = new SearchCollector();
    c.feed("info depth 5 multipv 1 score cp 10 pv 2g2f");
    expect(c.feed("info depth 5 multipv 2 score cp -20 pv 7g7f")).toBeNull();
    expect(c.feed("info string hello")).toBeNull();
    expect(c.finish("bestmove 2g2f")?.score).toEqual({ cp: 10, mate: null });
  });

  it("uses the bestmove as the pv when the pv does not start with it", () => {
    const c = new SearchCollector();
    c.feed("info depth 5 score cp 10 pv 2g2f 8c8d");
    expect(c.finish("bestmove 7g7f")?.pv).toEqual(["7g7f"]);
  });

  it("treats resign without a score as being mated", () => {
    const c = new SearchCollector();
    expect(c.finish("bestmove resign")).toEqual({
      score: { cp: null, mate: -1 },
      pv: [],
      depth: null,
      nodes: null,
      bestmove: "resign",
    });
    const d = new SearchCollector();
    d.feed("info depth 0 multipv 1 score mate -1 nodes 0 pv resign");
    expect(d.finish("bestmove resign")?.score).toEqual({ cp: null, mate: -1 });
  });

  it("returns null for lines other than bestmove", () => {
    expect(new SearchCollector().finish("info depth 1 score cp 1")).toBeNull();
  });
});
