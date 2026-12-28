import { describe, expect, it } from "vitest";
import { createTokenBody } from "./tokens";

describe("createTokenBody", () => {
  it("accepts games:write", () => {
    expect(createTokenBody.safeParse({ name: "x", scopes: ["games:write"] }).success).toBe(true);
  });

  it("rejects unknown and removed scopes", () => {
    for (const scopes of [["analysis"], ["games:write", "analysis"], ["admin"], []]) {
      expect(createTokenBody.safeParse({ name: "x", scopes }).success).toBe(false);
    }
  });
});
