import { describe, expect, it } from "vitest";
import { pvTextsOnLine, pvToText } from "./pv";
import { FORMAT_A_KIF } from "./test-fixtures";
import { parseOk } from "./test-helpers";

describe("pvToText", () => {
  it("writes a pv from the start position", async () => {
    const { record } = await parseOk(FORMAT_A_KIF);
    expect(pvToText(record, 0, ["7g7f", "3c3d", "8h2b+"])).toEqual([
      "☗７六歩",
      "☖３四歩",
      "☗２二角成",
    ]);
  });

  it("uses the position after the given ply and writes recaptures with 同", async () => {
    const { record } = await parseOk(FORMAT_A_KIF);
    // 3 手目 ２二角成 のあと、後手が同銀で取る
    expect(pvToText(record, 3, ["3a2b"])).toEqual(["☖同銀"]);
    expect(pvToText(record, 4, ["B*4e"])).toEqual(["☗４五角"]);
  });

  it("stops at a move that cannot be played", async () => {
    const { record } = await parseOk(FORMAT_A_KIF);
    expect(pvToText(record, 0, ["7g7f", "7g7f", "2g2f"])).toEqual(["☗７六歩"]);
  });
});

describe("pvTextsOnLine", () => {
  const START = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";

  it("writes a pv from a position inside a line, using 同 after the last move", () => {
    const line = { rootSfen: START, moves: ["7g7f", "3c3d", "8h2b+"] };
    expect(pvTextsOnLine(line, 3, ["3a2b", "B*4e"])).toEqual(["☖同銀", "☗４五角"]);
    expect(pvTextsOnLine(line, 1, ["3c3d"])).toEqual(["☖３四歩"]);
  });

  it("writes a pv from an edited position and stops at an illegal move", () => {
    const line = { rootSfen: "4k4/9/9/9/9/9/9/9/4K4 b G 1", moves: [] };
    expect(pvTextsOnLine(line, 0, ["G*5b", "5a5b", "9i9a"])).toEqual(["☗５二金", "☖同玉"]);
  });
});
