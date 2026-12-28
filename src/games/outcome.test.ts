import { describe, expect, it } from "vitest";
import { myOutcome } from "./outcome";

describe("myOutcome", () => {
  it("reads the result from my side", () => {
    expect(myOutcome({ mySide: "sente", winner: "sente" })).toBe("win");
    expect(myOutcome({ mySide: "gote", winner: "sente" })).toBe("loss");
    expect(myOutcome({ mySide: "gote", winner: "draw" })).toBe("draw");
    expect(myOutcome({ mySide: "gote", winner: null })).toBe("unknown");
  });

  it("tells unanswered games from other people's games", () => {
    expect(myOutcome({ mySide: null, winner: "sente" })).toBe("unanswered");
    expect(myOutcome({ mySide: "none", winner: "sente" })).toBe("others");
  });
});
