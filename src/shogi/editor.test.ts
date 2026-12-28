import { PieceType } from "tsshogi";
import { describe, expect, it } from "vitest";
import {
  boxCounts,
  changeHand,
  cyclePiece,
  EDIT_PRESETS,
  flipOwner,
  moveEditPiece,
  setSideToMove,
  sideToMove,
  togglePromotion,
  validateEdit,
} from "./editor";

const START: string = EDIT_PRESETS.standard;
const sq = (file: number, rank: number) => ({ kind: "square" as const, square: { file, rank } });

describe("moving pieces while editing", () => {
  it("moves a piece anywhere, ignoring the rules", () => {
    const next = moveEditPiece(START, sq(7, 7), sq(7, 3));
    // 7三にあった後手の歩は駒箱に入る
    expect(next).toBe("lnsgkgsnl/1r5b1/ppPpppppp/9/9/9/PP1PPPPPP/1B5R1/LNSGKGSNL b - 1");
    expect(boxCounts(next as string)[PieceType.PAWN]).toBe(1);
  });

  it("puts a replaced piece into the piece box", () => {
    const next = moveEditPiece(START, sq(8, 8), sq(2, 2));
    expect(next).not.toBeNull();
    expect(boxCounts(next as string)[PieceType.BISHOP]).toBe(1);
  });

  it("moves pieces to a hand (unpromoted) and to the piece box", () => {
    const promoted = togglePromotion(START, { file: 2, rank: 8 }) as string;
    const toHand = moveEditPiece(promoted, sq(2, 8), { kind: "hand", side: "gote" }) as string;
    expect(toHand.split(" ")[2]).toBe("r");
    const toBox = moveEditPiece(START, sq(1, 9), { kind: "box" }) as string;
    expect(boxCounts(toBox)[PieceType.LANCE]).toBe(1);
  });

  it("does not put a king in hand", () => {
    expect(moveEditPiece(START, sq(5, 9), { kind: "hand", side: "sente" })).toBeNull();
  });

  it("places pieces from the box only while the box has them", () => {
    const empty = EDIT_PRESETS.empty;
    const placed = moveEditPiece(
      empty,
      { kind: "box", piece: PieceType.ROOK, side: "gote" },
      sq(5, 5),
    ) as string;
    expect(placed.startsWith("9/9/9/9/4r4/")).toBe(true);
    expect(
      moveEditPiece(START, { kind: "box", piece: PieceType.ROOK, side: "gote" }, sq(5, 5)),
    ).toBeNull();
  });

  it("moves pieces between hands and from hand to board", () => {
    const withHand = changeHand(EDIT_PRESETS.tsume, "sente", PieceType.GOLD, 1) as string;
    expect(withHand.split(" ")[2]).toBe("G");
    const dropped = moveEditPiece(
      withHand,
      { kind: "hand", side: "sente", piece: PieceType.GOLD },
      sq(5, 2),
    ) as string;
    expect(dropped).toBe("4k4/4G4/9/9/9/9/9/9/9 b - 1");
    const given = moveEditPiece(
      withHand,
      { kind: "hand", side: "sente", piece: PieceType.GOLD },
      { kind: "hand", side: "gote" },
    ) as string;
    expect(given.split(" ")[2]).toBe("g");
  });

  it("ignores moving a piece onto its own square", () => {
    expect(moveEditPiece(START, sq(5, 9), sq(5, 9))).toBeNull();
  });
});

describe("changing pieces", () => {
  it("toggles promotion", () => {
    const next = togglePromotion(START, { file: 7, rank: 7 }) as string;
    expect(next.split(" ")[0].split("/")[6]).toBe("PP+PPPPPPP");
    expect(togglePromotion(next, { file: 7, rank: 7 })).toBe(START);
    expect(togglePromotion(START, { file: 6, rank: 9 })).toBeNull(); // 金は成れない
    expect(togglePromotion(START, { file: 5, rank: 5 })).toBeNull();
  });

  it("flips the owner", () => {
    const next = flipOwner(START, { file: 5, rank: 9 }) as string;
    expect(next.split(" ")[0].split("/")[8]).toBe("LNSGkGSNL");
  });

  it("cycles a piece through promoted and the other owner", () => {
    let sfen: string = START;
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      sfen = cyclePiece(sfen, { file: 7, rank: 7 }) as string;
      seen.push(sfen.split(" ")[0].split("/")[6]);
    }
    expect(seen).toEqual(["PP+PPPPPPP", "PPpPPPPPP", "PP+pPPPPPP", "PPPPPPPPP"]);
  });
});

describe("hands and side to move", () => {
  it("adds hand pieces from the box and returns them", () => {
    const tsume = EDIT_PRESETS.tsume;
    expect(boxCounts(tsume)[PieceType.PAWN]).toBe(18);
    const one = changeHand(tsume, "gote", PieceType.PAWN, 1) as string;
    expect(boxCounts(one)[PieceType.PAWN]).toBe(17);
    expect(changeHand(one, "gote", PieceType.PAWN, -1)).toBe(tsume);
    expect(changeHand(tsume, "gote", PieceType.PAWN, -1)).toBeNull();
    expect(changeHand(START, "sente", PieceType.ROOK, 1)).toBeNull();
  });

  it("sets the side to move", () => {
    const gote = setSideToMove(START, "gote");
    expect(sideToMove(gote)).toBe("gote");
    expect(sideToMove(START)).toBe("sente");
  });
});

describe("validateEdit", () => {
  it("accepts the standard position", () => {
    expect(validateEdit(START)).toEqual({ ok: true, warnings: [], analyzable: true });
  });

  it("accepts tsume positions without sente's king but does not analyze them", () => {
    const result = validateEdit("4k4/9/9/9/9/9/9/9/9 b G 1");
    expect(result.ok).toBe(true);
    expect(result.ok && result.analyzable).toBe(false);
    expect(result.ok && result.warnings).toHaveLength(1);
  });

  it("requires exactly one gote king", () => {
    expect(validateEdit(EDIT_PRESETS.empty)).toMatchObject({ ok: false });
    expect(validateEdit("4k3k/9/9/9/9/9/9/9/4K4 b - 1")).toMatchObject({ ok: false });
  });

  it("rejects nifu", () => {
    const result = validateEdit("4k4/9/9/9/4P4/9/4P4/9/4K4 b - 1");
    expect(result).toMatchObject({ ok: false, errors: ["先手が二歩になっています"] });
  });

  it("allows a promoted pawn on the same file", () => {
    expect(validateEdit("4k4/9/9/9/4+P4/9/4P4/9/4K4 b - 1").ok).toBe(true);
  });

  it("rejects pieces that cannot move anymore", () => {
    expect(validateEdit("P3k4/9/9/9/9/9/9/9/4K4 b - 1").ok).toBe(false);
    expect(validateEdit("4k4/N8/9/9/9/9/9/9/4K4 b - 1").ok).toBe(false);
    expect(validateEdit("4k4/9/9/9/9/9/9/9/l3K4 b - 1").ok).toBe(false);
    expect(validateEdit("4k4/9/9/9/9/9/9/n8/4K4 b - 1").ok).toBe(false);
  });

  it("rejects positions where the side not to move is in check", () => {
    // 先手の手番で、後手の玉 5一 に先手の金 5二 が利いている
    expect(validateEdit("4k4/4G4/9/9/9/9/9/9/4K4 b - 1").ok).toBe(false);
    // 後手の手番なら王手をかけられているだけ
    expect(validateEdit("4k4/4G4/9/9/9/9/9/9/4K4 w - 1").ok).toBe(true);
  });

  it("rejects too many pieces", () => {
    expect(validateEdit("4k4/9/9/9/9/9/9/9/4K4 b 3R 1").ok).toBe(false);
  });
});
