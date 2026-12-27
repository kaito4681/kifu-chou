import type { ImmutableRecord } from "tsshogi";

/**
 * 指し手のハッシュ（SHA-256 の 16 進）。同じ対局の重複登録を見分けるのに使う。
 *
 * 元にする文字列は USI の position コマンド（`position startpos moves 7g7f 3c3d ...`、
 * 平手以外は `position sfen <開始局面> moves ...`）。KIF の書き方（`同`、手数の右寄せ、
 * 消費時間、終局の語、`まで…` の行）は入らないので、どのアプリからコピーしても同じになる。
 * この文字列の作り方を変えると既存のハッシュと合わなくなるので、変えるときは
 * PARSER_VERSION を上げて保存済みの対局を読み直すこと。
 */
export async function movesHash(record: ImmutableRecord): Promise<string> {
  const data = new TextEncoder().encode(record.getUSI({ allMoves: true }));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
