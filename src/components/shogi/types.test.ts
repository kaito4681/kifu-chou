import { describe, expect, it } from "vitest";
import { buildReplay } from "../../shogi/replay";
import { FORMAT_B_KIF } from "../../shogi/test-fixtures";
import { parseOk } from "../../shogi/test-helpers";
import { dropValue, isOneMoveAhead, isUpsideDown, moveAnimation, parseDropTarget } from "./types";

describe("drop targets", () => {
  it("round-trips through the data-drop attribute", () => {
    for (const target of [
      { kind: "square" as const, square: { file: 7, rank: 6 } },
      { kind: "hand" as const, side: "gote" as const },
      { kind: "box" as const },
    ]) {
      expect(parseDropTarget(dropValue(target))).toEqual(target);
    }
  });

  it("ignores unknown values", () => {
    expect(parseDropTarget(undefined)).toBeNull();
    expect(parseDropTarget("square:0:5")).toBeNull();
    expect(parseDropTarget("square:x:5")).toBeNull();
    expect(parseDropTarget("hand:black")).toBeNull();
    expect(parseDropTarget("board")).toBeNull();
  });
});

describe("piece orientation", () => {
  it("draws the top side's pieces upside down and follows the board flip", () => {
    expect(isUpsideDown("gote", false)).toBe(true);
    expect(isUpsideDown("sente", false)).toBe(false);
    expect(isUpsideDown("sente", true)).toBe(true);
    expect(isUpsideDown("gote", true)).toBe(false);
  });
});

describe("moveAnimation", async () => {
  const { frames } = buildReplay((await parseOk(FORMAT_B_KIF)).record, FORMAT_B_KIF);

  it("slides a moved piece from its old square on a one-move step", () => {
    // ７六歩(77): one rank up as seen from sente
    expect(moveAnimation(frames[0]!, frames[1]!, false)).toEqual({ kind: "slide", dx: 0, dy: 1 });
    expect(moveAnimation(frames[0]!, frames[1]!, true)).toEqual({ kind: "slide", dx: 0, dy: -1 });
    // ２二角成(88) captures: six files right and six ranks up
    expect(moveAnimation(frames[2]!, frames[3]!, false)).toEqual({ kind: "slide", dx: -6, dy: 6 });
  });

  it("drops a piece from the hand", () => {
    // ４五角打
    expect(moveAnimation(frames[4]!, frames[5]!, false)).toEqual({ kind: "drop" });
  });

  it("does not animate when going back or staying", () => {
    expect(moveAnimation(frames[2]!, frames[1]!, false)).toBeNull();
    expect(moveAnimation(frames[1]!, frames[0]!, false)).toBeNull();
    expect(moveAnimation(frames[3]!, frames[3]!, false)).toBeNull();
    expect(moveAnimation(null, frames[3]!, false)).toBeNull();
  });
});

describe("isOneMoveAhead", () => {
  const root = "startpos";
  it("is true only when one move is added to the same sequence", () => {
    expect(isOneMoveAhead({ root, moves: ["7g7f"] }, { root, moves: ["7g7f", "3c3d"] })).toBe(true);
    expect(isOneMoveAhead({ root, moves: [] }, { root, moves: ["7g7f", "3c3d"] })).toBe(false);
    expect(isOneMoveAhead({ root, moves: ["7g7f", "3c3d"] }, { root, moves: ["7g7f"] })).toBe(
      false,
    );
    expect(isOneMoveAhead({ root, moves: ["2g2f"] }, { root, moves: ["7g7f", "3c3d"] })).toBe(
      false,
    );
    expect(isOneMoveAhead({ root, moves: [] }, { root: "edited", moves: ["7g7f"] })).toBe(false);
    expect(isOneMoveAhead(null, { root, moves: ["7g7f"] })).toBe(false);
  });
});
