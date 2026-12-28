/**
 * 自分の名前の読み書き（D1 の `player_name` テーブル）。docs/database.md
 */
import { playerName } from "@schema";
import { asc, db, eq } from "void/db";

/** 登録した順に返す。 */
export async function listPlayerNames(userId: string): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: playerName.id, name: playerName.name })
    .from(playerName)
    .where(eq(playerName.userId, userId))
    .orderBy(asc(playerName.createdAt), asc(playerName.id));
}

export async function myNames(userId: string): Promise<string[]> {
  return (await listPlayerNames(userId)).map((row) => row.name);
}
