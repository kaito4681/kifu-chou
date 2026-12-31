/**
 * 対局の読み書き（D1 の `game` テーブル）。docs/database.md
 *
 * どの関数も userId で絞る。userId はログインしているユーザーのもの（currentUserId(c)）を渡すこと。
 * 一覧では KIF の原本（`kif` 列）を読まない。
 */
import { game } from "@schema";
import { getTableColumns } from "drizzle-orm";
import { and, count, db, desc, eq, sql, type SQL } from "void/db";
import { decodeCursor, encodeCursor } from "./cursor";
import { cursorCondition, filterConditions, RESULT_CONDITION } from "./query";
import type { GameDetail, GameFilter, GameListPage, GameStats, GameSummary, MySide } from "./types";
import type { GameMeta } from "../shogi/types";

/** 1 人が保存できる対局の数の上限。1 局 10KB として 100MB ほど */
export const MAX_GAMES_PER_USER = 10_000;

/** 一覧と保存の結果に返す列。`kif` は大きいので入れない */
const summaryColumns = {
  id: game.id,
  source: game.source,
  startedAt: game.startedAt,
  endedAt: game.endedAt,
  timeControl: game.timeControl,
  rule: game.rule,
  handicap: game.handicap,
  senteName: game.senteName,
  senteRank: game.senteRank,
  goteName: game.goteName,
  goteRank: game.goteRank,
  winner: game.winner,
  resultReason: game.resultReason,
  moveCount: game.moveCount,
  movesHash: game.movesHash,
  mySide: game.mySide,
  mySideManual: game.mySideManual,
};

/** 一覧で一度に返す対局の数 */
export const PAGE_SIZE = 20;

function countWhere(condition: SQL) {
  return sql<number>`coalesce(sum(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;
}

/** 絞り込みに合う対局を、新しい順（開始日時、同じなら ID の降順）に、after の続きから limit 局返す。 */
export async function listGames(
  userId: string,
  filter: GameFilter,
  page: { after: string | null; limit: number },
): Promise<GameListPage> {
  const where = and(eq(game.userId, userId), ...filterConditions(filter));
  const after = decodeCursor(page.after);
  const pageQuery = db
    .select(summaryColumns)
    .from(game)
    .where(after ? and(where, cursorCondition(after)) : where)
    .orderBy(desc(game.startedAt), desc(game.id))
    // 1 局多く読んで、続きがあるかを見る
    .limit(page.limit + 1);
  const toPage = (rows: GameSummary[], stats: GameStats | null): GameListPage => {
    const games = rows.slice(0, page.limit);
    const last = games.at(-1);
    return {
      games,
      nextCursor: rows.length > page.limit && last ? encodeCursor(last) : null,
      stats,
    };
  };
  // 集計は絞り込みに合う対局をすべて読むので、続きのページでは数え直さない（画面は最初のページの値を使う）
  if (after) return toPage(await pageQuery, null);
  const [rows, [stats]] = await db.batch([
    pageQuery,
    db
      .select({
        total: count(),
        win: countWhere(RESULT_CONDITION.win),
        loss: countWhere(RESULT_CONDITION.loss),
        draw: countWhere(RESULT_CONDITION.draw),
      })
      .from(game)
      .where(where),
  ]);
  return toPage(rows, stats ?? { total: 0, win: 0, loss: 0, draw: 0 });
}

export async function getGameSummary(userId: string, gameId: string): Promise<GameSummary | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(game)
    .where(and(eq(game.id, gameId), eq(game.userId, userId)));
  return row ?? null;
}

export async function getGameDetail(userId: string, gameId: string): Promise<GameDetail | null> {
  const [row] = await db
    .select({ ...summaryColumns, kif: game.kif })
    .from(game)
    .where(and(eq(game.id, gameId), eq(game.userId, userId)));
  return row ?? null;
}

/** 自分の側を保存する。対局がなければ false。 */
export async function setMySide(
  userId: string,
  gameId: string,
  mySide: MySide,
  manual: boolean,
): Promise<boolean> {
  const rows = await db
    .update(game)
    .set({ mySide, mySideManual: manual })
    .where(and(eq(game.id, gameId), eq(game.userId, userId)))
    .returning({ id: game.id });
  return rows.length > 0;
}

/** 同じ対局（開始日時と指し手のハッシュが同じ）が保存済みなら、それを返す。 */
export async function findDuplicate(
  userId: string,
  startedAt: number,
  movesHash: string,
): Promise<GameSummary | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(game)
    .where(
      and(eq(game.userId, userId), eq(game.startedAt, startedAt), eq(game.movesHash, movesHash)),
    );
  return row ?? null;
}

/**
 * 指し手のハッシュ（開始局面を含む）が同じ対局が保存済みなら、それを返す。
 * 開始日時のない棋譜（詰めバト）は送るたびに開始日時が変わるので、こちらで探す。
 */
export async function findDuplicateByMoves(
  userId: string,
  movesHash: string,
): Promise<GameSummary | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(game)
    .where(and(eq(game.userId, userId), eq(game.movesHash, movesHash)))
    .limit(1);
  return row ?? null;
}

export async function countGames(userId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(game).where(eq(game.userId, userId));
  return row?.n ?? 0;
}

/**
 * 対局を保存する。同じ対局がすでにあれば何もせず null を返す。
 * 先に確かめてから入れると、同時に 2 回保存したときに UNIQUE 制約で失敗するので、ON CONFLICT DO NOTHING で入れる。
 */
export async function insertGame(
  userId: string,
  meta: GameMeta,
  mySide: MySide,
  kif: string,
): Promise<GameSummary | null> {
  const [row] = await db
    .insert(game)
    .values({ ...meta, userId, mySide, mySideManual: false, kif })
    .onConflictDoNothing()
    .returning(summaryColumns);
  return row ?? null;
}

/**
 * 開始日時のない棋譜（詰めバト）の対局を保存する。指し手のハッシュが同じ対局がすでにあれば何もせず null を返す。
 * 開始日時は送るたびに変わるので、同時に 2 回保存すると UNIQUE 制約がぶつからない。
 * 有無の確認を INSERT の中で行い、D1 が書き込みを 1 つずつ行うことで、片方だけが入るようにする。
 */
export async function insertGameIfNewMoves(
  userId: string,
  meta: GameMeta,
  mySide: MySide,
  kif: string,
): Promise<GameSummary | null> {
  // 列の値。Required にして全部の列と値の型を求めるので、列を足したらここも足さないと型エラーになる
  const values: Required<typeof game.$inferInsert> = {
    ...meta,
    id: crypto.randomUUID(),
    userId,
    mySide,
    mySideManual: false,
    createdAt: new Date(),
    kif,
  };
  // INSERT … SELECT は、drizzle が入れる列（生成列などを除く）をテーブルの定義の順に並べるので、値も同じ順に並べる。
  // 値は sql のパラメーターとしてそのまま渡るので、.values() と同じく列の mapToDriverValue で D1 の値にする
  // （boolean は 0/1、Date は unix ミリ秒）
  const columns = Object.entries(getTableColumns(game)).filter(
    ([, column]) => column.generated === undefined,
  ) as [keyof typeof values, (typeof game._.columns)[keyof typeof values]][];
  const [row] = await db
    .insert(game)
    .select(
      sql`SELECT ${sql.join(
        columns.map(([key, column]) => sql`${column.mapToDriverValue(values[key] as never)}`),
        sql`, `,
      )}
        WHERE NOT EXISTS (SELECT 1 FROM ${game} WHERE ${game.userId} = ${userId} AND ${game.movesHash} = ${meta.movesHash})`,
    )
    .onConflictDoNothing()
    .returning(summaryColumns);
  return row ?? null;
}

/** 対局を消す。なければ false。 */
export async function deleteGame(userId: string, gameId: string): Promise<boolean> {
  const rows = await db
    .delete(game)
    .where(and(eq(game.id, gameId), eq(game.userId, userId)))
    .returning({ id: game.id });
  return rows.length > 0;
}
