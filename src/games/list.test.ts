import { game } from "@schema";
import { db } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import { newestFirst } from "./cursor";
import { EMPTY_FILTER } from "./filters";
import { myOutcome } from "./outcome";
import { listGames } from "./store";
import { makeSyntheticGames } from "./test-fixtures";
import type { GameSummary } from "./types";

const USER = "user-1";
const OTHER = "user-2";

function synthetic(): GameSummary[] {
  const games = makeSyntheticGames(60);
  // 開始日時が同じ対局でも、ページの境目で抜けたり重なったりしないことを確かめる
  for (const g of games.slice(4, 9)) g.startedAt = games[4].startedAt;
  return games;
}

const MINE = synthetic();
// 他人の対局。中身は同じでも別の利用者の行として入れる
const THEIRS = makeSyntheticGames(10, 1).map((g) => ({ ...g, id: `other-${g.id}` }));

async function insert(userId: string, games: readonly GameSummary[]) {
  const [first, ...rest] = games.map((g) =>
    db.insert(game).values({ ...g, userId, parserVersion: 1, kif: "KIF" }),
  );
  if (first) await db.batch([first, ...rest]);
}

describe("listGames", () => {
  const t = useTestDb([USER, OTHER]);

  async function listAll(userId: string, limit: number) {
    const pages = [];
    let after: string | null = null;
    do {
      const page = await t.run(() => listGames(userId, EMPTY_FILTER, { after, limit }));
      pages.push(page);
      after = page.nextCursor;
    } while (after !== null && pages.length < 100);
    return pages;
  }

  it("pages through every game, newest first, without gaps or overlaps", async () => {
    await t.run(() => insert(USER, MINE));
    await t.run(() => insert(OTHER, THEIRS));
    const expected = [...MINE].sort(newestFirst);

    const pages = await listAll(USER, 7);
    expect(pages).toHaveLength(Math.ceil(MINE.length / 7));
    expect(pages.flatMap((p) => p.games.map((g) => g.id))).toEqual(expected.map((g) => g.id));
    expect(pages.at(-1)?.nextCursor).toBeNull();
  });

  it("counts results on the first page only", async () => {
    await t.run(() => insert(USER, MINE));
    const pages = await listAll(USER, 7);
    const outcomes = MINE.map(myOutcome);
    expect(pages[0].stats).toEqual({
      total: MINE.length,
      win: outcomes.filter((o) => o === "win").length,
      loss: outcomes.filter((o) => o === "loss").length,
      draw: outcomes.filter((o) => o === "draw").length,
    });
    for (const page of pages.slice(1)) expect(page.stats).toBeNull();
  });

  it("returns the same values as were saved, without the KIF", async () => {
    await t.run(() => insert(USER, MINE));
    const [page] = await listAll(USER, 100);
    expect(page.games).toEqual([...MINE].sort(newestFirst));
    expect(page.games[0]).not.toHaveProperty("kif");
  });

  it("shows only the user's own games", async () => {
    await t.run(() => insert(USER, MINE));
    await t.run(() => insert(OTHER, THEIRS));
    const [page] = await listAll(OTHER, 100);
    expect(page.games.map((g) => g.id).sort()).toEqual(THEIRS.map((g) => g.id).sort());
    expect(page.stats?.total).toBe(THEIRS.length);
  });

  it("does not continue into another user's games from their cursor", async () => {
    await t.run(() => insert(USER, MINE));
    await t.run(() => insert(OTHER, THEIRS));
    const [theirFirst] = await listAll(OTHER, 3);
    const page = await t.run(() =>
      listGames(USER, EMPTY_FILTER, { after: theirFirst.nextCursor, limit: 100 }),
    );
    expect(page.games.every((g) => MINE.some((m) => m.id === g.id))).toBe(true);
  });

  it("returns an empty page for a user with no games", async () => {
    const page = await t.run(() => listGames(USER, EMPTY_FILTER, { after: null, limit: 20 }));
    expect(page).toEqual({
      games: [],
      nextCursor: null,
      stats: { total: 0, win: 0, loss: 0, draw: 0 },
    });
  });

  it("starts from the beginning when the cursor is broken", async () => {
    await t.run(() => insert(USER, MINE));
    const page = await t.run(() =>
      listGames(USER, EMPTY_FILTER, { after: "'; DROP TABLE game; --", limit: 3 }),
    );
    expect(page.games.map((g) => g.id)).toEqual(
      [...MINE]
        .sort(newestFirst)
        .slice(0, 3)
        .map((g) => g.id),
    );
  });
});
