import { Move } from "tsshogi";
import { parseKif, type KifParseError, type KifRecord } from "./kif";
import type { GameMeta } from "./types";

/** テスト用: 読み込みに成功するはずの棋譜を読む。 */
export async function parseOk(text: string): Promise<{ record: KifRecord; meta: GameMeta }> {
  const result = await parseKif(text);
  if (!result.ok) throw new Error(`expected ok but got: ${JSON.stringify(result.error)}`);
  return result;
}

/** テスト用: 読み込みに失敗するはずの棋譜を読み、エラーを返す。 */
export async function parseError(text: string): Promise<KifParseError> {
  const result = await parseKif(text);
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

/** テスト用: 棋譜の指し手を USI の一覧にする。 */
export function usiMoves(record: KifRecord): string[] {
  return record.moves.flatMap((node) => (node.move instanceof Move ? [node.move.usi] : []));
}
