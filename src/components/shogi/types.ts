import type { PieceType } from "tsshogi";
import { squareIndex, type Frame, type SquareRef } from "../../shogi/replay";
import type { Side } from "../../shogi/types";

/** 盤の上で押せるもの。盤上のマスか、持ち駒の 1 種類 */
export type BoardSource =
  | { kind: "square"; square: SquareRef }
  | { kind: "hand"; side: Side; piece: PieceType };

/** 駒を落とす先。盤上のマス・持ち駒の欄・駒箱（駒箱は編集のときだけ） */
export type DropTarget =
  | { kind: "square"; square: SquareRef }
  | { kind: "hand"; side: Side }
  | { kind: "box" };

/** ドラッグ中に指に付いてくる駒の見た目 */
export type PieceLook = { label: string; promoted: boolean; upsideDown: boolean };

/** 盤の上側（相手側）に座る側。反転していなければ後手 */
export function topSide(flipped: boolean): Side {
  return flipped ? "sente" : "gote";
}

/** side の駒を逆さに描くか（盤の上側の駒は逆さ。盤上・持ち駒・駒箱でそろえる） */
export function isUpsideDown(side: Side, flipped: boolean): boolean {
  return side === topSide(flipped);
}

/** 落とし先を `data-drop` 属性の文字にする */
export function dropValue(target: DropTarget): string {
  if (target.kind === "square") return `square:${target.square.file}:${target.square.rank}`;
  if (target.kind === "hand") return `hand:${target.side}`;
  return "box";
}

/** `data-drop` 属性の文字を落とし先にする（読めなければ null） */
export function parseDropTarget(value: string | undefined | null): DropTarget | null {
  if (!value) return null;
  const [kind, a, b] = value.split(":");
  if (kind === "square") {
    const file = Number(a);
    const rank = Number(b);
    if (
      Number.isInteger(file) &&
      Number.isInteger(rank) &&
      file >= 1 &&
      file <= 9 &&
      rank >= 1 &&
      rank <= 9
    ) {
      return { kind, square: { file, rank } };
    }
    return null;
  }
  if (kind === "hand" && (a === "sente" || a === "gote")) return { kind, side: a };
  if (kind === "box") return { kind };
  return null;
}

/**
 * 盤の上で、直前の手の駒を動かして見せるときの動き。prev から 1 手指して frame になったときだけ返す
 * （戻ったときや、手を飛ばしたときは動かさない）。
 * - 盤上の駒を動かした手: 元のマスから先のマスまでの、表示の上での筋・段の差（dx, dy）
 * - 持ち駒を打った手: drop
 */
export function moveAnimation(
  prev: Frame | null,
  frame: Frame | null,
  flipped: boolean,
): { kind: "slide"; dx: number; dy: number } | { kind: "drop" } | null {
  const last = frame?.lastMove;
  if (!prev || !frame || !last || prev === frame) return null;
  const to = squareIndex(last.to);
  const moved = frame.cells[to];
  if (!moved || prev.cells[to]?.side === moved.side) return null;
  if (!last.from) return prev.cells[to] === null ? { kind: "drop" } : null;
  const from = squareIndex(last.from);
  const before = prev.cells[from];
  if (!before || before.side !== moved.side || frame.cells[from] !== null) return null;
  // 盤を 180 度回して見せているときは、筋も段も逆になる
  const sign = flipped ? -1 : 1;
  return {
    kind: "slide",
    // -0 にしない
    dx: sign * ((from % 9) - (to % 9)) || 0,
    dy: sign * (Math.floor(from / 9) - Math.floor(to / 9)) || 0,
  };
}

/** 盤に見せている手順（最初の局面と、そこから指した手） */
export type ShownSequence = { root: string; moves: readonly string[] };

/** next が、prev の手順に 1 手だけ足したものか（1 手進めた・盤で 1 手指した） */
export function isOneMoveAhead(prev: ShownSequence | null, next: ShownSequence | null): boolean {
  return (
    prev !== null &&
    next !== null &&
    prev.root === next.root &&
    next.moves.length === prev.moves.length + 1 &&
    prev.moves.every((m, i) => m === next.moves[i])
  );
}
