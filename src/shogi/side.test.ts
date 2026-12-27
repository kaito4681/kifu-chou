import { describe, expect, it } from "vitest";
import { outcomeFor, whichSide } from "./side";

describe("whichSide", () => {
  const game = { senteName: "hiyoko_meijin", goteName: "koneko" };

  it("returns the side whose name is registered", () => {
    expect(whichSide(game, ["hiyoko_meijin"])).toBe("sente");
    expect(whichSide(game, ["other", "koneko"])).toBe("gote");
  });

  it("asks when neither or both names are registered", () => {
    expect(whichSide(game, [])).toBe("ask");
    expect(whichSide(game, ["someone_else"])).toBe("ask");
    expect(whichSide(game, ["hiyoko_meijin", "koneko"])).toBe("ask");
    expect(whichSide({ senteName: "koneko", goteName: "koneko" }, ["koneko"])).toBe("ask");
  });

  it("compares names exactly, including case", () => {
    expect(whichSide(game, ["Hiyoko_Meijin"])).toBe("ask");
    expect(whichSide(game, ["hiyoko"])).toBe("ask");
  });
});

describe("outcomeFor", () => {
  it("compares the winner with my side", () => {
    expect(outcomeFor("sente", "sente")).toBe("win");
    expect(outcomeFor("gote", "sente")).toBe("loss");
    expect(outcomeFor("draw", "gote")).toBe("draw");
    expect(outcomeFor(null, "gote")).toBe("unknown");
  });
});
