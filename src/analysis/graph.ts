/**
 * 評価値のグラフに描くもの（点の値・悪手の印・読み上げ用の要約）。値はすべて先手から見た値。
 */
import type { PositionEval } from "./runner";
import { formatScore, graphValue, type MoveMark } from "./score";
import { confirmedMarks, mergeEvals, type MarkInput } from "./verify";

export type GraphData = {
  /** values[n] は n 手指したあとの局面の値（±GRAPH_LIMIT で切る）。まだなら null */
  values: (number | null)[];
  /** marks[n] は n 手目の印（確かめ終えたものだけ） */
  marks: (MoveMark | null)[];
  /** evals[n] は n 手指したあとの局面の結果（長く読んだ結果を優先する） */
  evals: (PositionEval | null)[];
};

/**
 * 全体の解析の結果（pass）と長く読んだ結果（deep）から作る。局面ごとに長く読んだ結果を優先する。
 * 印は、指す前と後の局面をどちらも長く読んだ手にだけ付ける（verify.ts）。
 */
export function graphData(input: MarkInput): GraphData {
  const evals = mergeEvals(input.pass, input.deep);
  return {
    values: evals.map((e) => graphValue(e?.score)),
    marks: confirmedMarks(input),
    evals,
  };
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
