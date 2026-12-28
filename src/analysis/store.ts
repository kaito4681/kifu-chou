/**
 * 解析結果の読み書き（D1 の `game_analysis` テーブル）。docs/database.md
 * どの関数も userId で絞る。userId はログインしているユーザーのもの（currentUserId(c)）を渡すこと。
 */
import { game, gameAnalysis } from "@schema";
import { and, db, desc, eq, isNull } from "void/db";
import { decodePlies, decodeSettings, encodePlies, encodeSettings } from "./codec";
import type { AnalysisInput, GameAnalysis } from "./types";

/** 解析を待つ対局を一度に返す数の上限 */
export const MAX_PENDING_LIMIT = 100;

export type SaveAnalysisOutcome = "saved" | "not_found" | "too_many_plies";

/**
 * 解析結果を保存する（前の結果は置き換える）。
 * 手数は開始局面を含めて moveCount + 1 まで。途中までの解析も受け付ける。
 */
export async function saveAnalysis(
  userId: string,
  gameId: string,
  input: AnalysisInput,
): Promise<SaveAnalysisOutcome> {
  const [row] = await db
    .select({ moveCount: game.moveCount })
    .from(game)
    .where(and(eq(game.id, gameId), eq(game.userId, userId)));
  if (!row) return "not_found";
  if (input.plies.length > row.moveCount + 1) return "too_many_plies";
  const values = {
    engine: input.engine,
    settings: encodeSettings(input.settings),
    plies: encodePlies(input.plies),
    createdAt: new Date(),
  };
  await db
    .insert(gameAnalysis)
    .values({ gameId, userId, ...values })
    .onConflictDoUpdate({ target: gameAnalysis.gameId, set: values });
  return "saved";
}

export async function getAnalysis(userId: string, gameId: string): Promise<GameAnalysis | null> {
  const [row] = await db
    .select()
    .from(gameAnalysis)
    .where(and(eq(gameAnalysis.gameId, gameId), eq(gameAnalysis.userId, userId)));
  if (!row) return null;
  return {
    engine: row.engine,
    settings: decodeSettings(row.settings),
    plies: decodePlies(row.plies),
    createdAt: row.createdAt.getTime(),
  };
}

/** 解析を待つ対局（新しい順）。 */
export type PendingGame = {
  id: string;
  startedAt: number;
  moveCount: number;
  senteName: string;
  goteName: string;
};

/** まだ解析結果のない対局を、新しい順に limit 局まで返す。 */
export async function listPendingGames(userId: string, limit: number): Promise<PendingGame[]> {
  return db
    .select({
      id: game.id,
      startedAt: game.startedAt,
      moveCount: game.moveCount,
      senteName: game.senteName,
      goteName: game.goteName,
    })
    .from(game)
    .leftJoin(gameAnalysis, eq(gameAnalysis.gameId, game.id))
    .where(and(eq(game.userId, userId), isNull(gameAnalysis.gameId)))
    .orderBy(desc(game.startedAt), desc(game.id))
    .limit(Math.min(Math.max(1, limit), MAX_PENDING_LIMIT));
}
