/** 登録できる名前の長さの上限（文字数）。将棋ウォーズの ID や他のアプリの名前には十分。 */
export const MAX_PLAYER_NAME_LENGTH = 50;

/** 見た目の文字数（結合文字や絵文字も 1 文字と数える）。 */
function countCharacters(text: string): number {
  let n = 0;
  for (const _ of new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(text)) n++;
  return n;
}

export type PlayerNameCheck = { ok: true; name: string } | { ok: false; message: string };

/**
 * 登録する名前を確かめる。前後の空白だけを取り除く。
 * KIF の名前とはそのまま比べるので（side.ts の whichSide）、大文字・小文字や全角・半角は変えない。
 */
export function checkPlayerName(raw: string, existing: readonly string[]): PlayerNameCheck {
  const name = raw.trim();
  if (name === "") return { ok: false, message: "名前を入力してください" };
  if (countCharacters(name) > MAX_PLAYER_NAME_LENGTH) {
    return { ok: false, message: `名前は${MAX_PLAYER_NAME_LENGTH}文字までです` };
  }
  if (existing.includes(name)) return { ok: false, message: "この名前はもう登録してあります" };
  return { ok: true, name };
}
