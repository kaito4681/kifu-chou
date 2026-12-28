import { describe, expect, it } from "vitest";
import { analysisInputSchema, MAX_ANALYSIS_PLIES, MAX_PV_MOVES } from "./schema";

const valid = {
  engine: "TestEngine 1.0",
  settings: { byoyomiMs: 1000, nodes: null },
  plies: [
    { cp: 30, mate: null, pv: ["7g7f", "3c3d", "8h2b+", "P*5e"] },
    { cp: null, mate: -3, pv: [] },
    { cp: null, mate: null, pv: [] },
  ],
};

const ok = (value: unknown) => analysisInputSchema.safeParse(value).success;

describe("analysisInputSchema", () => {
  it("accepts a well-formed analysis", () => {
    expect(ok(valid)).toBe(true);
  });

  it("rejects both cp and mate, and mate 0", () => {
    expect(ok({ ...valid, plies: [{ cp: 1, mate: 2, pv: [] }] })).toBe(false);
    expect(ok({ ...valid, plies: [{ cp: null, mate: 0, pv: [] }] })).toBe(false);
  });

  it("rejects moves that are not USI", () => {
    expect(ok({ ...valid, plies: [{ cp: 0, mate: null, pv: ["resign"] }] })).toBe(false);
    expect(ok({ ...valid, plies: [{ cp: 0, mate: null, pv: ["7g7f "] }] })).toBe(false);
    expect(ok({ ...valid, plies: [{ cp: 0, mate: null, pv: ["K*5e"] }] })).toBe(false);
  });

  it("bounds sizes", () => {
    const longPv = Array.from({ length: MAX_PV_MOVES + 1 }, () => "7g7f");
    expect(ok({ ...valid, plies: [{ cp: 0, mate: null, pv: longPv }] })).toBe(false);
    const ply = { cp: 0, mate: null, pv: [] };
    expect(ok({ ...valid, plies: Array.from({ length: MAX_ANALYSIS_PLIES + 1 }, () => ply) })).toBe(
      false,
    );
    expect(ok({ ...valid, plies: [] })).toBe(false);
    expect(ok({ ...valid, engine: "x".repeat(101) })).toBe(false);
    expect(ok({ ...valid, engine: "  " })).toBe(false);
    expect(ok({ ...valid, plies: [{ cp: 1.5, mate: null, pv: [] }] })).toBe(false);
  });

  it("rejects unknown fields", () => {
    expect(ok({ ...valid, extra: 1 })).toBe(false);
    expect(ok({ ...valid, plies: [{ cp: 0, mate: null, pv: [], best: "7g7f" }] })).toBe(false);
    expect(ok({ ...valid, settings: { byoyomiMs: 1 } })).toBe(false);
  });
});
