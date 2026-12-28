import { formatMove, Move, Position, type ImmutableRecord } from "tsshogi";
import { lineTexts, type Line } from "./line";
import { sfenAt } from "./usi";
import { compactMoveText } from "./move-text";

/**
 * 読み筋（USI の指し手）を、ply 手指したあとの局面から `☗２六歩` のように書く。
 * 指せない手が来たら、そこで止める（古い解析と棋譜が合わないときも画面を壊さない）。
 */
export function pvToText(
  record: ImmutableRecord,
  ply: number,
  usiMoves: readonly string[],
): string[] {
  const position = Position.newBySFEN(sfenAt(record, ply));
  if (!position) return [];
  let lastMove: Move | undefined;
  let n = 0;
  for (const node of record.moves) {
    if (node.move instanceof Move && ++n === ply) lastMove = node.move;
  }
  const texts: string[] = [];
  for (const usi of usiMoves) {
    const move = position.createMoveByUSI(usi);
    if (!move || !position.isValidMove(move)) break;
    texts.push(compactMoveText(formatMove(position, move, { lastMove })));
    position.doMove(move, { ignoreValidation: true });
    lastMove = move;
  }
  return texts;
}

/**
 * 読み筋を、手順の origin 手目まで指した局面から `☗２六歩` のように書く（分岐・編集した局面でも使える）。
 * origin 手目の手を直前の手として `同` を付ける。指せない手が来たら、そこで止める。
 */
export function pvTextsOnLine(line: Line, origin: number, usiMoves: readonly string[]): string[] {
  return lineTexts(
    { rootSfen: line.rootSfen, moves: [...line.moves.slice(0, origin), ...usiMoves] },
    origin,
  );
}
