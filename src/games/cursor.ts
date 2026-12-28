import type { GameSummary } from "./types";

/**
 * 続きを読む位置の形。`after` の値をこれで確かめる（合わなければ 400）。
 * 1970 年より前の対局（昔の棋譜）は startedAt が負になるので、負の数も受け付ける。
 */
export const CURSOR_PATTERN = /^(-?\d{1,15})_([\w-]{1,64})$/;

/**
 * 続きを読む位置。新しい順（開始日時、同じなら ID の降順）で、最後に見せた対局を指す。
 * D1 では (startedAt, id) の範囲で読む（query.ts の cursorCondition）ので、
 * あいだに保存・削除しても抜けや重なりが出ない。
 */
export function encodeCursor(game: Pick<GameSummary, "startedAt" | "id">): string {
  return `${game.startedAt}_${game.id}`;
}

export function decodeCursor(
  raw: string | undefined | null,
): { startedAt: number; id: string } | null {
  const m = CURSOR_PATTERN.exec(raw ?? "");
  return m ? { startedAt: Number(m[1]), id: m[2] } : null;
}

/** 新しい順の比較。a が先なら負。 */
export function newestFirst(
  a: Pick<GameSummary, "startedAt" | "id">,
  b: Pick<GameSummary, "startedAt" | "id">,
): number {
  if (a.startedAt !== b.startedAt) return b.startedAt - a.startedAt;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}
