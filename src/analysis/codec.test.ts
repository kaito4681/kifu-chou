import { describe, expect, it } from "vitest";
import { decodePlies, decodeSettings, encodePlies, encodeSettings } from "./codec";

describe("analysis codec", () => {
  it("round-trips plies compactly", () => {
    const plies = [
      { cp: -57, mate: null, pv: ["8c8d", "2g2f"] },
      { cp: null, mate: 5, pv: ["G*5b"] },
      { cp: null, mate: null, pv: [] },
    ];
    const text = encodePlies(plies);
    expect(text).toBe('[[-57,null,"8c8d 2g2f"],[null,5,"G*5b"],[null,null,""]]');
    expect(decodePlies(text)).toEqual(plies);
  });

  it("reads broken data as plies without scores", () => {
    expect(decodePlies("not json")).toEqual([]);
    expect(decodePlies('{"a":1}')).toEqual([]);
    expect(decodePlies("[1,[null,null,3]]")).toEqual([
      { cp: null, mate: null, pv: [] },
      { cp: null, mate: null, pv: [] },
    ]);
  });

  it("round-trips settings", () => {
    const settings = { byoyomiMs: 1000, nodes: null };
    expect(decodeSettings(encodeSettings(settings))).toEqual(settings);
    expect(decodeSettings("oops")).toEqual({ byoyomiMs: null, nodes: null });
  });
});
