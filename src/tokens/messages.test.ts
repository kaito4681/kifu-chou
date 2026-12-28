import { describe, expect, it } from "vitest";
import { tokenResponseGameUrl, tokenResponseMessage } from "./messages";

const game = { senteName: "先手さん", goteName: "後手さん" };

describe("tokenResponseMessage", () => {
  it("tells that a game was saved, with the players", () => {
    expect(tokenResponseMessage("POST /api/games", 201, { game, askSide: null })).toBe(
      "保存しました（先手さん 対 後手さん）",
    );
  });

  it("asks to register the side when it was not decided", () => {
    expect(
      tokenResponseMessage("POST /api/games", 201, { game, askSide: { canRemember: true } }),
    ).toBe("保存しました（先手さん 対 後手さん）。どちらが自分か登録してください");
  });

  it("explains the errors a shortcut can get", () => {
    expect(tokenResponseMessage("POST /api/games", 409, { error: "duplicate", game })).toBe(
      "保存済みです（先手さん 対 後手さん）",
    );
    expect(tokenResponseMessage("POST /api/games", 422, { error: "invalid_kif" })).toBe(
      "棋譜を読めませんでした",
    );
    expect(tokenResponseMessage(null, 429, { error: "rate_limited" })).toContain("上限");
    expect(tokenResponseMessage("POST /api/games", 413, { error: "too_large" })).toBe(
      "棋譜が大きすぎます（64KB まで）",
    );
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

describe("tokenResponseGameUrl", () => {
  const requestUrl = "https://kifu.example/api/games";

  it("points to the saved game's page on the request origin", () => {
    expect(
      tokenResponseGameUrl(
        "POST /api/games",
        201,
        { game: { id: "g1" }, askSide: null },
        requestUrl,
      ),
    ).toBe("https://kifu.example/games/g1");
  });

  it("points to the already saved game's page for a duplicate", () => {
    expect(
      tokenResponseGameUrl(
        "POST /api/games",
        409,
        { error: "duplicate", gameId: "g2", game: { id: "g2" } },
        "http://localhost:5173/api/games?x=1",
      ),
    ).toBe("http://localhost:5173/games/g2");
  });

  it("encodes the id", () => {
    expect(
      tokenResponseGameUrl("POST /api/games", 201, { game: { id: "a/b c" } }, requestUrl),
    ).toBe("https://kifu.example/games/a%2Fb%20c");
  });

  it("adds nothing to other responses", () => {
    expect(
      tokenResponseGameUrl("GET /api/games", 200, { game: { id: "g1" } }, requestUrl),
    ).toBeNull();
    expect(
      tokenResponseGameUrl("POST /api/games", 422, { error: "invalid_kif" }, requestUrl),
    ).toBeNull();
    expect(
      tokenResponseGameUrl("POST /api/games", 409, { error: "name_duplicate" }, requestUrl),
    ).toBeNull();
    expect(tokenResponseGameUrl("POST /api/games", 201, { game: {} }, requestUrl)).toBeNull();
    expect(tokenResponseGameUrl("POST /api/games", 201, null, requestUrl)).toBeNull();
    expect(tokenResponseGameUrl(null, 401, { error: "invalid_token" }, requestUrl)).toBeNull();
  });
});
