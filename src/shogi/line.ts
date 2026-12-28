/**
 * 手順（最初の局面の SFEN と、そこからの USI の指し手）。本譜・分岐・読み筋をどれも同じ形で扱う。
 */
import { formatMove, InitialPositionSFEN, Move, Position } from "tsshogi";
import { positionFrame, type Frame } from "./replay";
import { compactMoveText } from "./move-text";

export type Line = {
  /** 最初の局面の SFEN */
  rootSfen: string;
  /** 最初の局面からの指し手（USI） */
  moves: readonly string[];
};

/** 平手の初期局面の SFEN（手数の欄を除いて比べる） */
const STANDARD_BOARD = InitialPositionSFEN.STANDARD.split(" ").slice(0, 3).join(" ");

/** SFEN の手数の欄を除いた部分（同じ局面かを比べるのに使う） */
export function sfenKey(sfen: string): string {
  return sfen.split(" ").slice(0, 3).join(" ");
}

/**
 * 手順の n 手目までを指した局面と、指した手（Move）。指せない手が来たら、その手前で止める。
 * 止めたかどうかは played.length < n で分かる。
 */
export function playLine(
  line: Line,
  n = line.moves.length,
): { position: Position; played: Move[] } {
  const position = Position.newBySFEN(line.rootSfen) ?? new Position();
  const played: Move[] = [];
  for (const usi of line.moves.slice(0, n)) {
    const move = position.createMoveByUSI(usi);
    if (!move || !position.doMove(move)) break;
    played.push(move);
  }
  return { position, played };
}

/** 手順の n 手目まで指した局面の表示用のデータ（直前の手に印を付ける） */
export function lineFrame(line: Line, n: number): Frame {
  const { position, played } = playLine(line, n);
  return positionFrame(position, played.at(-1) ?? null);
}

/** 手順の n 手目まで指した局面の SFEN（手数の欄は n + 1） */
export function lineSfen(line: Line, n: number): string {
  const { position, played } = playLine(line, n);
  return position.getSFEN(played.length + 1);
}

/**
 * 手順の from 手目より後ろ（to 手目まで）を `☗７六歩` のように書く。
 * from 手目の手を直前の手として、同じマスに指す手は `☖同銀` と書く。
 */
export function lineTexts(line: Line, from = 0, to = line.moves.length): string[] {
  const { played } = playLine(line, to);
  const position = Position.newBySFEN(line.rootSfen) ?? new Position();
  const texts: string[] = [];
  played.forEach((move, i) => {
    if (i >= from) {
      texts.push(compactMoveText(formatMove(position, move, { lastMove: played[i - 1] })));
    }
    position.doMove(move, { ignoreValidation: true });
  });
  return texts;
}

/**
 * エンジンに渡す USI の `position` コマンド。手順の n 手目までを指し手として渡す
 * （千日手を見分けられるよう、最初の局面からの手順をそのまま渡す）。
 */
export function lineUsiPosition(line: Line, n = line.moves.length): string {
  const head =
    sfenKey(line.rootSfen) === STANDARD_BOARD
      ? "position startpos"
      : `position sfen ${line.rootSfen}`;
  const moves = line.moves.slice(0, n);
  return moves.length === 0 ? head : `${head} moves ${moves.join(" ")}`;
}

/** a が b の先頭の部分（a の手がすべて、同じ順で b の最初にある）か */
export function isPrefix(a: readonly string[], b: readonly string[]): boolean {
  return a.length <= b.length && a.every((m, i) => b[i] === m);
}

/** a と b の先頭から同じ手が続く数 */
export function commonPrefixLength(a: readonly string[], b: readonly string[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}
