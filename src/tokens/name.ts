import { countCharacters } from "../players/name";

/** 1 人が持てるトークンの数 */
export const MAX_API_TOKENS = 5;

/** トークンの名前の長さの上限（見た目の文字数） */
export const MAX_TOKEN_NAME_LENGTH = 30;

/** トークンの名前を確かめる。前後の空白を除く */
export function checkTokenName(
  raw: string,
): { ok: true; name: string } | { ok: false; error: "name_empty" | "name_too_long" } {
  const name = raw.trim();
  if (name === "") return { ok: false, error: "name_empty" };
  if (countCharacters(name) > MAX_TOKEN_NAME_LENGTH) return { ok: false, error: "name_too_long" };
  return { ok: true, name };
}
