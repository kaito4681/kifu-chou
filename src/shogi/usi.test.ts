import { describe, expect, it } from "vitest";
import { HANDICAP_KIF, SPRINT_KIF, TOLERANT_KIF } from "./test-fixtures";
import { parseOk } from "./test-helpers";
import { sfenAt, usiMoves, usiPosition } from "./usi";

const STARTPOS = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";

const { record } = await parseOk(TOLERANT_KIF);
const handicap = (await parseOk(HANDICAP_KIF)).record;
const sprint = (await parseOk(SPRINT_KIF)).record;

describe("sfenAt", () => {
  it("returns the standard start position at ply 0", () => {
    expect(sfenAt(record, 0)).toBe(STARTPOS);
  });

  it("returns the position after a few pawn moves", () => {
    expect(sfenAt(record, 4)).toBe(
      "lnsgkgsnl/1r5b1/p1ppppppp/9/1p5P1/9/PPPPPPP1P/1B5R1/LNSGKGSNL b - 5",
    );
  });

  it("puts captured pieces in hand", () => {
    // ▲２四歩 △同歩 ▲同飛 で、お互いに歩を 1 枚ずつ持つ
    expect(sfenAt(record, 7)).toBe(
      "lnsgkgsnl/1r5b1/p1ppppp1p/7R1/1p7/9/PPPPPPP1P/1B7/LNSGKGSNL w Pp 8",
    );
  });

  it("marks promoted pieces with + and reflects drops", () => {
    // 竜（+R）・と（+p）、▲５五角打のあと
    expect(sfenAt(record, 15)).toBe(
      "lnsgkgsnl/1r5+R1/p1ppppp1p/9/4B4/9/P1PPPPP1P/4K4/LN+pG1GSNL w Pbs2p 16",
    );
  });

  it("clamps a ply beyond the last move and rejects a negative ply", () => {
    expect(sfenAt(record, 999)).toBe(sfenAt(record, 15));
    expect(() => sfenAt(record, -1)).toThrow(RangeError);
  });

  it("uses the handicap start position", () => {
    expect(sfenAt(handicap, 0)).toBe(
      "lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1",
    );
  });
});

describe("usiPosition", () => {
  it("writes all moves from startpos, including promotions and drops", () => {
    expect(usiPosition(record)).toBe(
      "position startpos moves 2g2f 8c8d 2f2e 8d8e 2e2d 2c2d 2h2d 8e8f 2d2c+ 8f8g+ 2c2b 8g8h 5i5h 8h7i B*5e",
    );
  });

  it("truncates at a given ply", () => {
    expect(usiPosition(record, 3)).toBe("position startpos moves 2g2f 8c8d 2f2e");
    expect(usiPosition(record, 0)).toBe("position startpos");
  });

  it("uses the SFEN of a board diagram with pieces in hand as the start", () => {
    expect(usiPosition(sprint, 0)).toBe(
      "position sfen 4kg2l/9/p4p3/9/5P3/9/P3S4/9/4KG2L b G2Pbp 1",
    );
    expect(usiPosition(sprint)).toBe(
      "position sfen 4kg2l/9/p4p3/9/5P3/9/P3S4/9/4KG2L b G2Pbp 1 moves 4e4d 4c4d P*4c B*3i 5i5h",
    );
    expect(sfenAt(sprint, 0)).toBe("4kg2l/9/p4p3/9/5P3/9/P3S4/9/4KG2L b G2Pbp 1");
  });

  it("uses an SFEN for handicap games", () => {
    expect(usiPosition(handicap)).toBe(
      "position sfen lnsgkgsn1/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL w - 1 moves 3c3d 7g7f",
    );
  });
});

describe("usiMoves", () => {
  it("lists the regular moves in USI form", () => {
    expect(usiMoves(record).slice(0, 3)).toEqual(["2g2f", "8c8d", "2f2e"]);
    expect(usiMoves(record).at(-1)).toBe("B*5e");
    expect(usiMoves(handicap)).toEqual(["3c3d", "7g7f"]);
  });
});
