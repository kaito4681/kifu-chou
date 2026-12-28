import { describe, expect, it } from "vitest";
import { dropValue, isUpsideDown, parseDropTarget } from "./types";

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
