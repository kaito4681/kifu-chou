/**
 * 盤面の編集（駒を自由に置く・取り除く・成る・持ち主を変える・持ち駒を増減する・手番を決める）と、
 * 編集を終えるときの局面の確かめ。局面は SFEN の文字で持ち、1 つ操作するごとに新しい SFEN を返す。
 *
 * 駒の数は本物の駒の数（歩 18・香桂銀金 4・角飛 2・玉 2）を超えない。盤と持ち駒にない駒は駒箱にある。
 * 駒箱から置けるのは駒箱にある駒だけ。
 */
import {
  Color,
  countNotExistingPieces,
  handPieceTypes,
  InitialPositionSFEN,
  isPromotable,
  Piece,
  PieceType,
  Position,
  promotedPieceType,
  reverseColor,
  Square,
  unpromotedPieceType,
} from "tsshogi";
import type { HandPieceType } from "./play";
import { colorOf, sideOf, type SquareRef } from "./replay";
import type { Side } from "./types";

/** 駒箱に入る駒の種類（成っていない駒と玉） */
export type BoxPieceType = HandPieceType | PieceType.KING;

export const BOX_PIECE_TYPES: readonly BoxPieceType[] = [
  PieceType.KING,
  PieceType.ROOK,
  PieceType.BISHOP,
  PieceType.GOLD,
  PieceType.SILVER,
  PieceType.KNIGHT,
  PieceType.LANCE,
  PieceType.PAWN,
];

/** 持ち駒の並び（価値の高い順） */
export const HAND_PIECE_TYPES: readonly HandPieceType[] = [
  PieceType.ROOK,
  PieceType.BISHOP,
  PieceType.GOLD,
  PieceType.SILVER,
  PieceType.KNIGHT,
  PieceType.LANCE,
  PieceType.PAWN,
];

/** 編集でつかむ駒。盤上・持ち駒・駒箱（駒箱の駒は、置くときの持ち主も決める） */
export type EditSource =
  | { kind: "square"; square: SquareRef }
  | { kind: "hand"; side: Side; piece: HandPieceType }
  | { kind: "box"; piece: BoxPieceType; side: Side };

/** 編集で駒を置く先。盤上のマス・持ち駒・駒箱 */
export type EditTarget =
  | { kind: "square"; square: SquareRef }
  | { kind: "hand"; side: Side }
  | { kind: "box" };

export const EDIT_PRESETS = {
  /** 平手の初期配置 */
  standard: InitialPositionSFEN.STANDARD,
  /** 詰将棋用（後手の玉だけ。ほかの駒は駒箱） */
  tsume: "4k4/9/9/9/9/9/9/9/9 b - 1",
  /** 盤面を空にする（駒はすべて駒箱） */
  empty: InitialPositionSFEN.EMPTY,
} as const;

export type EditPreset = keyof typeof EDIT_PRESETS;

function load(sfen: string): Position {
  const position = Position.newBySFEN(sfen);
  if (!position) throw new Error(`invalid sfen: ${sfen}`);
  return position;
}

function save(position: Position): string {
  return position.getSFEN(1);
}

function sq({ file, rank }: SquareRef): Square {
  return new Square(file, rank);
}

/** 駒箱にある駒の数 */
export function boxCounts(sfen: string): Record<BoxPieceType, number> {
  const rest = countNotExistingPieces(load(sfen));
  return Object.fromEntries(BOX_PIECE_TYPES.map((t) => [t, Math.max(0, rest[t])])) as Record<
    BoxPieceType,
    number
  >;
}

/** つかんだ駒（盤上の駒は、そのままの種類と持ち主） */
function pieceOf(position: Position, source: EditSource): Piece | null {
  if (source.kind === "square") return position.board.at(sq(source.square));
  if (source.kind === "hand") {
    return position.hand(colorOf(source.side)).count(source.piece) > 0
      ? new Piece(colorOf(source.side), source.piece)
      : null;
  }
  return boxCounts(save(position))[source.piece] > 0
    ? new Piece(colorOf(source.side), source.piece)
    : null;
}

/** つかんだ駒を元の場所から取り除く */
function take(position: Position, source: EditSource): void {
  if (source.kind === "square") position.board.remove(sq(source.square));
  else if (source.kind === "hand") position.hand(colorOf(source.side)).reduce(source.piece, 1);
  // 駒箱は盤と持ち駒にない駒の数なので、置けば自然に減る
}

/**
 * 駒を動かす。置けなければ null。
 * - 盤上のマスに置くとき、そこに駒があれば、その駒は駒箱に入れる
 * - 持ち駒に入れると、成った駒は元の駒に戻る。玉は持ち駒にできない
 * - 駒箱に入れると、盤からも持ち駒からも消える
 */
export function moveEditPiece(sfen: string, source: EditSource, target: EditTarget): string | null {
  const position = load(sfen);
  const piece = pieceOf(position, source);
  if (!piece) return null;
  if (target.kind === "square") {
    if (source.kind === "square" && sq(source.square).equals(sq(target.square))) return null;
    take(position, source);
    // 置く先にあった駒は駒箱に入る（盤から取り除けば駒箱の数が増える）
    position.board.remove(sq(target.square));
    position.board.set(sq(target.square), piece);
    return save(position);
  }
  if (target.kind === "hand") {
    if (piece.type === PieceType.KING) return null;
    if (source.kind === "hand" && source.side === target.side) return null;
    take(position, source);
    position.hand(colorOf(target.side)).add(unpromotedPieceType(piece.type), 1);
    return save(position);
  }
  if (source.kind === "box") return null;
  take(position, source);
  return save(position);
}

/** 盤上の駒を成る・成らないで切り替える（成れない駒なら null） */
export function togglePromotion(sfen: string, square: SquareRef): string | null {
  const position = load(sfen);
  const piece = position.board.at(sq(square));
  if (!piece) return null;
  const base = unpromotedPieceType(piece.type);
  if (!isPromotable(base)) return null;
  const type = piece.type === base ? promotedPieceType(base) : base;
  position.board.set(sq(square), new Piece(piece.color, type));
  return save(position);
}

/** 盤上の駒の持ち主（先手・後手）を入れ替える */
export function flipOwner(sfen: string, square: SquareRef): string | null {
  const position = load(sfen);
  const piece = position.board.at(sq(square));
  if (!piece) return null;
  position.board.set(sq(square), new Piece(reverseColor(piece.color), piece.type));
  return save(position);
}

/**
 * 盤上の駒を、表 → 成り → 相手の表 → 相手の成り → 表 の順に切り替える（成れない駒は持ち主だけ）。
 * 選んだ駒をもう一度押したときに使う。
 */
export function cyclePiece(sfen: string, square: SquareRef): string | null {
  const position = load(sfen);
  if (!position.edit({ rotate: sq(square) }) || !position.board.at(sq(square))) return null;
  return save(position);
}

/** 持ち駒を 1 枚増やす（駒箱から）・減らす（駒箱へ）。できなければ null */
export function changeHand(
  sfen: string,
  side: Side,
  piece: HandPieceType,
  delta: 1 | -1,
): string | null {
  const position = load(sfen);
  const hand = position.hand(colorOf(side));
  if (delta > 0) {
    if (boxCounts(sfen)[piece] <= 0) return null;
    hand.add(piece, 1);
  } else {
    if (hand.count(piece) <= 0) return null;
    hand.reduce(piece, 1);
  }
  return save(position);
}

/** 手番を決める */
export function setSideToMove(sfen: string, side: Side): string {
  const position = load(sfen);
  position.setColor(colorOf(side));
  return save(position);
}

/** 局面の手番 */
export function sideToMove(sfen: string): Side {
  return sideOf(load(sfen).color);
}

/** その段に置くと行き所のない駒か（歩・香は 1 段目、桂は 1・2 段目。後手は逆） */
function isDeadSquare(type: PieceType, color: Color, rank: number): boolean {
  const r = color === Color.BLACK ? rank : 10 - rank;
  if (type === PieceType.PAWN || type === PieceType.LANCE) return r === 1;
  if (type === PieceType.KNIGHT) return r <= 2;
  return false;
}

export type EditValidation =
  | {
      ok: true;
      /** 気をつけること（局面としては使える） */
      warnings: string[];
      /** エンジンで読める局面か（玉が両方ともある） */
      analyzable: boolean;
    }
  | { ok: false; errors: string[] };

const SIDE_NAME: Record<Side, string> = { sente: "先手", gote: "後手" };

/**
 * 編集を終えてよい局面か確かめる。
 * - 後手の玉は 1 枚だけ必要。先手の玉は 0 枚（詰将棋）か 1 枚。先手の玉がなければ解析はしない
 * - 二歩・行き所のない駒・手番でない側が王手をかけられている局面・駒の数の超過は認めない
 */
export function validateEdit(sfen: string): EditValidation {
  const position = Position.newBySFEN(sfen);
  if (!position) return { ok: false, errors: ["局面を読み取れませんでした"] };
  const errors: string[] = [];
  const warnings: string[] = [];
  const kings = { sente: 0, gote: 0 };
  const pawnFiles = { sente: new Set<number>(), gote: new Set<number>() };
  const twoPawns = new Set<Side>();
  const dead: string[] = [];
  for (const square of position.board.listNonEmptySquares()) {
    const piece = position.board.at(square);
    if (!piece) continue;
    const side = sideOf(piece.color);
    if (piece.type === PieceType.KING) kings[side]++;
    if (piece.type === PieceType.PAWN) {
      if (pawnFiles[side].has(square.file)) twoPawns.add(side);
      pawnFiles[side].add(square.file);
    }
    if (isDeadSquare(piece.type, piece.color, square.rank)) {
      dead.push(`${square.file}${square.rank}`);
    }
  }
  if (kings.gote === 0) errors.push("後手の玉を置いてください");
  if (kings.gote > 1) errors.push("後手の玉は 1 枚だけ置けます");
  if (kings.sente > 1) errors.push("先手の玉は 1 枚だけ置けます");
  for (const side of twoPawns) errors.push(`${SIDE_NAME[side]}が二歩になっています`);
  if (dead.length > 0) errors.push("行き所のない駒があります（成るか、置く場所を変えてください）");
  const rest = countNotExistingPieces(position);
  if (handPieceTypes.some((t) => rest[t] < 0) || rest[PieceType.KING] < 0) {
    errors.push("駒の数が多すぎます");
  }
  const waiting = reverseColor(position.color);
  if (position.board.isChecked(waiting)) {
    errors.push(`手番でない${SIDE_NAME[sideOf(waiting)]}の玉に王手がかかっています`);
  }
  if (errors.length > 0) return { ok: false, errors };
  if (kings.sente === 0) {
    warnings.push("先手の玉がありません（詰将棋として指せますが、解析はしません）");
  }
  return { ok: true, warnings, analyzable: kings.sente === 1 && kings.gote === 1 };
}
