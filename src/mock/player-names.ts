/**
 * 登録した名前（`player_name` テーブル）の仮のデータ。
 * データベースができたら、ここを D1 を読み書きする処理に置き換える。
 *
 * 値は Worker のメモリにあるだけなので、開発サーバーを止めると最初の状態に戻る。
 */
import { checkPlayerName } from "../players/name";

export type PlayerNameRow = {
  id: string;
  userId: string;
  name: string;
  createdAt: number;
};

export type PlayerNameResult = { ok: true } | { ok: false; message: string };

const SEED = ["aozora_kifu", "あおぞら"];

const store = new Map<string, PlayerNameRow[]>();

function rowsOf(userId: string): PlayerNameRow[] {
  let rows = store.get(userId);
  if (!rows) {
    rows = SEED.map((name, i) => ({
      id: crypto.randomUUID(),
      userId,
      name,
      createdAt: Date.UTC(2026, 11, 1 + i),
    }));
    store.set(userId, rows);
  }
  return rows;
}

/** 登録した順に返す。 */
export async function listPlayerNames(userId: string): Promise<PlayerNameRow[]> {
  return rowsOf(userId).map((row) => ({ ...row }));
}

export async function addPlayerName(userId: string, raw: string): Promise<PlayerNameResult> {
  const rows = rowsOf(userId);
  const check = checkPlayerName(
    raw,
    rows.map((r) => r.name),
  );
  if (!check.ok) return check;
  rows.push({ id: crypto.randomUUID(), userId, name: check.name, createdAt: Date.now() });
  return { ok: true };
}

export async function renamePlayerName(
  userId: string,
  id: string,
  raw: string,
): Promise<PlayerNameResult> {
  const rows = rowsOf(userId);
  const row = rows.find((r) => r.id === id);
  if (!row) return { ok: false, message: "名前が見つかりません" };
  const check = checkPlayerName(
    raw,
    rows.filter((r) => r.id !== id).map((r) => r.name),
  );
  if (!check.ok) return check;
  row.name = check.name;
  return { ok: true };
}

export async function deletePlayerName(userId: string, id: string): Promise<PlayerNameResult> {
  const rows = rowsOf(userId);
  const index = rows.findIndex((r) => r.id === id);
  if (index < 0) return { ok: false, message: "名前が見つかりません" };
  rows.splice(index, 1);
  return { ok: true };
}
