import { describe, expect, it } from "vitest";
import { tokenResponseMessage } from "./messages";

const game = { senteName: "先手さん", goteName: "後手さん" };

describe("tokenResponseMessage", () => {
  it("tells that a game was saved, with the players", () => {
    expect(tokenResponseMessage("POST /api/games", 201, { game, askSide: null })).toBe(
      "保存しました（先手さん 対 後手さん）",
    );
  });

  it("asks to choose the side in the app when it was not decided", () => {
    expect(
      tokenResponseMessage("POST /api/games", 201, { game, askSide: { canRemember: true } }),
    ).toContain("どちらが自分か");
  });

  it("explains the errors a shortcut can get", () => {
    expect(tokenResponseMessage("POST /api/games", 409, { error: "duplicate", game })).toBe(
      "保存済みです（先手さん 対 後手さん）",
    );
    expect(tokenResponseMessage("POST /api/games", 422, { error: "invalid_kif" })).toBe(
      "棋譜を読めませんでした",
    );
    expect(tokenResponseMessage(null, 429, { error: "rate_limited" })).toContain("上限");
    // ショートカットのページ（/shortcut）の見出しに合わせる
    expect(tokenResponseMessage(null, 401, { error: "invalid_token" })).toBe(
      "トークンが使えません。棋譜帳の『ショートカットで送る』で登録し直してください",
    );
    expect(tokenResponseMessage(null, 403, { error: "insufficient_scope" })).not.toBeNull();
  });

  it("adds nothing to other responses", () => {
    expect(tokenResponseMessage("GET /api/games", 200, { games: [] })).toBeNull();
    expect(tokenResponseMessage("POST /api/games", 500, { error: "boom" })).toBeNull();
    expect(tokenResponseMessage("POST /api/games", 201, [])).toBeNull();
    expect(tokenResponseMessage("POST /api/games", 201, null)).toBeNull();
  });
});
