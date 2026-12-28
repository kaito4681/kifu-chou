import {
  Color,
  type ImmutableHand,
  type ImmutablePosition,
  type ImmutableRecord,
  Move,
  PieceType,
  pieceTypeToStringForBoard,
  SpecialMoveType,
  Square,
} from "tsshogi";
import { timeoutWord } from "./kif";
import type { Side } from "./types";
import { compactMoveText } from "./move-text";

/** 盤上の駒（表示用）。 */
export type BoardPiece = {
  /** 盤に書く 1 文字（例: `歩`、`と`、`馬`） */
  label: string;
  side: Side;
  promoted: boolean;
  /** 駒の種類（tsshogi の PieceType。例: `pawn`、`horse`） */
  type: PieceType;
};

export type HandPiece = { label: string; count: number; type: PieceType };

/** マス。筋（file）は 1〜9、段（rank）は 1〜9。 */
export type SquareRef = { file: number; rank: number };

/** ある手数の局面（表示用の素のデータ）。 */
export type Frame = {
  /**
   * 81 マスを先手から見た並び（一段目の 9 筋から 1 筋へ、次に二段目…）で並べたもの。
   * 後手から見るときは逆順にすればよい（盤を 180 度回すのと同じ）。
   */
  cells: (BoardPiece | null)[];
  hands: Record<Side, HandPiece[]>;
  toMove: Side;
  /** 直前の手。開始局面では null。駒を打った手は from が null */
  lastMove: LastMove | null;
  /** 王手をかけられている側（手番の側の玉に利きがある）。なければ null */
  check: Side | null;
};

/** 直前の手（盤の印に使う）。駒を打った手は from が null */
export type LastMove = { from: SquareRef | null; to: SquareRef };

export type MoveEntry = {
  ply: number;
  /** 例: `☗７六歩`、`☖同銀` */
  text: string;
  side: Side;
  /** その手に使った時間（ミリ秒） */
  elapsedMs: number;
};

export type Replay = {
  /** frames[n] は n 手指したあとの局面（frames[0] は開始局面） */
  frames: Frame[];
  moves: MoveEntry[];
  /** 終局の行（例: `投了`）。なければ null */
  ending: string | null;
  /** 消費時間が書かれた棋譜か（どの手も 0 なら書かれていないとみなす） */
  hasTime: boolean;
};

/** 先手から見た盤の並び（一段目の 9 筋 → 1 筋、二段目…）。 */
export const SQUARES: readonly SquareRef[] = Array.from({ length: 81 }, (_, i) => ({
  file: 9 - (i % 9),
  rank: Math.floor(i / 9) + 1,
}));

/** 持ち駒は価値の高い順に並べる（将棋の慣習）。 */
const HAND_ORDER: readonly PieceType[] = [
  PieceType.ROOK,
  PieceType.BISHOP,
  PieceType.GOLD,
  PieceType.SILVER,
  PieceType.KNIGHT,
  PieceType.LANCE,
  PieceType.PAWN,
];

const PROMOTED: ReadonlySet<PieceType> = new Set([
  PieceType.PROM_PAWN,
  PieceType.PROM_LANCE,
  PieceType.PROM_KNIGHT,
  PieceType.PROM_SILVER,
  PieceType.HORSE,
  PieceType.DRAGON,
]);

export function sideOf(color: Color): Side {
  return color === Color.BLACK ? "sente" : "gote";
}

export function colorOf(side: Side): Color {
  return side === "sente" ? Color.BLACK : Color.WHITE;
}

/** 盤に書く文字。玉は先手を `玉`、後手を `王` にして見分けやすくする。 */
export function pieceLabel(type: PieceType, side: Side): string {
  if (type === PieceType.KING) return side === "sente" ? "玉" : "王";
  return pieceTypeToStringForBoard(type);
}

function handPieces(hand: ImmutableHand): HandPiece[] {
  return HAND_ORDER.flatMap((type) => {
    const count = hand.count(type);
    return count > 0 ? [{ label: pieceTypeToStringForBoard(type), count, type }] : [];
  });
}

/** 指し手から、盤に印を付ける直前の手を作る */
export function lastMoveOf(move: Pick<Move, "from" | "to">): LastMove {
  return {
    from: move.from instanceof Square ? { file: move.from.file, rank: move.from.rank } : null,
    to: { file: move.to.file, rank: move.to.rank },
  };
}

/** 局面を表示用の素のデータにする。move は直前の手（印を付ける） */
export function positionFrame(
  position: ImmutablePosition,
  move: Pick<Move, "from" | "to"> | null,
): Frame {
  const cells = SQUARES.map(({ file, rank }) => {
    const piece = position.board.at(new Square(file, rank));
    if (!piece) return null;
    const side = sideOf(piece.color);
    return {
      label: pieceLabel(piece.type, side),
      side,
      promoted: PROMOTED.has(piece.type),
      type: piece.type,
    };
  });
  const toMove = sideOf(position.color);
  return {
    cells,
    hands: { sente: handPieces(position.blackHand), gote: handPieces(position.whiteHand) },
    toMove,
    lastMove: move && lastMoveOf(move),
    check: position.board.isChecked(position.color) ? toMove : null,
  };
}

/**
 * 棋譜を、手数ごとの局面と指し手の一覧にする。
 * 再生のたびに並べ直さずに済むよう、全部の局面を先に作っておく（250 手でも数ミリ秒）。
 */
export function buildReplay(record: ImmutableRecord, kif: string): Replay {
  const position = record.initialPosition.clone();
  const frames: Frame[] = [positionFrame(position, null)];
  const moves: MoveEntry[] = [];
  let ending: string | null = null;
  for (const node of record.moves) {
    const move = node.move;
    if (move instanceof Move) {
      moves.push({
        ply: moves.length + 1,
        // KIF の `同` のあとの全角スペースは表では間延びするので詰める
        text: compactMoveText(node.displayText),
        side: sideOf(move.color),
        elapsedMs: node.elapsedMs,
      });
      position.doMove(move, { ignoreValidation: true });
      frames.push(positionFrame(position, move));
    } else if (move.type !== SpecialMoveType.START) {
      // kif.ts は `時間切れ` を tsshogi が読める `切れ負け` に直して読むので、表示は元の KIF の語に戻す
      ending = move.type === SpecialMoveType.TIMEOUT ? timeoutWord(kif) : node.displayText;
    }
  }
  return { frames, moves, ending, hasTime: moves.some((m) => m.elapsedMs > 0) };
}

/** 消費時間を `0:05`、`1:02:03` のように書く（秒未満は切り捨て）。 */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const FILE_DIGITS = ["", "１", "２", "３", "４", "５", "６", "７", "８", "９"];
const RANK_KANJI = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** マスを `７六` のように書く。 */
export function squareName({ file, rank }: SquareRef): string {
  return `${FILE_DIGITS[file]}${RANK_KANJI[rank]}`;
}

/** SQUARES の中の位置（0〜80） */
export function squareIndex({ file, rank }: SquareRef): number {
  return (rank - 1) * 9 + (9 - file);
}
