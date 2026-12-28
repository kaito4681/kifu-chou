/**
 * 対局の読み書き（D1 の `game` テーブル）。docs/database.md
 *
 * どの関数も userId で絞る。userId はログインしているユーザーのもの（currentUserId(c)）を渡すこと。
 * 一覧では KIF の原本（`kif` 列）を読まない。
 */
import { game } from "@schema";
import { and, count, db, eq } from "void/db";
import type { GameSummary, MySide } from "./types";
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

export async function getGameSummary(userId: string, gameId: string): Promise<GameSummary | null> {
  const [row] = await db
    .select(summaryColumns)
    .from(game)
    .where(and(eq(game.id, gameId), eq(game.userId, userId)));
  return row ?? null;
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
