/**
 * 盤の上で駒を動かすときの決まり（指せるマス・成り・指し手づくり）。
 * 決まりそのもの（二歩・打ち歩詰め・王手放置・行き所のない駒・成れる段）は tsshogi に任せる。
 */
import { Move, PieceType, Square, type ImmutablePosition } from "tsshogi";
import { colorOf, SQUARES, type SquareRef } from "./replay";
import type { Side } from "./types";

/** 持ち駒にできる駒の種類（成っていない、玉でない駒） */
export type HandPieceType =
  | PieceType.PAWN
  | PieceType.LANCE
  | PieceType.KNIGHT
  | PieceType.SILVER
  | PieceType.GOLD
  | PieceType.BISHOP
  | PieceType.ROOK;

/** 動かす駒。盤上の駒か、持ち駒 */
export type MoveSource =
  | { kind: "square"; square: SquareRef }
  | { kind: "hand"; side: Side; piece: HandPieceType };

/**
 * 成るかどうかの決め方。
 * - never: 成れない（成れる段でない・成れない駒・打つ手）
 * - optional: 成るか成らないかを選ぶ
 * - must: 成らないと行き所がなくなるので必ず成る
 */
export type PromotionChoice = "never" | "optional" | "must";

function toSquare({ file, rank }: SquareRef): Square {
  return new Square(file, rank);
}

/** tsshogi の指し手の作り方に渡す「どこから」 */
function fromOf(source: MoveSource): Square | PieceType {
  return source.kind === "square" ? toSquare(source.square) : source.piece;
}

/** 手番の側が動かせる駒か（相手の駒・空のマス・相手の持ち駒は動かせない） */
export function isOwnPiece(position: ImmutablePosition, source: MoveSource): boolean {
  if (source.kind === "hand") {
    return (
      colorOf(source.side) === position.color &&
      position.hand(position.color).count(source.piece) > 0
    );
  }
  const piece = position.board.at(toSquare(source.square));
  return piece !== null && piece.color === position.color;
}

/** 成る・成らないの 2 つの指し手（指せないほうは null） */
function candidates(
  position: ImmutablePosition,
  source: MoveSource,
  to: SquareRef,
): { plain: Move | null; promoted: Move | null } {
  if (!isOwnPiece(position, source)) return { plain: null, promoted: null };
  const move = position.createMove(fromOf(source), toSquare(to));
  if (!move) return { plain: null, promoted: null };
  const promotedMove = move.withPromote();
  return {
    plain: position.isValidMove(move) ? move : null,
    promoted: source.kind === "square" && position.isValidMove(promotedMove) ? promotedMove : null,
  };
}

/** そのマスへ指せるときの成りの決め方。指せなければ null */
export function promotionChoice(
  position: ImmutablePosition,
  source: MoveSource,
  to: SquareRef,
): PromotionChoice | null {
  const { plain, promoted } = candidates(position, source, to);
  if (plain && promoted) return "optional";
  if (promoted) return "must";
  if (plain) return "never";
  return null;
}

/** 駒を動かせるマスの一覧（SQUARES の並び）。動かせない駒なら空 */
export function legalTargets(position: ImmutablePosition, source: MoveSource): SquareRef[] {
  if (!isOwnPiece(position, source)) return [];
  return SQUARES.filter((to) => promotionChoice(position, source, to) !== null);
}

/**
 * 指し手を作る。promote は成るかどうか（must・never のときは無視して決まりどおりにする）。
 * 指せない手なら null。
 */
export function createMove(
  position: ImmutablePosition,
  source: MoveSource,
  to: SquareRef,
  promote = false,
): Move | null {
  const { plain, promoted } = candidates(position, source, to);
  if (plain && promoted) return promote ? promoted : plain;
  return promoted ?? plain;
}

/** USI の指し手が、その局面で指せる手か */
export function isLegalUsi(position: ImmutablePosition, usi: string): boolean {
  const move = position.createMoveByUSI(usi);
  return move !== null && position.isValidMove(move);
}

/** 指せる手が 1 つもないか（詰み。打ち歩詰めで逃れる局面も含めて tsshogi で確かめる） */
export function hasNoLegalMove(position: ImmutablePosition): boolean {
  const pieces = position.board
    .listNonEmptySquares()
    .filter((sq) => position.board.at(sq)?.color === position.color)
    .map((sq): MoveSource => ({ kind: "square", square: { file: sq.file, rank: sq.rank } }));
  const side: Side = position.color === colorOf("sente") ? "sente" : "gote";
  const hand = position
    .hand(position.color)
    .counts.filter((c) => c.count > 0)
    .map((c): MoveSource => ({ kind: "hand", side, piece: c.type as HandPieceType }));
  return [...pieces, ...hand].every((source) => legalTargets(position, source).length === 0);
}
