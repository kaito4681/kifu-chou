/**
 * 自分の名前の読み書き（D1 の `player_name` テーブル）。docs/database.md
 *
 * どの関数も userId で絞る。userId はログインしているユーザーのもの（currentUserId(c)）を渡すこと。
 * 名前を足す・変える・消すたびに、手で選んでいない対局の自分の側を決め直す。
 * 名前の書き込みと決め直しは db.batch で 1 回にまとめる（D1 では batch がひとつのトランザクションになる）。
 */
import { playerName } from "@schema";
import { and, asc, db, eq, sql } from "void/db";
import { redecideMySide } from "../games/my-side";
import { checkPlayerName, MAX_PLAYER_NAMES, type PlayerNameError } from "./name";

export type PlayerName = { id: string; name: string };

/** 名前の書き込みの結果。error は API の `error` の値と同じ */
export type PlayerNameResult =
  | { ok: true; name: PlayerName }
  | { ok: false; error: PlayerNameError | "name_limit" | "not_found" };

const columns = { id: playerName.id, name: playerName.name };

/** 登録した順に返す。 */
export async function listPlayerNames(userId: string): Promise<PlayerName[]> {
  return db
    .select(columns)
    .from(playerName)
    .where(eq(playerName.userId, userId))
    .orderBy(asc(playerName.createdAt), asc(playerName.id));
}

export async function myNames(userId: string): Promise<string[]> {
  return (await listPlayerNames(userId)).map((row) => row.name);
}

/** UNIQUE 制約に反したか。drizzle は D1 のエラーを cause に包んで投げる */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if (e.message.includes("UNIQUE constraint failed")) return true;
  }
  return false;
}

/**
 * 名前を足す（もうあれば何もしない）。同時に足しても上限を超えないよう、数の確認を INSERT の中で行う。
 * 入れた行を返すので、足せなかったときは空になる。
 */
export function insertNameQuery(userId: string, name: string) {
  // 列の順はテーブルと同じ（id, userId, name, createdAt）
  return db
    .insert(playerName)
    .select(
      sql`SELECT ${crypto.randomUUID()}, ${userId}, ${name}, ${Date.now()}
        WHERE (SELECT count(*) FROM ${playerName} WHERE ${playerName.userId} = ${userId}) < ${MAX_PLAYER_NAMES}`,
    )
    .onConflictDoNothing()
    .returning(columns);
}

export async function addPlayerName(userId: string, raw: string): Promise<PlayerNameResult> {
  const existing = await myNames(userId);
  const check = checkPlayerName(raw, existing);
  if (!check.ok) return check;
  if (existing.length >= MAX_PLAYER_NAMES) return { ok: false, error: "name_limit" };
  const [inserted] = await db.batch([insertNameQuery(userId, check.name), redecideMySide(userId)]);
  const [row] = inserted;
  if (row) return { ok: true, name: row };
  // 確かめてから入れるまでのあいだに、別の画面で名前を足していた
  const now = await myNames(userId);
  return { ok: false, error: now.includes(check.name) ? "name_duplicate" : "name_limit" };
}

export async function renamePlayerName(
  userId: string,
  id: string,
  raw: string,
): Promise<PlayerNameResult> {
  const rows = await listPlayerNames(userId);
  if (!rows.some((row) => row.id === id)) return { ok: false, error: "not_found" };
  const check = checkPlayerName(
    raw,
    rows.filter((row) => row.id !== id).map((row) => row.name),
  );
  if (!check.ok) return check;
  try {
    const [[updated]] = await db.batch([
      db
        .update(playerName)
        .set({ name: check.name })
        .where(and(eq(playerName.id, id), eq(playerName.userId, userId)))
        .returning(columns),
      redecideMySide(userId),
    ]);
    return updated ? { ok: true, name: updated } : { ok: false, error: "not_found" };
  } catch (e) {
    // 確かめたあとに別の画面で同じ名前を足したとき
    if (isUniqueViolation(e)) return { ok: false, error: "name_duplicate" };
    throw e;
  }
}

/** 名前を消す。なければ false。 */
export async function deletePlayerName(userId: string, id: string): Promise<boolean> {
  const [deleted] = await db.batch([
    db
      .delete(playerName)
      .where(and(eq(playerName.id, id), eq(playerName.userId, userId)))
      .returning({ id: playerName.id }),
    redecideMySide(userId),
  ]);
  return deleted.length > 0;
}

/** 「この名前を保存する」で登録できる名前か（マイページで足すときと同じ決まり） */
export function canRememberName(name: string): boolean {
  const check = checkPlayerName(name, []);
  // 前後の空白を除くと KIF の名前と一致しなくなるので、除く必要がない名前だけを登録する
  return check.ok && check.name === name;
}
