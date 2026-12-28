import { describe, expect, it } from "vitest";
import { isValidatorError } from "./errors";

describe("isValidatorError", () => {
  it("recognizes the bodies Void's validator returns", () => {
    expect(isValidatorError({ error: "Validation failed", issues: [] })).toBe(true);
    expect(isValidatorError({ error: "Invalid JSON body" })).toBe(true);
    expect(isValidatorError({ error: "Invalid form body" })).toBe(true);
  });

  it("leaves the API's own error codes alone", () => {
    expect(isValidatorError({ error: "invalid_request" })).toBe(false);
    expect(isValidatorError({ error: "duplicate", gameId: "g1" })).toBe(false);
  });

  it("ignores bodies that are not error objects", () => {
    for (const body of [null, undefined, "Validation failed", [], { message: "x" }, { error: 1 }]) {
      expect(isValidatorError(body)).toBe(false);
    }
  });
});
