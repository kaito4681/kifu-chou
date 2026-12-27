/**
 * 自分の名前の読み書き（D1 の `player_name` テーブル）。docs/database.md
 *
 * 名前を足す・変える・消すたびに、手で選んでいない対局の自分の側を決め直す。
 * 名前の書き込みと決め直しは db.batch で 1 回にまとめる（D1 では batch がひとつのトランザクションになる）。
 */
import { playerName } from "@schema";
import { and, asc, db, eq, sql } from "void/db";
import { redecideMySide } from "../games/my-side";
import { checkPlayerName } from "./name";

/** 1 人が登録できる名前の数の上限。対局ごとの照合で名前をすべて見るので多くしすぎない */
export const MAX_PLAYER_NAMES = 20;

export type PlayerNameResult = { ok: true } | { ok: false; message: string };

const DUPLICATE: PlayerNameResult = { ok: false, message: "この名前はもう登録してあります" };
const NOT_FOUND: PlayerNameResult = { ok: false, message: "名前が見つかりません" };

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

/** UNIQUE 制約に反したか。drizzle は D1 のエラーを cause に包んで投げる */
function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if (e.message.includes("UNIQUE constraint failed")) return true;
  }
  return false;
}

export async function addPlayerName(userId: string, raw: string): Promise<PlayerNameResult> {
  const existing = await myNames(userId);
  const check = checkPlayerName(raw, existing);
  if (!check.ok) return check;
  if (existing.length >= MAX_PLAYER_NAMES) {
    return { ok: false, message: `名前は${MAX_PLAYER_NAMES}個まで登録できます` };
  }
  const [inserted] = await db.batch([
    db
      .insert(playerName)
      .values({ userId, name: check.name })
      // 同時に同じ名前を足したときは、あとのほうを「登録済み」として扱う
      .onConflictDoNothing()
      .returning({ id: playerName.id }),
    redecideMySide(userId),
  ]);
  return inserted.length > 0 ? { ok: true } : DUPLICATE;
}

export async function renamePlayerName(
  userId: string,
  id: string,
  raw: string,
): Promise<PlayerNameResult> {
  const rows = await listPlayerNames(userId);
  if (!rows.some((row) => row.id === id)) return NOT_FOUND;
  const check = checkPlayerName(
    raw,
    rows.filter((row) => row.id !== id).map((row) => row.name),
  );
  if (!check.ok) return check;
  try {
    const [updated] = await db.batch([
      db
        .update(playerName)
        .set({ name: check.name })
        .where(and(eq(playerName.id, id), eq(playerName.userId, userId)))
        .returning({ id: playerName.id }),
      redecideMySide(userId),
    ]);
    return updated.length > 0 ? { ok: true } : NOT_FOUND;
  } catch (e) {
    // 確かめたあとに別の画面で同じ名前を足したとき
    if (isUniqueViolation(e)) return DUPLICATE;
    throw e;
  }
}

export async function deletePlayerName(userId: string, id: string): Promise<PlayerNameResult> {
  const [deleted] = await db.batch([
    db
      .delete(playerName)
      .where(and(eq(playerName.id, id), eq(playerName.userId, userId)))
      .returning({ id: playerName.id }),
    redecideMySide(userId),
  ]);
  return deleted.length > 0 ? { ok: true } : NOT_FOUND;
}

/**
 * 「どちらがあなたですか？」で「この名前を保存する」を選んだときに名前を足す（もうあれば何もしない）。
 * 同時に答えても上限を超えないよう、数の確認を INSERT の中で行う。
 */
export function rememberNameQuery(userId: string, name: string) {
  // 列の順はテーブルと同じ（id, userId, name, createdAt）
  return db
    .insert(playerName)
    .select(
      sql`SELECT ${crypto.randomUUID()}, ${userId}, ${name}, ${Date.now()}
        WHERE (SELECT count(*) FROM ${playerName} WHERE ${playerName.userId} = ${userId}) < ${MAX_PLAYER_NAMES}`,
    )
    .onConflictDoNothing();
}

/** 「この名前を保存する」で登録できる名前か（マイページで足すときと同じ決まり） */
export function canRememberName(name: string): boolean {
  const check = checkPlayerName(name, []);
  // 前後の空白を除くと KIF の名前と一致しなくなるので、除く必要がない名前だけを登録する
  return check.ok && check.name === name;
}
