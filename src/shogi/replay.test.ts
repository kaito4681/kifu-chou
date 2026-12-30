import { PieceType } from "tsshogi";
import { describe, expect, it } from "vitest";
import { buildReplay, formatElapsed, pieceLabel, SQUARES, squareName, type Frame } from "./replay";
import { FORMAT_A_KIF, FORMAT_B_KIF, SPRINT_KIF } from "./test-fixtures";
import { parseOk } from "./test-helpers";

const replay = buildReplay((await parseOk(FORMAT_B_KIF)).record, FORMAT_B_KIF);

function at(frame: Frame, file: number, rank: number) {
  return frame.cells[SQUARES.findIndex((s) => s.file === file && s.rank === rank)];
}

describe("SQUARES", () => {
  it("starts at 9-1 and ends at 1-9 as seen from sente", () => {
    expect(SQUARES[0]).toEqual({ file: 9, rank: 1 });
    expect(SQUARES[8]).toEqual({ file: 1, rank: 1 });
    expect(SQUARES[80]).toEqual({ file: 1, rank: 9 });
  });
});

describe("buildReplay", () => {
  it("has one frame per move plus the start position", () => {
    expect(replay.frames).toHaveLength(23);
    expect(replay.moves).toHaveLength(22);
  });

  it("maps the start position onto the board", () => {
    const start = replay.frames[0];
    expect(start.toMove).toBe("sente");
    expect(start.lastMove).toBeNull();
    expect(at(start, 5, 9)).toEqual({ label: "玉", side: "sente", promoted: false, type: "king" });
    expect(at(start, 5, 1)).toEqual({ label: "王", side: "gote", promoted: false, type: "king" });
    expect(at(start, 2, 8)).toEqual({ label: "飛", side: "sente", promoted: false, type: "rook" });
    expect(at(start, 5, 5)).toBeNull();
    expect(start.cells.filter(Boolean)).toHaveLength(40);
  });

  it("starts from a board diagram with pieces in hand", async () => {
    const sprint = buildReplay((await parseOk(SPRINT_KIF)).record, SPRINT_KIF);
    const start = sprint.frames[0];
    expect(sprint.frames).toHaveLength(6);
    expect(start.toMove).toBe("sente");
    expect(start.cells.filter(Boolean)).toHaveLength(11);
    expect(at(start, 5, 1)).toMatchObject({ label: "王", side: "gote" });
    expect(start.hands.sente).toEqual([
      { label: "金", count: 1, type: "gold" },
      { label: "歩", count: 2, type: "pawn" },
    ]);
    expect(start.hands.gote).toEqual([
      { label: "角", count: 1, type: "bishop" },
      { label: "歩", count: 1, type: "pawn" },
    ]);
    // ▲４三歩打 のあと、先手の持ち駒の歩は 1 枚
    expect(sprint.frames[3]?.hands.sente).toContainEqual({ label: "歩", count: 1, type: "pawn" });
  });

  it("records the last move and the side to move", () => {
    const first = replay.frames[1];
    expect(first.lastMove).toEqual({ from: { file: 7, rank: 7 }, to: { file: 7, rank: 6 } });
    expect(first.toMove).toBe("gote");
    expect(at(first, 7, 6)).toMatchObject({ label: "歩", side: "sente" });
    expect(at(first, 7, 7)).toBeNull();
  });

  it("shows promotions and captured pieces in hand", () => {
    // ▲２二角成 で角を取って馬になる
    const frame = replay.frames[3];
    expect(at(frame, 2, 2)).toEqual({ label: "馬", side: "sente", promoted: true, type: "horse" });
    expect(frame.hands.sente).toEqual([{ label: "角", count: 1, type: "bishop" }]);
    expect(frame.hands.gote).toEqual([]);
  });

  it("marks drops with no origin square", () => {
    // ▲４五角打
    expect(replay.frames[5].lastMove).toEqual({ from: null, to: { file: 4, rank: 5 } });
  });

  it("orders pieces in hand from the most valuable and counts duplicates", () => {
    const order = ["飛", "角", "金", "銀", "桂", "香", "歩"];
    for (const frame of replay.frames) {
      for (const hand of [frame.hands.sente, frame.hands.gote]) {
        const idx = hand.map((p) => order.indexOf(p.label));
        expect(idx).toEqual([...idx].sort((a, b) => a - b));
        expect(hand.every((p) => p.count > 0)).toBe(true);
      }
    }
  });

  it("lists moves with notation, side and time", () => {
    expect(replay.moves[0]).toEqual({ ply: 1, text: "☗７六歩", side: "sente", elapsedMs: 1000 });
    expect(replay.moves[21]).toMatchObject({ ply: 22, text: "☖同桂", side: "gote" });
    expect(replay.hasTime).toBe(true);
  });

  it("reports the ending", () => {
    expect(replay.ending).toBe("投了");
  });

  it("shows a time-out ending as 時間切れ", async () => {
    const text = FORMAT_A_KIF.replace("23 投了", "23 時間切れ");
    expect(buildReplay((await parseOk(text)).record, text).ending).toBe("時間切れ");
  });

  it("keeps 切れ負け when the record wrote it that way", async () => {
    const text = FORMAT_A_KIF.replace("23 投了", "23 切れ負け");
    expect(buildReplay((await parseOk(text)).record, text).ending).toBe("切れ負け");
  });

  it("knows when a record has no times", async () => {
    const text = FORMAT_A_KIF.replace(/ +\( [\d:/]+\)/g, "");
    const noTime = buildReplay((await parseOk(text)).record, text);
    expect(noTime.hasTime).toBe(false);
    expect(noTime.moves).toHaveLength(22);
  });
});

describe("pieceLabel", () => {
  it("writes the king differently for each side", () => {
    expect(pieceLabel(PieceType.KING, "sente")).toBe("玉");
    expect(pieceLabel(PieceType.KING, "gote")).toBe("王");
  });

  it("uses one character for promoted pieces", () => {
    expect(pieceLabel(PieceType.PROM_SILVER, "sente")).toBe("全");
    expect(pieceLabel(PieceType.DRAGON, "gote")).toBe("龍");
  });
});

describe("formatElapsed", () => {
  it("formats minutes and seconds", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(5_999)).toBe("0:05");
    expect(formatElapsed(62_000)).toBe("1:02");
  });

  it("adds hours when needed", () => {
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
  });
});

describe("squareName", () => {
  it("writes the file in full-width digits and the rank in kanji", () => {
    expect(squareName({ file: 7, rank: 6 })).toBe("７六");
  });
});
