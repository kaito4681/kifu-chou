import { PieceType, Position } from "tsshogi";
import { describe, expect, it } from "vitest";
import {
  createMove,
  hasNoLegalMove,
  isLegalUsi,
  isOwnPiece,
  legalTargets,
  promotionChoice,
  type MoveSource,
} from "./play";

function pos(sfen: string): Position {
  const p = Position.newBySFEN(sfen);
  if (!p) throw new Error("bad sfen");
  return p;
}

const START = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const at = (file: number, rank: number): MoveSource => ({
  kind: "square",
  square: { file, rank },
});
const names = (squares: { file: number; rank: number }[]) =>
  squares.map((s) => `${s.file}${s.rank}`).sort();

describe("legalTargets", () => {
  it("lists the squares a piece can move to", () => {
    expect(names(legalTargets(pos(START), at(7, 7)))).toEqual(["76"]);
    // 飛車は横に動ける（2 筋の歩がふさいでいる）
    expect(names(legalTargets(pos(START), at(2, 8)))).toEqual(["18", "38", "48", "58", "68", "78"]);
  });

  it("returns nothing for the opponent's pieces, empty squares and the side not to move", () => {
    expect(legalTargets(pos(START), at(3, 3))).toEqual([]);
    expect(legalTargets(pos(START), at(5, 5))).toEqual([]);
    expect(legalTargets(pos(START), { kind: "hand", side: "gote", piece: PieceType.PAWN })).toEqual(
      [],
    );
  });

  it("forbids a second pawn on the same file (nifu)", () => {
    const p = pos("4k4/9/9/9/9/9/4P4/9/4K4 b P 1");
    const targets = names(legalTargets(p, { kind: "hand", side: "sente", piece: PieceType.PAWN }));
    expect(targets).not.toContain("54");
    expect(targets).not.toContain("51"); // 行き所のない駒
    expect(targets).toContain("64");
  });

  it("forbids dropping a pawn to give checkmate (uchifuzume)", () => {
    // 後手玉 1一・後手の歩 2一、先手の金 2三（1二に利く）。1二に歩を打つと詰むので打てない
    const p = pos("7pk/9/7G1/9/9/9/9/9/K8 b P 1");
    const targets = names(legalTargets(p, { kind: "hand", side: "sente", piece: PieceType.PAWN }));
    expect(targets).not.toContain("12");
    expect(targets).toContain("13");
  });

  it("forbids moves that leave the own king in check", () => {
    // 先手玉 5九、先手の金 5八 が後手の飛 5一 の筋をふさいでいる（ピン）
    const p = pos("4r4/9/9/9/9/9/9/4G4/4K4 b - 1");
    expect(names(legalTargets(p, at(5, 8)))).toEqual(["57"]);
  });
});

describe("promotionChoice", () => {
  it("offers a choice when promotion is optional", () => {
    const p = pos("4k4/9/9/2P6/9/9/9/9/4K4 b - 1");
    expect(promotionChoice(p, at(7, 4), { file: 7, rank: 3 })).toBe("optional");
  });

  it("requires promotion when the piece would have nowhere to go", () => {
    const p = pos("4k4/2P6/9/9/9/9/9/9/4K4 b - 1");
    expect(promotionChoice(p, at(7, 2), { file: 7, rank: 1 })).toBe("must");
    const knight = pos("4k4/9/9/2N6/9/9/9/9/4K4 b - 1");
    expect(promotionChoice(knight, at(7, 4), { file: 6, rank: 2 })).toBe("must");
  });

  it("never promotes outside the promotion zone, drops or promoted pieces", () => {
    expect(promotionChoice(pos(START), at(7, 7), { file: 7, rank: 6 })).toBe("never");
    const p = pos("4k4/9/9/9/9/9/9/9/4K4 b P 1");
    expect(
      promotionChoice(
        p,
        { kind: "hand", side: "sente", piece: PieceType.PAWN },
        { file: 5, rank: 3 },
      ),
    ).toBe("never");
    const horse = pos("4k4/9/9/9/9/2+B6/9/9/4K4 b - 1");
    expect(promotionChoice(horse, at(7, 6), { file: 4, rank: 3 })).toBe("never");
  });

  it("returns null for illegal moves", () => {
    expect(promotionChoice(pos(START), at(7, 7), { file: 7, rank: 5 })).toBeNull();
  });

  it("treats a move out of the zone as promotable (gote)", () => {
    const p = pos("4k4/9/9/9/9/9/2p6/9/4K4 w - 1");
    expect(promotionChoice(p, at(7, 7), { file: 7, rank: 8 })).toBe("optional");
  });
});

describe("createMove", () => {
  it("creates the plain or promoted move as chosen", () => {
    const p = pos("4k4/9/9/2P6/9/9/9/9/4K4 b - 1");
    expect(createMove(p, at(7, 4), { file: 7, rank: 3 }, true)?.usi).toBe("7d7c+");
    expect(createMove(p, at(7, 4), { file: 7, rank: 3 }, false)?.usi).toBe("7d7c");
  });

  it("promotes automatically when it is mandatory and ignores the choice when not allowed", () => {
    const p = pos("4k4/2P6/9/9/9/9/9/9/4K4 b - 1");
    expect(createMove(p, at(7, 2), { file: 7, rank: 1 }, false)?.usi).toBe("7b7a+");
    expect(createMove(pos(START), at(7, 7), { file: 7, rank: 6 }, true)?.usi).toBe("7g7f");
  });

  it("creates drops and rejects illegal moves", () => {
    const p = pos("4k4/9/9/9/9/9/9/9/4K4 b G 1");
    expect(
      createMove(p, { kind: "hand", side: "sente", piece: PieceType.GOLD }, { file: 5, rank: 2 })
        ?.usi,
    ).toBe("G*5b");
    expect(createMove(pos(START), at(7, 7), { file: 7, rank: 5 })).toBeNull();
  });
});

describe("helpers", () => {
  it("knows whose pieces can be moved", () => {
    expect(isOwnPiece(pos(START), at(7, 7))).toBe(true);
    expect(isOwnPiece(pos(START), at(3, 3))).toBe(false);
  });

  it("checks USI moves", () => {
    expect(isLegalUsi(pos(START), "7g7f")).toBe(true);
    expect(isLegalUsi(pos(START), "7g7e")).toBe(false);
    expect(isLegalUsi(pos(START), "nonsense")).toBe(false);
  });

  it("detects checkmate", () => {
    // 後手玉 1一、先手の金 1二・銀 2三 で詰み（後手の手番）
    expect(hasNoLegalMove(pos("8k/8G/7S1/9/9/9/9/9/K8 w - 1"))).toBe(true);
    expect(hasNoLegalMove(pos(START))).toBe(false);
  });
});
