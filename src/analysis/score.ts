/**
 * 評価値の扱い（向きの直し方・グラフの値・文字・悪手の判定）。
 *
 * エンジンの点数は「手番の側から見た値」。画面ではいつも「先手から見た値」（先手がよければ正）にそろえる。
 * 手番は局面（SFEN）から決めるので、後手から指し始める駒落ちでも向きを間違えない。
 */
import type { Side } from "../shogi/types";

/**
 * 点数。どちらか一方が入る。
 * - cp: 評価値（centipawn）
 * - mate: 詰みまでの手数。正なら（見ている側が）詰ます、負なら詰まされる。0 は使わない
 */
export type Score = { cp: number; mate: null } | { cp: null; mate: number };

/** SFEN の手番（2 つ目の欄。`b` = 先手、`w` = 後手） */
export function sideToMoveOfSfen(sfen: string): Side {
  const turn = sfen.trim().split(/\s+/)[1];
  if (turn === "b") return "sente";
  if (turn === "w") return "gote";
  throw new Error(`SFEN has no side to move: ${sfen}`);
}

/** 手番の側から見た点数を、先手から見た点数にする */
export function toSentePov(score: Score, sideToMove: Side): Score {
  if (sideToMove === "sente") return score;
  // -0 を作らない
  return score.cp !== null ? { cp: 0 - score.cp, mate: null } : { cp: null, mate: -score.mate };
}

/** グラフで見せる評価値の上限。これを超える点数と詰みは、この値で描く */
export const GRAPH_LIMIT = 3000;

/** グラフに描く値（-GRAPH_LIMIT〜GRAPH_LIMIT）。点数がなければ null */
export function graphValue(score: Score | null | undefined): number | null {
  if (!score) return null;
  if (score.mate !== null) return score.mate > 0 ? GRAPH_LIMIT : -GRAPH_LIMIT;
  return Math.max(-GRAPH_LIMIT, Math.min(GRAPH_LIMIT, score.cp));
}

/** 先手から見た点数の短い書き方（`+123`、`-45`、`詰み 7 手（先手勝ち）`）。点数がなければ null */
export function formatScore(score: Score | null | undefined): string | null {
  if (!score) return null;
  if (score.mate !== null) {
    return `詰み ${Math.abs(score.mate)} 手（${score.mate > 0 ? "先手" : "後手"}勝ち）`;
  }
  return score.cp > 0 ? `+${score.cp}` : String(score.cp);
}

/**
 * 狭い欄向けの短い書き方。詰みは `☗12手詰`（☗ は先手勝ち、☖ は後手勝ち）、それ以外は formatScore と同じ。
 * 点数がなければ null
 */
export function formatScoreCompact(score: Score | null | undefined): string | null {
  if (!score || score.mate === null) return formatScore(score);
  return `${score.mate > 0 ? "☗" : "☖"}${Math.abs(score.mate)}手詰`;
}

/** 読み上げ向けの書き方（`先手が123点よい`、`互角`）。点数がなければ null */
export function describeScore(score: Score | null | undefined): string | null {
  if (!score) return null;
  if (score.mate !== null) {
    return `${score.mate > 0 ? "先手" : "後手"}の勝ち（${Math.abs(score.mate)}手で詰み）`;
  }
  if (score.cp === 0) return "互角";
  return `${score.cp > 0 ? "先手" : "後手"}が${Math.abs(score.cp)}点よい`;
}

/** 悪手・疑問手の印 */
export type MoveMark = "blunder" | "dubious";

export const MARK_LABEL: Record<MoveMark, string> = { blunder: "悪手", dubious: "疑問手" };
/** 色だけに頼らないための記号（棋譜の注釈の書き方に合わせる） */
export const MARK_SYMBOL: Record<MoveMark, string> = { blunder: "??", dubious: "?" };

/**
 * 評価値を勝率に直すときの尺度。winRate(cp) = 1 / (1 + exp(-cp / WIN_RATE_SCALE))。
 * 600 は将棋ソフトでよく使う値で、+600 点がおよそ勝率 73%、+1200 点がおよそ 88%。
 */
export const WIN_RATE_SCALE = 600;
/** 指した側の勝率をこれ以上下げた手が悪手（0.20 = 20 ポイント。互角からおよそ -600 点） */
export const BLUNDER_WIN_RATE_LOSS = 0.2;
/** 指した側の勝率をこれ以上下げた手が疑問手（0.10 = 10 ポイント。互角からおよそ -300 点） */
export const DUBIOUS_WIN_RATE_LOSS = 0.1;

/**
 * side から見た勝率（0〜1）。score は先手から見た値。詰ます側は 1、詰まされる側は 0。
 * 大差の局面では点数が多少動いても勝率はほとんど動かないので、勝負がついた局面の揺れで印が付かない。
 */
export function winRate(score: Score, side: Side): number {
  const sign = side === "sente" ? 1 : -1;
  if (score.mate !== null) return sign * score.mate > 0 ? 1 : 0;
  return 1 / (1 + Math.exp((-sign * score.cp) / WIN_RATE_SCALE));
}

/** 1 手の判定に使うもの。played は指した手、best は指す前の局面の最善手（どちらも USI） */
export type MoveContext = { played?: string | null; best?: string | null };

/**
 * 1 手の印。before は指す前、after は指したあとの局面の点数（どちらも先手から見た値）、mover は指した側。
 * 指した側から見て、勝率をどれだけ下げたか（損）で決める。点数が足りなければ null。
 * 指した手が指す前の局面の最善手と同じなら、点数が揺れて下がって見えても印を付けない。
 */
export function classifyMove(
  before: Score | null | undefined,
  after: Score | null | undefined,
  mover: Side,
  { played, best }: MoveContext = {},
): MoveMark | null {
  if (!before || !after) return null;
  if (played && best && played === best) return null;
  const loss = winRate(before, mover) - winRate(after, mover);
  if (loss >= BLUNDER_WIN_RATE_LOSS) return "blunder";
  if (loss >= DUBIOUS_WIN_RATE_LOSS) return "dubious";
  return null;
}

/**
 * 全部の手の印。scores[n] は n 手指したあとの局面の点数（先手から見た値）、
 * sides[n] は n 手指したあとの局面の手番。marks[n] は n 手目の印（marks[0] は使わないので null）。
 * moves[n] は n 手目の指し手、bests[n] は n 手指したあとの局面の最善手（どちらも USI。なくてもよい）。
 */
export function classifyMoves(
  scores: readonly (Score | null | undefined)[],
  sides: readonly Side[],
  {
    moves,
    bests,
  }: {
    moves?: readonly (string | null | undefined)[];
    bests?: readonly (string | null | undefined)[];
  } = {},
): (MoveMark | null)[] {
  return scores.map((after, n) =>
    n === 0
      ? null
      : classifyMove(scores[n - 1], after, sides[n - 1], {
          played: moves?.[n],
          best: bests?.[n - 1],
        }),
  );
}
