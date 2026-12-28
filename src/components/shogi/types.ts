import type { PieceType } from "tsshogi";
import type { SquareRef } from "../../shogi/replay";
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
