import { describe, expect, it } from "vitest";
import {
  commonPrefixLength,
  isPrefix,
  lineFrame,
  lineSfen,
  lineTexts,
  lineUsiPosition,
  playLine,
  sfenKey,
} from "./line";

const START = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const line = { rootSfen: START, moves: ["7g7f", "3c3d", "8h2b+", "3a2b"] };

describe("playLine", () => {
  it("plays the first n moves", () => {
    expect(playLine(line, 2).played.map((m) => m.usi)).toEqual(["7g7f", "3c3d"]);
    expect(playLine(line).played).toHaveLength(4);
  });

  it("stops before an illegal move", () => {
    const { played } = playLine({ rootSfen: START, moves: ["7g7f", "7g7f", "2g2f"] });
    expect(played.map((m) => m.usi)).toEqual(["7g7f"]);
  });
});

describe("lineSfen", () => {
  it("round-trips through SFEN", () => {
    const sfen = lineSfen(line, 3);
    expect(sfen).toBe("lnsgkgsnl/1r5+B1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/7R1/LNSGKGSNL w B 4");
    expect(lineSfen({ rootSfen: sfen, moves: ["3a2b"] }, 1)).toBe(
      lineSfen(line, 4).replace(/ 5$/, " 2"),
    );
  });

  it("compares positions without the move number", () => {
    expect(sfenKey(START)).toBe("lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b -");
  });
});

describe("lineTexts", () => {
  it("writes moves in Japanese with 同 for recaptures", () => {
    expect(lineTexts(line)).toEqual(["☗７六歩", "☖３四歩", "☗２二角成", "☖同銀"]);
  });

  it("writes only the moves after from, still knowing the previous move", () => {
    expect(lineTexts(line, 3)).toEqual(["☖同銀"]);
    expect(lineTexts(line, 1, 2)).toEqual(["☖３四歩"]);
  });
});

describe("lineFrame", () => {
  it("marks the last move and the side in check", () => {
    const frame = lineFrame(line, 1);
    expect(frame.lastMove).toEqual({ from: { file: 7, rank: 7 }, to: { file: 7, rank: 6 } });
    expect(frame.toMove).toBe("gote");
    expect(frame.check).toBeNull();
    // 後手玉 5一 に先手の金 5二（王手）
    const check = lineFrame({ rootSfen: "4k4/9/4G4/9/9/9/9/9/4K4 b - 1", moves: ["5c5b"] }, 1);
    expect(check.check).toBe("gote");
  });
});

describe("lineUsiPosition", () => {
  it("uses startpos for the standard start and keeps the whole move history", () => {
    expect(lineUsiPosition(line, 0)).toBe("position startpos");
    expect(lineUsiPosition(line, 2)).toBe("position startpos moves 7g7f 3c3d");
  });

  it("uses the sfen for other start positions", () => {
    const root = "4k4/9/9/9/9/9/9/9/4K4 b G 1";
    expect(lineUsiPosition({ rootSfen: root, moves: ["G*5b"] })).toBe(
      `position sfen ${root} moves G*5b`,
    );
    expect(lineUsiPosition({ rootSfen: root, moves: [] })).toBe(`position sfen ${root}`);
  });
});

describe("sequence helpers", () => {
  it("compares move sequences", () => {
    expect(isPrefix(["a"], ["a", "b"])).toBe(true);
    expect(isPrefix(["a", "c"], ["a", "b"])).toBe(false);
    expect(isPrefix(["a", "b", "c"], ["a", "b"])).toBe(false);
    expect(commonPrefixLength(["a", "b", "c"], ["a", "b", "d"])).toBe(2);
  });
});
