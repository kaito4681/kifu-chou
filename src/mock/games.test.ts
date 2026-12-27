import { describe, expect, it } from "vitest";
import { EMPTY_FILTER } from "../games/filters";
import { createMockStore, makeMockGames } from "./games";

describe("makeMockGames", () => {
  it("is deterministic and newest first", () => {
    const games = makeMockGames(30);
    expect(makeMockGames(30)).toEqual(games);
    for (let i = 1; i < games.length; i++) {
      expect(games[i].startedAt).toBeLessThan(games[i - 1].startedAt);
    }
  });

  it("includes unanswered games and other people's games", () => {
    const sides = new Set(makeMockGames(30).map((g) => g.mySide));
    expect(sides).toContain(null);
    expect(sides).toContain("none");
  });
});

describe("createMockStore list", () => {
  it("pages through every game exactly once with the cursor", async () => {
    const store = createMockStore(makeMockGames(25), []);
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 5; i++) {
      const page = await store.list("u", EMPTY_FILTER, { cursor, limit: 10 });
      seen.push(...page.games.map((g) => g.id));
      expect(page.stats.total).toBe(25);
      cursor = page.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(makeMockGames(25).map((g) => g.id));
  });

  it("counts wins and losses over the whole filtered list", async () => {
    const games = makeMockGames(40);
    const store = createMockStore(games, []);
    const page = await store.list(
      "u",
      { ...EMPTY_FILTER, result: "win" },
      { cursor: null, limit: 5 },
    );
    expect(page.stats.total).toBe(page.stats.win);
    expect(page.games.length).toBeLessThanOrEqual(5);
  });
});
