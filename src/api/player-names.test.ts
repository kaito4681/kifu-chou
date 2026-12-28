import { describe, expect, it } from "vitest";
import { PLAYER_NAME_ERROR_STATUS, playerNameBody } from "./player-names";

describe("PLAYER_NAME_ERROR_STATUS", () => {
  it("uses 409 for a duplicate, 404 for a missing name and 422 for other refusals", () => {
    expect(PLAYER_NAME_ERROR_STATUS).toEqual({
      name_duplicate: 409,
      name_empty: 422,
      name_too_long: 422,
      name_limit: 422,
      not_found: 404,
    });
  });
});

describe("playerNameBody", () => {
  it("accepts a name and leaves the detailed checks to checkPlayerName", () => {
    expect(playerNameBody.safeParse({ name: "" }).success).toBe(true);
    expect(playerNameBody.safeParse({ name: "x".repeat(200) }).success).toBe(true);
  });

  it("rejects very long input, other fields and a missing name", () => {
    expect(playerNameBody.safeParse({ name: "x".repeat(201) }).success).toBe(false);
    expect(playerNameBody.safeParse({ name: "a", id: "b" }).success).toBe(false);
    expect(playerNameBody.safeParse({}).success).toBe(false);
  });
});
