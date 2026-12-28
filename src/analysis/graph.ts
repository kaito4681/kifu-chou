/**
 * 評価値のグラフに描くもの（点の値・悪手の印・読み上げ用の要約）。値はすべて先手から見た値。
 */
import type { Side } from "../shogi/types";
import type { PositionEval } from "./runner";
import { classifyMoves, formatScore, graphValue, type MoveMark } from "./score";

export type GraphData = {
  /** values[n] は n 手指したあとの局面の値（±GRAPH_LIMIT で切る）。まだなら null */
  values: (number | null)[];
  /** marks[n] は n 手目の印 */
  marks: (MoveMark | null)[];
};

/**
 * evals は全体の解析の結果、sides[n] は n 手指したあとの局面の手番。
 * 途中までの解析でも、読み終えた局面どうしの間だけで印を付ける。
 */
export function graphData(
  evals: readonly (PositionEval | null | undefined)[],
  sides: readonly Side[],
): GraphData {
  const scores = evals.map((e) => e?.score ?? null);
  return { values: scores.map((s) => graphValue(s)), marks: classifyMoves(scores, sides) };
}

/** グラフの代わりに読む要約（一番よかった手数と悪かった手数） */
export function graphSummary(evals: readonly (PositionEval | null | undefined)[]): string {
  let best: { ply: number; value: number } | undefined;
  let worst: { ply: number; value: number } | undefined;
  evals.forEach((e, ply) => {
    const value = graphValue(e?.score);
    if (value === null) return;
    if (!best || value > best.value) best = { ply, value };
    if (!worst || value < worst.value) worst = { ply, value };
  });
  if (!best || !worst) return "評価値のグラフ（点数のある局面がありません）";
  const at = (ply: number) => (ply === 0 ? "開始局面" : `${ply}手目`);
  return `評価値のグラフ（先手から見た値）。先手が最もよいのは${at(best.ply)}の${formatScore(evals[best.ply]?.score)}、後手が最もよいのは${at(worst.ply)}の${formatScore(evals[worst.ply]?.score)}`;
}
