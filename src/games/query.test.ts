import { game } from "@schema";
import { db } from "void/db";
import { describe, expect, it } from "vitest";
import { useTestDb } from "../test/d1";
import { EMPTY_FILTER, matchesFilter, newestFirst } from "./filters";
import { myOutcome } from "./outcome";
import { listGames } from "./store";
import { makeSyntheticGames } from "./test-fixtures";
import type { GameFilter, GameSummary } from "./types";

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

const FILTERS: GameFilter[] = [
  EMPTY_FILTER,
  { ...EMPTY_FILTER, result: "win" },
  { ...EMPTY_FILTER, result: "loss" },
  { ...EMPTY_FILTER, result: "draw" },
  { ...EMPTY_FILTER, result: "unknown" },
  { ...EMPTY_FILTER, side: "sente" },
  { ...EMPTY_FILTER, side: "gote" },
  { ...EMPTY_FILTER, timeControl: "3m" },
  { ...EMPTY_FILTER, source: "other" },
  { ...EMPTY_FILTER, opponent: "KURI" },
  { ...EMPTY_FILTER, opponent: "こねこ" },
  { ...EMPTY_FILTER, from: "2026-12-01", to: "2026-12-20" },
  { ...EMPTY_FILTER, from: "2026-12-27" },
  { ...EMPTY_FILTER, to: "2026-11-30" },
  { ...EMPTY_FILTER, timeControl: "10m", result: "loss", side: "gote" },
];

describe("listGames", () => {
  const t = useTestDb([USER, OTHER]);

  async function listAll(userId: string, filter: GameFilter, limit: number) {
    const pages = [];
    let cursor: string | null = null;
    do {
      const page = await t.run(() => listGames(userId, filter, { cursor, limit }));
      pages.push(page);
      cursor = page.nextCursor;
    } while (cursor !== null && pages.length < 100);
    return pages;
  }

  it.each(FILTERS)("matches matchesFilter across pages for %o", async (filter) => {
    await t.run(() => insert(USER, MINE));
    await t.run(() => insert(OTHER, THEIRS));
    const expected = MINE.filter((g) => matchesFilter(g, filter)).sort(newestFirst);

    const pages = await listAll(USER, filter, 7);
    expect(pages.flatMap((p) => p.games.map((g) => g.id))).toEqual(expected.map((g) => g.id));
    const outcomes = expected.map(myOutcome);
    // 集計は最初のページだけで返し、続きのページでは数え直さない
    for (const page of pages.slice(1)) expect(page.stats).toBeNull();
    expect(pages[0].stats).toEqual({
      total: expected.length,
      win: outcomes.filter((o) => o === "win").length,
      loss: outcomes.filter((o) => o === "loss").length,
      draw: outcomes.filter((o) => o === "draw").length,
    });
  });

  it("returns the same values as were saved, without the KIF", async () => {
    await t.run(() => insert(USER, MINE));
    const [page] = await listAll(USER, EMPTY_FILTER, 100);
    expect(page.games).toEqual([...MINE].sort(newestFirst));
    expect(page.games[0]).not.toHaveProperty("kif");
  });

  it("shows only the user's own games", async () => {
    await t.run(() => insert(USER, MINE));
    await t.run(() => insert(OTHER, THEIRS));
    const [page] = await listAll(OTHER, EMPTY_FILTER, 100);
    expect(page.games.map((g) => g.id).sort()).toEqual(THEIRS.map((g) => g.id).sort());
    expect(page.stats?.total).toBe(THEIRS.length);
  });

  it("returns an empty page for a user with no games", async () => {
    const page = await t.run(() => listGames(USER, EMPTY_FILTER, { cursor: null, limit: 20 }));
    expect(page).toEqual({
      games: [],
      nextCursor: null,
      stats: { total: 0, win: 0, loss: 0, draw: 0 },
    });
  });

  it("starts from the beginning when the cursor is broken", async () => {
    await t.run(() => insert(USER, MINE));
    const page = await t.run(() =>
      listGames(USER, EMPTY_FILTER, { cursor: "'; DROP TABLE game; --", limit: 3 }),
    );
    expect(page.games.map((g) => g.id)).toEqual(
      [...MINE]
        .sort(newestFirst)
        .slice(0, 3)
        .map((g) => g.id),
    );
  });
});
