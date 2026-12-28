import { describe, expect, it } from "vitest";
import { pvToText } from "./pv";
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
