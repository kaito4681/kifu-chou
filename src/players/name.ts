/** 登録できる名前の長さの上限（文字数）。将棋ウォーズの ID や他のアプリの名前には十分。 */
export const MAX_PLAYER_NAME_LENGTH = 50;

/** 1 人が登録できる名前の数の上限。対局ごとの照合で名前をすべて見るので多くしすぎない */
export const MAX_PLAYER_NAMES = 20;

/** 見た目の文字数（結合文字や絵文字も 1 文字と数える）。 */
export function countCharacters(text: string): number {
  let n = 0;
  for (const _ of new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text)) n++;
  return n;
}

/** 名前を登録できない理由。API の `error` の値と同じ */
export type PlayerNameError = "name_empty" | "name_too_long" | "name_duplicate";

export type PlayerNameCheck = { ok: true; name: string } | { ok: false; error: PlayerNameError };

/**
 * 登録する名前を確かめる。前後の空白だけを取り除く。
 * KIF の名前とはそのまま比べるので（side.ts の whichSide）、大文字・小文字や全角・半角は変えない。
 */
export function checkPlayerName(raw: string, existing: readonly string[]): PlayerNameCheck {
  const name = raw.trim();
  if (name === "") return { ok: false, error: "name_empty" };
  if (countCharacters(name) > MAX_PLAYER_NAME_LENGTH) return { ok: false, error: "name_too_long" };
  if (existing.includes(name)) return { ok: false, error: "name_duplicate" };
  return { ok: true, name };
}
