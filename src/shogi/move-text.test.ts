import { describe, expect, it } from "vitest";
import { compactMoveText } from "./move-text";

describe("compactMoveText", () => {
  it("removes full-width and half-width spaces after 同", () => {
    expect(compactMoveText("☖同\u3000銀")).toBe("☖同銀");
    expect(compactMoveText("△同 成銀")).toBe("△同成銀");
    expect(compactMoveText("☗同\u3000\u3000歩")).toBe("☗同歩");
  });

  it("leaves other moves alone", () => {
    expect(compactMoveText("☗７六歩")).toBe("☗７六歩");
  });
});
