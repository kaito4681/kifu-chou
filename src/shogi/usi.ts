import { InitialPositionSFEN, Move, type ImmutableRecord } from "tsshogi";

/** 通常の指し手の一覧（終局などの特殊な手は除く）。 */
function regularMoves(record: ImmutableRecord): Move[] {
  const moves: Move[] = [];
  for (const node of record.moves) {
    if (node.move instanceof Move) moves.push(node.move);
  }
  return moves;
}

function clampPly(ply: number, max: number): number {
  if (!Number.isInteger(ply) || ply < 0) throw new RangeError(`ply must be a non-negative integer`);
  return Math.min(ply, max);
}

/**
 * ply 手指したあとの局面の SFEN（ply = 0 は開始局面）。
 * 指し手の数を超える ply は最後の局面として扱う。
 */
export function sfenAt(record: ImmutableRecord, ply: number): string {
  const moves = regularMoves(record);
  const n = clampPly(ply, moves.length);
  const pos = record.initialPosition.clone();
  for (let i = 0; i < n; i++) pos.doMove(moves[i], { ignoreValidation: true });
  return pos.getSFEN(n + 1);
}

/**
 * USI の `position` コマンド（例: `position startpos moves 7g7f 3c3d`）。
 * 平手以外（駒落ちなど）は `position sfen <sfen> moves ...` にする。
 * ply を指定すると、その手数までの指し手にする。
 */
export function usiPosition(record: ImmutableRecord, ply?: number): string {
  const all = regularMoves(record);
  const moves = ply === undefined ? all : all.slice(0, clampPly(ply, all.length));
  const sfen = record.initialPosition.sfen;
  const head =
    sfen === (InitialPositionSFEN.STANDARD as string)
      ? "position startpos"
      : `position sfen ${sfen}`;
  return moves.length === 0 ? head : `${head} moves ${moves.map((m) => m.usi).join(" ")}`;
}

/** 通常の指し手を USI で並べたもの（`["7g7f", "3c3d", …]`）。終局などの特殊な手は除く */
export function usiMoves(record: ImmutableRecord): string[] {
  return regularMoves(record).map((m) => m.usi);
}
