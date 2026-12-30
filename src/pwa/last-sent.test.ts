import { describe, expect, it } from "vitest";
import { lastSentJump } from "./last-sent";

const SENT = { gameId: "g1", sentAt: 1000 };

describe("lastSentJump", () => {
  it("does nothing when nothing was sent recently", () => {
    expect(lastSentJump(null, null, "/")).toBeNull();
  });

  it("jumps to the game that was just sent", () => {
    expect(lastSentJump(SENT, null, "/")).toEqual({ path: "/games/g1", seen: "g1:1000" });
  });

  it("does not jump twice for the same send", () => {
    expect(lastSentJump(SENT, "g1:1000", "/")).toBeNull();
  });

  it("jumps again when the same game is sent again", () => {
    expect(lastSentJump({ gameId: "g1", sentAt: 2000 }, "g1:1000", "/")).toEqual({
      path: "/games/g1",
      seen: "g1:2000",
    });
  });

  it("only remembers the send when already on the game's page", () => {
    expect(lastSentJump(SENT, null, "/games/g1")).toEqual({ path: null, seen: "g1:1000" });
  });

  it("encodes the game id in the path", () => {
    expect(lastSentJump({ gameId: "a/b", sentAt: 1 }, null, "/")?.path).toBe("/games/a%2Fb");
  });
});
